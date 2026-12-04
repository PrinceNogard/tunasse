/**
 * DuoBudget • Profiles, Personal Accounts, Personal Expenses & Device Registry View Module
 */

import { formatCurrency, escapeHtml } from './utils.js';
import { calculateBudgets, calculatePersonalSummary } from './finance.js';
import { PERSONAL_CAT_ICONS, createDomEl, populateSelectOptions, setElText } from './dom.js';

/**
 * Resolve the currently active profile object from appState.activeProfileId.
 * @param {Object} appState
 * @returns {Object|null}
 */
export function getActiveProfileObj(appState) {
  const activeId = appState.activeProfileId || '';
  if (!activeId) return null;
  return (appState.profiles || []).find(p => p.id === activeId) || null;
}

/**
 * Persist active profile selection to browser cookie and backend API.
 * @param {string} profileId
 * @param {boolean} isHydratedFromServer
 */
export function persistAccountCookieAndBackend(profileId, isHydratedFromServer) {
  if (typeof document !== 'undefined') {
    document.cookie = profileId
      ? `current_profile_id=${encodeURIComponent(profileId)}; path=/; max-age=${86400 * 365}; SameSite=Lax`
      : 'current_profile_id=; path=/; max-age=0; SameSite=Lax';
  }
  if (isHydratedFromServer && typeof fetch === 'function' && typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
    const endpoint = profileId ? 'api.php?action=switch_profile' : 'api.php?action=logout_profile';
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileId ? { profileId } : {})
    }).catch(() => { });
  }
}

/**
 * Render the compact Domus-style active account switcher pill in the top header.
 * @param {Object} appState
 */
export function renderHeaderAccountSwitcher(appState) {
  const selectEl = document.getElementById('header-active-profile-select');
  const avatarEl = document.getElementById('header-account-avatar');
  const active = getActiveProfileObj(appState);

  if (avatarEl) {
    avatarEl.style.background = active ? (active.color || '#0ea5e9') : '#64748b';
    avatarEl.textContent = active ? (active.initials || active.name.slice(0, 2).toUpperCase()) : '👤';
  }
  if (selectEl) {
    const profiles = appState.profiles || [];
    populateSelectOptions(
      selectEl,
      [
        ...profiles.map(p => ({ value: p.id, label: p.name })),
        { value: '', label: 'Invité' }
      ],
      active ? active.id : ''
    );
  }
}

/**
 * Render session status bar ("Connecté : Axel" + logout or guest quick buttons).
 * @param {Array} profiles
 * @param {Object|null} active
 */
export function renderProfileSessionHeader(profiles, active) {
  const sessionBar = document.getElementById('profile-session-bar');
  if (!sessionBar) return;

  if (active) {
    sessionBar.replaceChildren(
      createDomEl('span', { className: 'session-label' }, [
        document.createTextNode('Connecté : '),
        createDomEl('strong', {}, [active.name || ''])
      ]),
      createDomEl('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'btn-profile-logout' }, ['Déconnexion'])
    );
  } else {
    const quickNodes = profiles.map(p =>
      createDomEl('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm btn-quick-take-account',
        'data-profile-id': p.id
      }, [`Je suis ${p.name}`])
    );
    sessionBar.replaceChildren(
      createDomEl('span', { className: 'session-guest-text' }, ['Mode Invité :']),
      ...quickNodes
    );
  }
}

function createCategorySelectNode(it) {
  const catSelect = createDomEl('select', {
    className: 'select-personal-expense-category',
    'data-id': it.id,
    'aria-label': 'Catégorie'
  });
  const cats = Object.keys(PERSONAL_CAT_ICONS);
  const currentCat = cats.includes(it.category) ? it.category : 'Autres';
  populateSelectOptions(
    catSelect,
    cats.map(cat => ({ value: cat, label: `${PERSONAL_CAT_ICONS[cat]} ${cat}` })),
    currentCat
  );
  return catSelect;
}

function reusePersonalExpenseInputs(tbody, items, showAnnual = false) {
  items.forEach(it => {
    const row = tbody.querySelector(`tr[data-id="${it.id}"]`);
    if (!row) return;
    const labelInput = row.querySelector('.input-personal-expense-label');
    if (labelInput && document.activeElement !== labelInput) labelInput.value = it.label || '';
    const catSelect = row.querySelector('.select-personal-expense-category');
    if (catSelect && document.activeElement !== catSelect) catSelect.value = it.category || 'Autres';
    const input = row.querySelector('.input-personal-expense-amount');
    if (input && document.activeElement !== input) input.value = Number(it.amount) || 0;
    if (showAnnual) {
      const annualCell = row.querySelector('.expenses-page-row-annual');
      if (annualCell) annualCell.textContent = formatCurrency((Number(it.amount) || 0) * 12);
    }
  });
}

function buildPersonalExpenseRow(it, ownerProfile = null) {
  const amt = Number(it.amount) || 0;
  const cells = [
    createDomEl('td', {}, [
      createDomEl('input', {
        type: 'text',
        className: 'input-personal-expense-label',
        'data-id': it.id,
        value: it.label || '',
        placeholder: 'Intitulé de la dépense…',
        'aria-label': 'Intitulé de la dépense'
      })
    ]),
    createDomEl('td', {}, [createCategorySelectNode(it)])
  ];

  if (ownerProfile) {
    const ownerColor = ownerProfile.color || '#0ea5e9';
    cells.push(createDomEl('td', {}, [
      createDomEl('span', {
        className: 'badge-tag',
        style: `background:${ownerColor}22; color:${ownerColor}; border:1px solid ${ownerColor}44;`
      }, [ownerProfile.name])
    ]));
  }

  cells.push(createDomEl('td', { className: 'text-right' }, [
    createDomEl('div', { style: 'display:inline-flex; align-items:center; gap:4px; justify-content:flex-end;' }, [
      createDomEl('input', {
        type: 'number',
        step: '0.5',
        min: '0',
        className: 'input-personal-expense-amount font-mono',
        'data-id': it.id,
        value: amt
      }),
      createDomEl('span', { className: 'text-dim' }, ['€'])
    ])
  ]));

  if (ownerProfile) {
    cells.push(createDomEl('td', { className: 'text-right font-mono text-dim expenses-page-row-annual' }, [formatCurrency(amt * 12)]));
  }

  cells.push(createDomEl('td', { className: 'text-center' }, [
    createDomEl('button', {
      type: 'button',
      className: 'btn-icon btn-delete-personal-expense',
      'data-id': it.id,
      title: 'Supprimer cette dépense personnelle'
    }, ['🗑️'])
  ]));

  return createDomEl('tr', { 'data-id': it.id }, cells);
}

/**
 * Render the inline-editable personal expenses table for a selected partner page.
 * @param {Object} profile
 * @param {Array} items
 */
export function renderPersonalExpensesTable(profile, items) {
  const tbody = document.getElementById('personal-expenses-tbody');
  if (!tbody) return;

  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center text-dim" style="padding:24px;">Aucune dépense personnelle ajoutée pour le moment. Utilisez le formulaire ci-dessus.</td></tr>';
    return;
  }

  const existing = Array.from(tbody.querySelectorAll('tr[data-id]'));
  const canReuse = existing.length === items.length && items.every(it => tbody.querySelector(`tr[data-id="${it.id}"]`));
  if (canReuse) {
    reusePersonalExpenseInputs(tbody, items, false);
    return;
  }

  tbody.replaceChildren(...items.map(it => buildPersonalExpenseRow(it)));
}

/**
 * Render the selected partner profile identity & income editor form.
 * @param {Object} profile
 */
export function renderSelectedProfileEditor(profile) {
  const editor = document.getElementById('selected-profile-editor');
  if (!editor || !profile) return;
  if (editor.dataset.boundId === profile.id && editor.contains(document.activeElement)) return;

  editor.dataset.boundId = profile.id;
  editor.replaceChildren(
    createDomEl('div', { className: 'profile-identity-row' }, [
      createDomEl('div', { className: 'form-field' }, [
        createDomEl('label', {}, ['Prénom / Nom']),
        createDomEl('input', { type: 'text', className: 'custom-input profile-name-input', 'data-id': profile.id, value: profile.name || '' })
      ]),
      createDomEl('div', { className: 'form-field' }, [
        createDomEl('label', {}, ['Initiales']),
        createDomEl('input', { type: 'text', className: 'custom-input profile-initials-input', 'data-id': profile.id, maxlength: '3', value: profile.initials || '' })
      ]),
      createDomEl('div', { className: 'form-field' }, [
        createDomEl('label', {}, ['Couleur']),
        createDomEl('input', { type: 'color', className: 'profile-color-swatch profile-color-input', 'data-id': profile.id, value: profile.color || '#0ea5e9' })
      ])
    ]),
    createDomEl('div', { className: 'form-group-row mt-3' }, [
      createDomEl('div', { className: 'form-field' }, [
        createDomEl('label', {}, ['Revenu Net Mensuel (€)']),
        createDomEl('input', { type: 'number', step: '50', className: 'custom-input profile-income-input', 'data-id': profile.id, value: Number(profile.income) || 0 })
      ])
    ])
  );
}

/**
 * Render a partner's dedicated summary KPIs (Income, LCL, Revolut, Personal, Reste à Vivre) and bar.
 * @param {Object} profile
 * @param {Object} summary
 * @param {boolean} isActiveAccount
 */
export function renderPersonalPage(profile, summary, isActiveAccount) {
  if (!profile || !summary) return;

  const avatar = document.getElementById('personal-banner-avatar');
  if (avatar) {
    avatar.textContent = profile.initials || profile.name.slice(0, 2).toUpperCase();
    avatar.style.background = profile.color || '#0ea5e9';
  }
  setElText('personal-banner-title', `Espace de ${profile.name}`);

  const actionSlot = document.getElementById('personal-account-action-slot');
  if (actionSlot) {
    if (isActiveAccount) {
      actionSlot.replaceChildren(
        createDomEl('span', { className: 'badge-tag', style: 'background:rgba(16,185,129,0.14); color:#34d399;' }, ['● Compte actif'])
      );
    } else {
      actionSlot.replaceChildren(
        createDomEl('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm btn-take-account',
          'data-profile-id': profile.id
        }, ['Prendre ce compte'])
      );
    }
  }

  const kpiResteEl = document.getElementById('personal-kpi-reste');
  if (kpiResteEl) {
    kpiResteEl.textContent = formatCurrency(summary.resteAVivre);
    kpiResteEl.className = `stat-value ${summary.resteAVivre >= 0 ? 'text-emerald' : 'text-rose'}`;
  }
  const sharedLcl = Number(summary.sharedLcl) || 0;
  const sharedRev = Number(summary.sharedRevolut) || 0;
  const sharedDirectLoan = Number(summary.sharedDirectLoan) || 0;
  const lclWithLoan = sharedLcl + sharedDirectLoan;

  setElText('personal-kpi-income', formatCurrency(summary.income));
  setElText('personal-kpi-shared-lcl', formatCurrency(sharedLcl));
  setElText('personal-kpi-lcl-sub', sharedDirectLoan > 0
    ? `+ ${formatCurrency(sharedDirectLoan)} prêt direct`
    : 'Crédits & charges fixes');
  setElText('personal-kpi-shared-revolut', formatCurrency(sharedRev));
  setElText('personal-kpi-rev-sub', summary.income > 0
    ? `${((sharedRev / summary.income) * 100).toFixed(1)}% du revenu net`
    : 'Vie courante & enveloppes');
  setElText('personal-kpi-personal', formatCurrency(summary.personalTotal));
  setElText('personal-kpi-annual', `${formatCurrency(summary.personalAnnual)} / an`);

  const base = summary.income > 0 ? summary.income : Math.max(1, summary.totalOutflow);
  const lclPct = Math.min(100, Math.max(0, (lclWithLoan / base) * 100));
  const revPct = Math.min(100 - lclPct, Math.max(0, (sharedRev / base) * 100));
  const persoPct = Math.min(100 - lclPct - revPct, Math.max(0, (summary.personalTotal / base) * 100));
  const restePct = Math.max(0, 100 - lclPct - revPct - persoPct);
  const setW = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${pct.toFixed(1)}%`; };
  setW('personal-bar-lcl', lclPct);
  setW('personal-bar-rev', revPct);
  setW('personal-bar-perso', persoPct);
  setW('personal-bar-reste', restePct);
  setElText('personal-kpi-reste-pct', `${restePct.toFixed(0)}% disponible`);
  setElText('personal-leg-lcl', formatCurrency(lclWithLoan));
  setElText('personal-leg-rev', formatCurrency(sharedRev));
  setElText('personal-leg-shared', formatCurrency(summary.sharedTotal));
  setElText('personal-leg-perso', formatCurrency(summary.personalTotal));
  setElText('personal-leg-reste', formatCurrency(summary.resteAVivre));

  setElText('personal-expenses-title', `Autres Dépenses de ${profile.name}`);
  setElText('personal-settings-title', `Paramètres • ${profile.name}`);
  setElText('personal-table-total', formatCurrency(summary.personalTotal));
  setElText('personal-table-annual', `${formatCurrency(summary.personalAnnual)} / an`);

  renderPersonalExpensesTable(profile, summary.items || []);
  renderSelectedProfileEditor(profile);
}

/**
 * Render the consolidated personal expenses table if present in DOM.
 * @param {Object} appState
 * @param {Object} data
 * @param {string} [selectedExpensesFilter='all']
 */
export function renderExpensesTab(appState, data, selectedExpensesFilter = 'all') {
  const profiles = appState.profiles || [];
  const p1 = profiles[0] || { id: 'p1', name: 'Axel', initials: 'AX', color: '#0ea5e9' };
  const p2 = profiles[1] || { id: 'p2', name: 'Ariane', initials: 'AR', color: '#8b5cf6' };
  const budgets = data || calculateBudgets(appState);
  const personalSummary = calculatePersonalSummary(profiles, budgets, appState.personalExpenses || []);
  const s1 = personalSummary[p1.id] || { personalTotal: 0, personalAnnual: 0, resteAVivre: 0, items: [] };
  const s2 = personalSummary[p2.id] || { personalTotal: 0, personalAnnual: 0, resteAVivre: 0, items: [] };

  const totalAll = s1.personalTotal + s2.personalTotal;
  setElText('expenses-banner-total', formatCurrency(totalAll));
  setElText('expenses-banner-annual', `${formatCurrency(totalAll * 12)} / an`);

  [
    { idx: 1, prof: p1, sum: s1, defaultColor: '#0ea5e9' },
    { idx: 2, prof: p2, sum: s2, defaultColor: '#8b5cf6' }
  ].forEach(({ idx, prof, sum, defaultColor }) => {
    const initials = prof.initials || prof.name.slice(0, 2).toUpperCase();
    const avatar = document.getElementById(`expenses-p${idx}-avatar`);
    if (avatar) {
      avatar.textContent = initials;
      avatar.style.background = prof.color || defaultColor;
    }
    setElText(`expenses-p${idx}-name`, `Dépenses de ${prof.name}`);
    setElText(`expenses-p${idx}-total`, formatCurrency(sum.personalTotal));
    setElText(`expenses-p${idx}-annual`, `${formatCurrency(sum.personalAnnual)} / an`);
    const count = (sum.items || []).length;
    setElText(`expenses-p${idx}-count`, `${count} dépense${count > 1 ? 's' : ''} • Reste à vivre : ${formatCurrency(sum.resteAVivre)}`);

    const filterBtn = document.getElementById(`btn-expenses-filter-p${idx}`);
    if (filterBtn) {
      filterBtn.dataset.filter = prof.id;
      filterBtn.textContent = prof.name;
    }
  });

  const ownerSelect = document.getElementById('input-expenses-page-profile');
  if (ownerSelect) {
    const prevVal = ownerSelect.value;
    populateSelectOptions(
      ownerSelect,
      profiles.map(p => ({ value: p.id, label: p.name })),
      profiles.some(p => p.id === prevVal) ? prevVal : null
    );
  }

  document.querySelectorAll('.expenses-filter-btn').forEach(btn => {
    const isActive = btn.dataset.filter === selectedExpensesFilter;
    btn.classList.toggle('btn-primary', isActive);
    btn.classList.toggle('btn-secondary', !isActive);
  });

  const p1Pct = totalAll > 0 ? Math.round((s1.personalTotal / totalAll) * 100) : 50;
  const p2Pct = totalAll > 0 ? (100 - p1Pct) : 50;
  const bar1 = document.getElementById('expenses-bar-p1');
  const bar2 = document.getElementById('expenses-bar-p2');
  if (bar1) {
    bar1.style.width = `${p1Pct}%`;
    bar1.style.background = p1.color || '#0ea5e9';
  }
  if (bar2) {
    bar2.style.width = `${p2Pct}%`;
    bar2.style.background = p2.color || '#8b5cf6';
  }
  setElText('expenses-leg-p1-pct', `${p1Pct}% (${formatCurrency(s1.personalTotal)})`);
  setElText('expenses-leg-p2-pct', `${p2Pct}% (${formatCurrency(s2.personalTotal)})`);

  const allItems = appState.personalExpenses || [];
  const filteredItems = selectedExpensesFilter === 'all'
    ? allItems
    : allItems.filter(it => it.ownerId === selectedExpensesFilter);

  const filteredTotal = filteredItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const activeFilterProf = profiles.find(p => p.id === selectedExpensesFilter);
  setElText('expenses-page-total-label', activeFilterProf ? `TOTAL DÉPENSES PERSO (${activeFilterProf.name.toUpperCase()})` : 'TOTAL DÉPENSES PERSONNELLES');
  setElText('expenses-page-total-display', formatCurrency(filteredTotal));
  setElText('expenses-page-annual-display', `${formatCurrency(filteredTotal * 12)} / an`);

  const tbody = document.getElementById('expenses-page-tbody');
  if (!tbody) return;

  if (!filteredItems.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-dim" style="padding:28px;">Aucune dépense personnelle enregistrée pour ce filtre. Utilisez le formulaire ci-dessus.</td></tr>';
    return;
  }

  const existing = Array.from(tbody.querySelectorAll('tr[data-id]'));
  const canReuse = existing.length === filteredItems.length && filteredItems.every(it => tbody.querySelector(`tr[data-id="${it.id}"]`));
  if (canReuse) {
    reusePersonalExpenseInputs(tbody, filteredItems, true);
    return;
  }

  tbody.replaceChildren(...filteredItems.map(it => {
    const owner = profiles.find(p => p.id === it.ownerId) || p1;
    return buildPersonalExpenseRow(it, owner);
  }));
}

/**
 * Render authorized household devices registry and Demo Lock notice.
 * @param {Object} appState
 */
export function renderAuthorizedDevices(appState) {
  const listEl = document.getElementById('authorized-devices-list');
  if (!listEl) return;

  const isDemo = (typeof window !== 'undefined' && window.__IS_DEMO_MODE__ === true);
  const demoNotice = document.getElementById('devices-demo-locked-notice');
  const authArea = document.getElementById('devices-authorized-area');
  if (demoNotice) demoNotice.style.display = isDemo ? 'flex' : 'none';
  if (authArea) authArea.style.display = isDemo ? 'none' : 'block';
  if (isDemo) return;

  const devices = (typeof window !== 'undefined' && Array.isArray(window.__AUTHORIZED_DEVICES__))
    ? window.__AUTHORIZED_DEVICES__
    : [];
  const currentId = (typeof window !== 'undefined') ? window.__CURRENT_DEVICE_ID__ : null;

  if (!devices.length) {
    listEl.innerHTML = '<div class="text-dim" style="font-size:0.84rem; padding:12px 0;">Aucun appareil enregistré.</div>';
    return;
  }

  const profiles = appState.profiles || [];
  listEl.replaceChildren(...devices.map(dev => {
    const isCurrent = currentId && dev.id === currentId;
    const owner = profiles.find(p => p.id === dev.profileId);
    const ownerLabel = owner ? owner.name : 'Foyer partagé';
    const isMob = /iPhone|Android|Pixel|Galaxy/i.test(dev.deviceName || '');
    const badgesWrap = createDomEl('div', { style: 'display:flex; gap:6px; margin-top:4px; flex-wrap:wrap;' });
    if (isCurrent) badgesWrap.appendChild(createDomEl('span', { className: 'badge-tag lcl-tag' }, ['Cet appareil']));
    if (dev.isMaster) badgesWrap.appendChild(createDomEl('span', { className: 'badge-tag rev-tag' }, ['Maître']));
    const headLeft = createDomEl('div', { style: 'display:flex; align-items:center; gap:10px;' }, [
      createDomEl('span', { style: 'font-size:1.35rem;' }, [isMob ? '📱' : '💻']),
      createDomEl('div', {}, [
        createDomEl('strong', { style: 'font-size:0.9rem; color:var(--text-main);' }, [dev.deviceName || 'Appareil']),
        badgesWrap
      ])
    ]);
    const head = createDomEl('div', { className: 'device-card-head' }, [headLeft]);
    if (!isCurrent || devices.length > 1) {
      head.appendChild(createDomEl('button', {
        type: 'button',
        className: 'btn-icon btn-revoke-device',
        'data-id': dev.id,
        title: 'Révoquer cet appareil'
      }, ['🗑️']));
    }
    return createDomEl('div', { className: `device-card ${isCurrent ? 'is-current-device' : ''}` }, [
      head,
      createDomEl('div', { style: 'font-size:0.78rem; color:var(--text-muted);' }, [
        document.createTextNode('Profil lié : '),
        createDomEl('strong', {}, [ownerLabel])
      ]),
      createDomEl('div', { className: 'device-card-meta' }, [
        createDomEl('span', {}, [`Vu : ${dev.lastSeenAt || ''}`]),
        createDomEl('span', { className: 'font-mono' }, [dev.ipAddress || ''])
      ])
    ]);
  }));
}

/**
 * Update Open Banking LCL & Revolut connection indicators and last sync timestamp.
 * @param {Object} appState
 */
export function updateBankingStatusUI(appState) {
  const banking = appState.banking || {};
  const accounts = banking.accounts || [];
  const lclAcc = accounts.find(a => (a.institution_id || '').includes('LCL') || (a.institution || '') === 'lcl');
  const revAcc = accounts.find(a => (a.institution_id || '').includes('REVOLUT') || (a.institution || '') === 'revolut');

  const lclStatus = document.getElementById('banking-status-lcl');
  if (lclStatus) {
    if (lclAcc && lclAcc.status === 'connected') {
      lclStatus.replaceChildren(
        createDomEl('span', { className: 'text-emerald', style: 'font-weight:600;' }, ['● Connecté']),
        document.createTextNode(` (${formatCurrency(lclAcc.last_balance || 0)})`)
      );
    } else {
      lclStatus.textContent = 'Non connecté';
    }
  }

  const revStatus = document.getElementById('banking-status-revolut');
  if (revStatus) {
    if (revAcc && revAcc.status === 'connected') {
      revStatus.replaceChildren(
        createDomEl('span', { className: 'text-emerald', style: 'font-weight:600;' }, ['● Connecté']),
        document.createTextNode(` (${formatCurrency(revAcc.last_balance || 0)})`)
      );
    } else {
      revStatus.textContent = 'Non connecté';
    }
  }

  setElText('banking-last-sync-display', banking.last_global_sync || 'Jamais');
}

/**
 * Render the entire Profiles & Household tab and return updated selectedProfileSubpage.
 * @param {Object} appState
 * @param {Object} data
 * @param {string} selectedProfileSubpage
 * @returns {string} Active profile subpage key
 */
export function renderProfilesTab(appState, data, selectedProfileSubpage) {
  const profiles = appState.profiles || [];
  const budgets = data || calculateBudgets(appState);
  const personalSummary = calculatePersonalSummary(profiles, budgets, appState.personalExpenses || []);
  const active = getActiveProfileObj(appState);
  const activeId = active ? active.id : '';

  renderHeaderAccountSwitcher(appState);
  renderProfileSessionHeader(profiles, active);

  const subBtns = [
    { id: 'subtab-btn-p1', prof: profiles[0] },
    { id: 'subtab-btn-p2', prof: profiles[1] }
  ];
  subBtns.forEach(({ id, prof }) => {
    const btn = document.getElementById(id);
    if (btn && prof) {
      btn.dataset.subpage = prof.id;
      const initials = prof.initials || prof.name.slice(0, 2).toUpperCase();
      const nodes = [
        createDomEl('span', { className: 'subtab-avatar', style: `background:${prof.color || '#0ea5e9'};` }, [initials]),
        createDomEl('span', {}, [prof.name || ''])
      ];
      if (prof.id === activeId) {
        nodes.push(createDomEl('span', { className: 'subtab-active-dot', title: 'Compte actif' }));
      }
      btn.replaceChildren(...nodes);
    }
  });

  document.querySelectorAll('.profile-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.subpage === selectedProfileSubpage);
  });

  const personalPanel = document.getElementById('profile-personal-page-panel');
  const householdPanel = document.getElementById('profile-household-panel');
  let nextSubpage = selectedProfileSubpage;
  if (nextSubpage === 'household') {
    if (personalPanel) personalPanel.style.display = 'none';
    if (householdPanel) householdPanel.style.display = 'block';
  } else {
    const targetProfile = profiles.find(p => p.id === nextSubpage) || profiles[0];
    if (targetProfile) {
      nextSubpage = targetProfile.id;
      if (personalPanel) personalPanel.style.display = 'block';
      if (householdPanel) householdPanel.style.display = 'none';
      renderPersonalPage(targetProfile, personalSummary[targetProfile.id], targetProfile.id === activeId);
    }
  }

  const container = document.getElementById('profiles-container');
  if (container && !(container.contains(document.activeElement))) {
    container.innerHTML = '';
    profiles.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'profile-edit-card';
      card.innerHTML = `
        <div class="profile-edit-header">
          <div style="display:flex; align-items:center; gap:12px;">
            <div class="profile-avatar-large" style="background:${escapeHtml(p.color)};">
              ${escapeHtml(p.initials || p.name.slice(0, 2).toUpperCase())}
            </div>
            <div>
              <h4 style="font-size:0.95rem; font-weight:700;">Profil ${escapeHtml(idx + 1)} : ${escapeHtml(p.name)}</h4>
            </div>
          </div>
        </div>
        <div class="form-group-row">
          <div class="form-field">
            <label>Prénom / Nom</label>
            <input type="text" class="custom-input profile-name-input" data-id="${escapeHtml(p.id)}" value="${escapeHtml(p.name)}">
          </div>
          <div class="form-field">
            <label>Revenu Net Mensuel (€)</label>
            <input type="number" step="50" class="custom-input profile-income-input" data-id="${escapeHtml(p.id)}" value="${escapeHtml(p.income || 2500)}">
          </div>
        </div>`;
      container.appendChild(card);
    });
  }

  updateBankingStatusUI(appState);
  renderAuthorizedDevices(appState);
  return nextSubpage;
}
