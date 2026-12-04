/**
 * DuoBudget • Renovation Envelope (50 000 €) & Lots Table View Module
 * Handles KPI strips, progress bars, settlement parity, lots table, and item tree rendering.
 */

import { formatCurrency, formatDateFR, escapeHtml } from './utils.js';
import { calculateTravauxMetrics, resolveItemLot } from './finance.js';
import { getLotStatusConfig, getLotProgressBarConfig, generateTravauxCsvContent } from './travaux-ui.js';
import { createDomEl, populateSelectOptions, createLotRemainingNode, setElText } from './dom.js';

/**
 * Update the summary KPI strip above the renovation lots table.
 * @param {Object} m Computed travaux metrics
 */
export function updateLotsKpiStrip(m) {
  const totalAlloc = m.totalAllocatedLots != null ? m.totalAllocatedLots : m.initialBudget;
  const rem = m.lotsRemaining != null ? m.lotsRemaining : (totalAlloc - m.totalConsumed);
  const pct = m.lotsSpentPct != null ? m.lotsSpentPct : (m.lotsPercentageConsumed != null ? m.lotsPercentageConsumed : m.percentageConsumed);
  const remPct = m.lotsRemainingPct != null ? m.lotsRemainingPct : m.percentageRemaining;
  const unalloc = m.unallocatedBudget != null ? m.unallocatedBudget : ((m.remainingBudget != null ? m.remainingBudget : (m.initialBudget - m.totalConsumed)) - rem);

  setElText('lots-kpi-total-budget', formatCurrency(totalAlloc));
  setElText('lots-kpi-total-spent', formatCurrency(m.totalConsumed));
  setElText('lots-kpi-total-spent-pct', `(${pct.toFixed(1)}%)`);
  setElText('lots-kpi-total-remaining', formatCurrency(rem));
  setElText('lots-kpi-total-rem-pct', `(${remPct.toFixed(1)}%)`);
  setElText('lots-kpi-reserve', formatCurrency(unalloc));
  setElText('lots-kpi-axel', formatCurrency(m.totalAxel));
  setElText('lots-kpi-ariane', formatCurrency(m.totalAriane));
}

/**
 * Build a table row for a renovation lot with inline base-budget input.
 * @param {Object} lot
 * @returns {HTMLTableRowElement}
 */
export function createLotRowElement(lot) {
  const tr = document.createElement('tr');
  tr.className = 'lot-row';
  tr.dataset.lotId = lot.id;

  const { label: statusLabel, cssClass: statusClass } = getLotStatusConfig(lot.status);
  const { barColor, clampedPct } = getLotProgressBarConfig(lot.percentConsumed, lot.isOverBudget);
  const metaText = lot.notes || (lot.itemsCount > 0 ? `${lot.itemsCount} dépense${lot.itemsCount > 1 ? 's' : ''} notée${lot.itemsCount > 1 ? 's' : ''}` : 'Aucune dépense notée');

  tr.innerHTML = `
    <td>
      <div class="lot-cell">
        <div class="lot-icon-wrap">${escapeHtml(lot.icon || '🔨')}</div>
        <div>
          <div class="lot-name">${escapeHtml(lot.name)}</div>
          <div class="lot-meta">${escapeHtml(metaText)}</div>
        </div>
      </div>
    </td>
    <td class="text-center">
      <span class="lot-status-pill ${escapeHtml(statusClass)}">${escapeHtml(statusLabel)}</span>
    </td>
    <td class="text-right">
      <div style="display:inline-flex; align-items:center; gap:4px; justify-content:flex-end;">
        <input type="number" step="100" min="0" class="input-lot-budget font-mono" data-id="${escapeHtml(lot.id)}" value="${escapeHtml(lot.allocatedBudget)}" aria-label="Budget de base pour ${escapeHtml(lot.name)}">
        <span class="text-dim">€</span>
      </div>
    </td>
    <td class="text-right font-mono ${escapeHtml(lot.totalSpent > 0 ? 'text-amber' : 'text-dim')} lot-spent-cell" style="font-weight: 700;">
      ${escapeHtml(lot.totalSpent > 0 ? formatCurrency(lot.totalSpent) : '—')}
    </td>
    <td class="text-right font-mono text-cyan" style="font-weight: 600;">
      ${escapeHtml(lot.spentAxel > 0 ? formatCurrency(lot.spentAxel) : '—')}
    </td>
    <td class="text-right font-mono text-violet" style="font-weight: 600;">
      ${escapeHtml(lot.spentAriane > 0 ? formatCurrency(lot.spentAriane) : '—')}
    </td>
    <td class="text-right lot-rem-cell font-mono"></td>
    <td class="lot-progress-cell">
      <div class="tfoot-progress-wrap">
        <div class="tfoot-progress-bar">
          <div class="tfoot-progress-fill lot-progress-fill" style="width: ${escapeHtml(clampedPct.toFixed(1))}%; background-color: ${escapeHtml(barColor)};"></div>
        </div>
        <span class="tfoot-progress-label lot-progress-label font-mono ${escapeHtml(lot.isOverBudget ? 'text-rose' : '')}">
          ${escapeHtml(lot.percentConsumed.toFixed(1))}%
        </span>
      </div>
    </td>
    <td class="text-center">
      <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
        <button type="button" class="lcl-actions-btn btn-edit-lot" data-id="${escapeHtml(lot.id)}" title="Modifier ce lot">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        </button>
        <button type="button" class="delete-btn btn-delete-lot" data-id="${escapeHtml(lot.id)}" title="Supprimer ce lot">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    </td>
  `;
  const remCell = tr.querySelector('.lot-rem-cell');
  if (remCell) remCell.replaceChildren(createLotRemainingNode(lot.remaining, lot.allocatedBudget));
  return tr;
}

/**
 * Update the multi-row lots footer (lots sum, free reserve, and global envelope totals).
 * @param {Object} m Computed travaux metrics
 */
export function updateLotsTableFooter(m) {
  const totalAlloc = m.totalAllocatedLots != null ? m.totalAllocatedLots : m.initialBudget;
  const rem = m.lotsRemaining != null ? m.lotsRemaining : m.remainingBudget;
  const pct = m.lotsSpentPct != null ? m.lotsSpentPct : (m.lotsPercentageConsumed != null ? m.lotsPercentageConsumed : m.percentageConsumed);

  setElText('tfoot-lots-budget', formatCurrency(totalAlloc));
  setElText('tfoot-lots-spent', formatCurrency(m.totalConsumed));
  setElText('tfoot-lots-axel', formatCurrency(m.totalAxel));
  setElText('tfoot-lots-ariane', formatCurrency(m.totalAriane));

  const footRem = document.getElementById('tfoot-lots-remaining');
  if (footRem) {
    const isNeg = rem < 0;
    footRem.textContent = `${isNeg ? '-' : '+'}${formatCurrency(Math.abs(rem))}`;
    footRem.className = `text-right font-mono ${isNeg ? 'text-rose' : 'text-emerald'}`;
  }

  const footFill = document.getElementById('tfoot-lots-progress-fill');
  if (footFill) footFill.style.width = `${Math.min(100, pct).toFixed(2)}%`;
  setElText('tfoot-lots-progress-pct', `${pct.toFixed(1)}%`);

  const statusBadge = document.getElementById('tfoot-lots-status-badge');
  if (statusBadge) {
    if (rem < 0) {
      statusBadge.textContent = `Dépassement lots (+${formatCurrency(Math.abs(rem))})`;
      statusBadge.style.background = 'rgba(244,63,94,0.15)';
      statusBadge.style.color = '#f43f5e';
    } else {
      statusBadge.textContent = 'Lots chiffrés';
      statusBadge.style.background = 'rgba(56,189,248,0.15)';
      statusBadge.style.color = '#38bdf8';
    }
  }

  const remBudget = m.remainingBudget != null ? m.remainingBudget : (m.initialBudget - m.totalConsumed);
  const plannedRem = m.lotsRemaining != null ? m.lotsRemaining : (totalAlloc - m.totalConsumed);
  const unalloc = m.unallocatedBudget != null ? m.unallocatedBudget : Number((remBudget - plannedRem).toFixed(2));
  const isUnallocNeg = unalloc < 0;

  setElText('tfoot-reserve-calc-label', `Solde enveloppe (${formatCurrency(remBudget)}) − Prévu chantiers (${formatCurrency(plannedRem)})`);

  const reserveEl = document.getElementById('tfoot-reserve-budget');
  if (reserveEl) {
    reserveEl.textContent = `${isUnallocNeg ? '-' : '+'}${formatCurrency(Math.abs(unalloc))}`;
    reserveEl.className = `text-right font-mono ${isUnallocNeg ? 'text-rose' : 'text-emerald'}`;
  }
  const reserveRemEl = document.getElementById('tfoot-reserve-remaining');
  if (reserveRemEl) {
    reserveRemEl.textContent = `${isUnallocNeg ? '-' : '+'}${formatCurrency(Math.abs(unalloc))}`;
    reserveRemEl.className = `text-right font-mono ${isUnallocNeg ? 'text-rose' : 'text-emerald'}`;
  }
  const marginPct = m.initialBudget > 0 ? (Math.max(0, unalloc) / m.initialBudget) * 100 : 0;
  setElText('tfoot-reserve-pct', `${marginPct.toFixed(1)}% de l'enveloppe`);

  const reserveBadge = document.getElementById('tfoot-reserve-badge');
  if (reserveBadge) {
    if (unalloc > 0) {
      reserveBadge.textContent = 'Réserve libre';
      reserveBadge.style.background = 'rgba(16,185,129,0.12)';
      reserveBadge.style.color = '#34d399';
    } else if (unalloc < 0) {
      reserveBadge.textContent = `Dépassement (-${formatCurrency(Math.abs(unalloc))})`;
      reserveBadge.style.background = 'rgba(244,63,94,0.15)';
      reserveBadge.style.color = '#f43f5e';
    } else {
      reserveBadge.textContent = '100% alloué';
      reserveBadge.style.background = 'rgba(56,189,248,0.15)';
      reserveBadge.style.color = '#38bdf8';
    }
  }

  setElText('tfoot-global-budget', formatCurrency(m.initialBudget));
  setElText('tfoot-global-spent', formatCurrency(m.totalConsumed));
  setElText('tfoot-global-axel', formatCurrency(m.totalAxel));
  setElText('tfoot-global-ariane', formatCurrency(m.totalAriane));

  const globRem = m.remainingBudget;
  const isGlobNeg = globRem < 0;
  const globRemEl = document.getElementById('tfoot-global-remaining');
  if (globRemEl) {
    globRemEl.textContent = `${isGlobNeg ? '-' : '+'}${formatCurrency(Math.abs(globRem))}`;
    globRemEl.className = `text-right font-mono ${isGlobNeg ? 'text-rose' : 'text-emerald'}`;
  }

  const globPct = m.percentageConsumed != null ? m.percentageConsumed : (m.initialBudget > 0 ? (m.totalConsumed / m.initialBudget) * 100 : 0);
  const globFill = document.getElementById('tfoot-global-progress-fill');
  if (globFill) globFill.style.width = `${Math.min(100, globPct).toFixed(2)}%`;
  setElText('tfoot-global-progress-pct', `${globPct.toFixed(1)}%`);
}

/**
 * Render the renovation lots breakdown table and KPI strip.
 * @param {Object} m
 */
export function renderTravauxLotsTable(m) {
  const tbody = document.getElementById('travaux-lots-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  updateLotsKpiStrip(m);
  for (const lot of (m.lots || [])) {
    tbody.appendChild(createLotRowElement(lot));
  }
  updateLotsTableFooter(m);
}

/**
 * Generate and download UTF-8 BOM CSV file summarizing lots and renovation expenses.
 * @param {Object} appState
 */
export function exportTravauxCsv(appState) {
  const m = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);
  const csv = generateTravauxCsvContent(m);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dlAnchor = document.createElement('a');
  dlAnchor.setAttribute('href', url);
  dlAnchor.setAttribute('download', `Suivi_Travaux_Renovation_50k_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(dlAnchor);
  dlAnchor.click();
  dlAnchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Filter renovation expense items by search string and reimbursement status.
 * @param {Array} items
 * @param {string} query
 * @param {'all'|'unreimbursed'|'reimbursed'} filterStatus
 * @returns {Array}
 */
export function filterTravauxItems(items, query, filterStatus) {
  const q = (query || '').toLowerCase().trim();
  return (items || []).filter(item => {
    if (filterStatus === 'unreimbursed' && item.reimbursed) return false;
    if (filterStatus === 'reimbursed' && !item.reimbursed) return false;
    if (!q) return true;
    const matchReason = (item.reason || '').toLowerCase().includes(q);
    const matchNotes = (item.notes || '').toLowerCase().includes(q);
    return matchReason || matchNotes;
  });
}

/**
 * Create a single travaux invoice/advance table row (parent task or subtask).
 * @param {Object} item
 * @param {Object|null} lot
 * @param {boolean} [isSubtask=false]
 * @returns {HTMLTableRowElement}
 */
export function createTravauxItemRow(item, lot, isSubtask = false) {
  const totalItem = (Number(item.amountAxel) || 0) + (Number(item.amountAriane) || 0);
  const tr = document.createElement('tr');
  tr.dataset.id = item.id;
  tr.className = (item.reimbursed ? 'row-reimbursed ' : '') + (isSubtask ? 'row-subtask' : 'row-parent-task');

  const lotBadge = lot
    ? createDomEl('span', {
      className: 'badge-tag',
      style: 'background: rgba(14, 165, 233, 0.12); color: #38bdf8; font-size: 0.72rem; margin-left: 6px; padding: 2px 7px; border-radius: 6px;'
    }, [`${lot.icon || '🔨'} ${lot.name.split('(')[0].trim()}`])
    : null;

  const reasonBlock = isSubtask
    ? createDomEl('div', { className: 'subtask-indent', style: 'display:flex; align-items:center; gap:6px; padding-left:18px;' }, [
      createDomEl('span', { className: 'subtask-branch', style: 'color:var(--text-dim); font-size:1.1rem; line-height:1;' }, ['↳']),
      createDomEl('span', { style: 'font-weight:600; color:#e2e8f0;' }, [item.reason || '']),
      createDomEl('span', { className: 'badge-tag', style: 'background:rgba(148,163,184,0.12); color:#94a3b8; font-size:0.68rem; padding:1px 6px;' }, ['Sous-tâche']),
      lotBadge
    ])
    : createDomEl('div', { style: 'font-weight: 700; color: #ffffff; display: flex; align-items: center; flex-wrap: wrap; gap: 4px;' }, [
      createDomEl('span', {}, [item.reason || '']),
      lotBadge
    ]);

  tr.innerHTML = `
    <td style="white-space: nowrap; font-size:0.85rem;">${escapeHtml(formatDateFR(item.date))}</td>
    <td class="trv-reason-cell"></td>
    <td class="text-right font-mono" style="font-weight: 700; color: ${escapeHtml(item.amountAxel > 0 ? '#38bdf8' : 'var(--text-dim)')};">
      ${escapeHtml(item.amountAxel > 0 ? formatCurrency(item.amountAxel) : '—')}
    </td>
    <td class="text-right font-mono" style="font-weight: 700; color: ${escapeHtml(item.amountAriane > 0 ? '#c084fc' : 'var(--text-dim)')};">
      ${escapeHtml(item.amountAriane > 0 ? formatCurrency(item.amountAriane) : '—')}
    </td>
    <td class="text-right font-mono" style="font-weight: 800; font-size: 0.95rem; color: #ffffff;">
      ${escapeHtml(formatCurrency(totalItem))}
    </td>
    <td class="text-center">
      <button type="button" class="reimbursed-toggle-btn ${escapeHtml(item.reimbursed ? 'status-yes' : 'status-no')} btn-toggle-reimbursed" data-id="${escapeHtml(item.id)}" title="Changer le statut de remboursement">
        ${escapeHtml(item.reimbursed ? '✓ Remboursé' : 'Non remboursé')}
      </button>
    </td>
    <td class="text-center">
      <div class="trv-actions-slot" style="display:flex; align-items:center; justify-content:center; gap:6px;">
        <button type="button" class="lcl-actions-btn btn-edit-trv" data-id="${escapeHtml(item.id)}" title="Modifier">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        </button>
        <button type="button" class="delete-btn btn-delete-trv" data-id="${escapeHtml(item.id)}" title="Supprimer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    </td>
  `;
  const reasonCell = tr.querySelector('.trv-reason-cell');
  if (reasonCell) {
    reasonCell.appendChild(reasonBlock);
    if (item.notes) {
      reasonCell.appendChild(createDomEl('div', {
        style: `font-size:0.75rem; color:var(--text-dim); margin-top:2px; ${isSubtask ? 'padding-left:28px;' : ''}`
      }, [item.notes]));
    }
  }
  if (!isSubtask) {
    const slot = tr.querySelector('.trv-actions-slot');
    if (slot) {
      const addSubBtn = createDomEl('button', {
        type: 'button',
        className: 'lcl-actions-btn btn-add-subtask',
        'data-parent-id': item.id,
        title: 'Ajouter une sous-tâche sous cette ligne'
      }, [createDomEl('span', { style: 'font-size:0.9rem;' }, ['➕'])]);
      slot.insertBefore(addSubBtn, slot.firstChild);
    }
  }
  return tr;
}

/**
 * Update count pills on travaux status filters.
 * @param {Object} m
 * @returns {{unreimbursedCount: number, reimbursedCount: number}}
 */
export function updateTravauxFilterCounters(m) {
  const unreimbursedCount = m.items.filter(x => !x.reimbursed).length;
  const reimbursedCount = m.items.filter(x => x.reimbursed).length;

  setElText('count-trv-all', m.items.length);
  setElText('count-trv-unreimbursed', unreimbursedCount);
  setElText('count-trv-reimbursed', reimbursedCount);

  return { unreimbursedCount, reimbursedCount };
}

/**
 * Update summary totals in the travaux expense log footer.
 * @param {Object} m
 * @param {number} unreimbursedCount
 */
export function updateTravauxFooter(m, unreimbursedCount) {
  setElText('tfoot-axel-total', formatCurrency(m.totalAxel));
  setElText('tfoot-ariane-total', formatCurrency(m.totalAriane));
  setElText('tfoot-consumed-total', formatCurrency(m.totalConsumed));
  setElText('tfoot-remaining-total', formatCurrency(m.remainingBudget));
  setElText('tfoot-initial-display', formatCurrency(m.initialBudget));
  setElText('tfoot-consumed-display', formatCurrency(m.totalConsumed));
  setElText('tfoot-status-summary', `${unreimbursedCount} non remboursé${unreimbursedCount > 1 ? 's' : ''}`);
}

/**
 * Render the hierarchical parent/subtask travaux expenses table.
 * @param {Object} m
 * @param {string} [activeTravauxSearch='']
 * @param {'all'|'unreimbursed'|'reimbursed'} [activeTravauxFilter='all']
 */
export function renderTravauxTable(m, activeTravauxSearch = '', activeTravauxFilter = 'all') {
  const tbody = document.getElementById('travaux-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const { unreimbursedCount } = updateTravauxFilterCounters(m);
  const filtered = filterTravauxItems(m.items, activeTravauxSearch, activeTravauxFilter);

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-dim" style="padding: 28px;">Aucune dépense travaux ne correspond aux critères de recherche.</td></tr>';
  } else {
    const parentItems = [];
    const childrenByParent = {};
    for (const it of filtered) {
      if (it.parentId) {
        if (!childrenByParent[it.parentId]) childrenByParent[it.parentId] = [];
        childrenByParent[it.parentId].push(it);
      } else {
        parentItems.push(it);
      }
    }

    const ordered = [];
    for (const p of parentItems) {
      ordered.push({ item: p, isSubtask: false });
      if (childrenByParent[p.id]) {
        for (const ch of childrenByParent[p.id]) ordered.push({ item: ch, isSubtask: true });
        delete childrenByParent[p.id];
      }
    }
    for (const parentId in childrenByParent) {
      for (const orphan of childrenByParent[parentId]) ordered.push({ item: orphan, isSubtask: true });
    }

    for (const entry of ordered) {
      const lot = resolveItemLot(entry.item, m.lots);
      tbody.appendChild(createTravauxItemRow(entry.item, lot, entry.isSubtask));
    }
  }

  updateTravauxFooter(m, unreimbursedCount);
}

/**
 * Update the Overview dashboard mini-widget for the 50k renovation envelope.
 * @param {Object} m
 */
export function renderTravauxDashboardWidget(m) {
  const dashBudget = document.getElementById('dash-trv-budget');
  if (!dashBudget) return;

  dashBudget.textContent = formatCurrency(m.initialBudget);
  setElText('dash-trv-consumed', formatCurrency(m.totalConsumed));
  setElText('dash-trv-consumed-pct', `${m.percentageConsumed.toFixed(1)}% du budget`);
  setElText('dash-trv-remaining', formatCurrency(m.remainingBudget));
  setElText('dash-trv-remaining-pct', `${m.percentageRemaining.toFixed(1)}% restant`);
  setElText('dash-trv-p1', `Axel : ${formatCurrency(m.totalAxel)}`);
  setElText('dash-trv-p2', `Ariane : ${formatCurrency(m.totalAriane)}`);

  const deltaEl = document.getElementById('dash-trv-delta');
  if (deltaEl) {
    if (m.advanceDelta >= 0) {
      deltaEl.textContent = `Ariane a avancé +${formatCurrency(m.advanceDelta)}`;
      deltaEl.className = 'stat-subtext text-emerald';
    } else {
      deltaEl.textContent = `Axel a avancé +${formatCurrency(Math.abs(m.advanceDelta))}`;
      deltaEl.className = 'stat-subtext text-cyan';
    }
  }

  const dashBarAxel = document.getElementById('dash-trv-bar-axel');
  const dashBarAriane = document.getElementById('dash-trv-bar-ariane');
  const dashBarPlanned = document.getElementById('dash-trv-bar-planned');
  const dashBarRem = document.getElementById('dash-trv-bar-remaining');
  if (dashBarAxel) dashBarAxel.style.width = `${m.axelBudgetPct.toFixed(2)}%`;
  if (dashBarAriane) dashBarAriane.style.width = `${m.arianeBudgetPct.toFixed(2)}%`;
  if (dashBarPlanned) dashBarPlanned.style.width = `${Math.max(0, Math.min(100 - (m.axelBudgetPct + m.arianeBudgetPct), m.pendingPlannedPct)).toFixed(2)}%`;
  if (dashBarRem) dashBarRem.style.width = `${Math.max(0, m.marginPct || 0).toFixed(2)}%`;

  setElText('dash-trv-legend-axel', formatCurrency(m.totalAxel));
  setElText('dash-trv-legend-ariane', formatCurrency(m.totalAriane));
  setElText('dash-trv-legend-planned', formatCurrency(m.pendingPlannedBudget));
  setElText('dash-trv-legend-rem', formatCurrency(m.marginBudget || 0));

  setElText('top-travaux-tag', `Reste ${formatCurrency(m.remainingBudget)}`);
  setElText('top-travaux-consumed', formatCurrency(m.totalConsumed));
  setElText('top-travaux-subtext', `consommé sur ${formatCurrency(m.initialBudget)}`);
}

/**
 * Render Travaux KPI cards and multi-segment allocation progress bars.
 * @param {Object} m
 */
export function renderTravauxKpiAndBars(m) {
  setElText('trv-kpi-total-budget', formatCurrency(m.initialBudget));
  setElText('trv-kpi-consumed', formatCurrency(m.totalConsumed));
  setElText('trv-kpi-consumed-badge', `${m.percentageConsumed.toFixed(1)}% engagé`);
  setElText('trv-kpi-items-count', `Sur ${m.items.length} factures / acomptes`);
  setElText('trv-kpi-remaining', formatCurrency(m.remainingBudget));
  setElText('trv-kpi-remaining-badge', `${m.percentageRemaining.toFixed(1)}% dispo`);

  const planned = m.lotsRemaining != null ? m.lotsRemaining : (m.pendingPlannedBudget != null ? m.pendingPlannedBudget : 0);
  const reserve = m.unallocatedBudget != null ? m.unallocatedBudget : (m.marginBudget || 0);
  setElText('trv-kpi-remaining-subtext', `Dont ${formatCurrency(planned)} prévus chantiers • ${formatCurrency(reserve)} réserve libre`);

  const deltaValEl = document.getElementById('trv-kpi-delta');
  const deltaSubEl = document.getElementById('trv-kpi-delta-sub');
  if (deltaValEl && deltaSubEl) {
    const isArianeLeading = m.advanceDelta >= 0;
    deltaValEl.textContent = `+${formatCurrency(Math.abs(m.advanceDelta))}`;
    deltaValEl.className = `kpi-value font-mono ${isArianeLeading ? 'text-violet' : 'text-cyan'}`;
    deltaSubEl.textContent = isArianeLeading ? "Ariane a avancé plus qu'Axel" : "Axel a avancé plus qu'Ariane";
  }

  if (m.marginBudget > 0) {
    setElText('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers • ${formatCurrency(m.marginBudget)} réserve libre`);
  } else if (m.isOverAllocated) {
    setElText('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers (sur-allocation +${formatCurrency(m.overAllocatedAmount)})`);
  } else {
    setElText('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers à consommer`);
  }

  const barAxel = document.getElementById('trv-bar-axel');
  const barAriane = document.getElementById('trv-bar-ariane');
  const barPlanned = document.getElementById('trv-bar-planned');
  const barRem = document.getElementById('trv-bar-remaining');

  if (barAxel) {
    barAxel.style.width = `${m.axelBudgetPct.toFixed(2)}%`;
    barAxel.title = `Avance Axel : ${formatCurrency(m.totalAxel)} (${m.axelShareOfConsumed.toFixed(1)}% du payé)`;
  }
  if (barAriane) {
    barAriane.style.width = `${m.arianeBudgetPct.toFixed(2)}%`;
    barAriane.title = `Avance Ariane : ${formatCurrency(m.totalAriane)} (${m.arianeShareOfConsumed.toFixed(1)}% du payé)`;
  }
  if (barPlanned) {
    const plannedWidth = Math.min(100 - (m.axelBudgetPct + m.arianeBudgetPct), m.pendingPlannedPct);
    barPlanned.style.width = `${Math.max(0, plannedWidth).toFixed(2)}%`;
    barPlanned.title = `Prévu chantiers restant à payer : ${formatCurrency(m.pendingPlannedBudget)} (${m.pendingPlannedPct.toFixed(1)}% de l'enveloppe)`;
  }
  if (barRem) {
    const remWidth = Math.max(0, m.marginPct || 0);
    barRem.style.width = `${remWidth.toFixed(2)}%`;
    barRem.title = `Réserve libre non allouée : ${formatCurrency(m.marginBudget || 0)} (${(m.marginPct || 0).toFixed(1)}%)`;
  }

  setElText('trv-legend-axel-val', formatCurrency(m.totalAxel));
  setElText('trv-legend-axel-pct', `${m.axelShareOfConsumed.toFixed(1)}% du payé • ${m.axelBudgetPct.toFixed(1)}% du budget`);
  setElText('trv-legend-ariane-val', formatCurrency(m.totalAriane));
  setElText('trv-legend-ariane-pct', `${m.arianeShareOfConsumed.toFixed(1)}% du payé • ${m.arianeBudgetPct.toFixed(1)}% du budget`);
  setElText('trv-legend-planned-val', formatCurrency(m.pendingPlannedBudget));
  setElText('trv-legend-planned-pct', `${m.pendingPlannedPct.toFixed(1)}% de l'enveloppe chantiers`);
  setElText('trv-legend-rem-val', formatCurrency(m.marginBudget || 0));
  setElText('trv-legend-rem-pct', `${(m.marginPct || 0).toFixed(1)}% non engagé`);
}

/**
 * Render the 50/50 travaux partner settlement & direct equalization verdict.
 * @param {Object} m
 */
export function renderTravauxSettlement(m) {
  setElText('trv-reimburse-axel', formatCurrency(m.totalAxel));
  setElText('trv-reimburse-axel-status', m.unreimbursedAxel > 0 ? `À percevoir : ${formatCurrency(m.unreimbursedAxel)}` : '✓ Entièrement remboursé');
  setElText('trv-reimburse-ariane', formatCurrency(m.totalAriane));
  setElText('trv-reimburse-ariane-status', m.unreimbursedAriane > 0 ? `À percevoir : ${formatCurrency(m.unreimbursedAriane)}` : '✓ Entièrement remboursé');
  setElText('trv-reimburse-total', formatCurrency(m.totalConsumed));
  setElText('trv-reimburse-after-rem', formatCurrency(m.remainingBudget));
  setElText('trv-eq-target-50', formatCurrency(m.target50Share));

  const diffAxel50 = m.axelOwesAriane50;
  const eqAxelEl = document.getElementById('trv-eq-paid-axel');
  const eqArianeEl = document.getElementById('trv-eq-paid-ariane');
  const eqVerdictEl = document.getElementById('trv-eq-verdict-text');

  if (!eqAxelEl || !eqArianeEl || !eqVerdictEl) return;

  if (diffAxel50 > 0.005) {
    eqAxelEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAxel)} `),
      createDomEl('small', { className: 'text-rose' }, [`(-${formatCurrency(diffAxel50)})`])
    );
    eqArianeEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAriane)} `),
      createDomEl('small', { className: 'text-emerald' }, [`(+${formatCurrency(diffAxel50)})`])
    );
    eqVerdictEl.replaceChildren(
      createDomEl('strong', {}, [`Axel doit virer ${formatCurrency(diffAxel50)} à Ariane`]),
      document.createTextNode(` pour atteindre une égalité parfaite (${formatCurrency(m.target50Share)} chacun).`)
    );
  } else if (diffAxel50 < -0.005) {
    const oweAriane = Math.abs(diffAxel50);
    eqAxelEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAxel)} `),
      createDomEl('small', { className: 'text-emerald' }, [`(+${formatCurrency(oweAriane)})`])
    );
    eqArianeEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAriane)} `),
      createDomEl('small', { className: 'text-rose' }, [`(-${formatCurrency(oweAriane)})`])
    );
    eqVerdictEl.replaceChildren(
      createDomEl('strong', {}, [`Ariane doit virer ${formatCurrency(oweAriane)} à Axel`]),
      document.createTextNode(` pour atteindre une égalité parfaite (${formatCurrency(m.target50Share)} chacun).`)
    );
  } else {
    eqAxelEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAxel)} `),
      createDomEl('small', { className: 'text-emerald' }, ['(Égalité)'])
    );
    eqArianeEl.replaceChildren(
      document.createTextNode(`${formatCurrency(m.totalAriane)} `),
      createDomEl('small', { className: 'text-emerald' }, ['(Égalité)'])
    );
    eqVerdictEl.replaceChildren(
      createDomEl('strong', {}, ['Parité parfaite !']),
      document.createTextNode(` Axel et Ariane ont chacun avancé exactement la même somme (${formatCurrency(m.target50Share)}).`)
    );
  }
}

/**
 * Populate form fields when opening the add/edit travaux item modal.
 * @param {Object} appState
 * @param {Object|null} item
 * @param {string|null} parentId
 * @param {HTMLElement|null} modalTitle
 * @param {HTMLSelectElement|null} lotSelect
 * @param {HTMLSelectElement|null} parentSelect
 */
export function populateTravauxModal(appState, item, parentId, modalTitle, lotSelect, parentSelect) {
  if (parentSelect) {
    const allItems = appState.travauxFund?.items || [];
    const validParents = allItems.filter(x => !item || x.id !== item.id);
    populateSelectOptions(
      parentSelect,
      [
        { value: '', label: '-- Dépense principale (aucune) --' },
        ...validParents.map(p => ({ value: p.id, label: `↳ ${p.reason}` }))
      ],
      item ? (item.parentId || '') : (parentId || '')
    );
  }

  if (item) {
    if (modalTitle) modalTitle.textContent = 'Modifier la dépense travaux';
    document.getElementById('modal-trv-id').value = item.id;
    document.getElementById('modal-trv-reason').value = item.reason || '';
    if (lotSelect && item.lotId) lotSelect.value = item.lotId;
    document.getElementById('modal-trv-date').value = item.date || new Date().toISOString().slice(0, 10);
    document.getElementById('modal-trv-reimbursed').value = item.reimbursed ? 'true' : 'false';
    document.getElementById('modal-trv-axel').value = (Number(item.amountAxel) || 0).toFixed(2);
    document.getElementById('modal-trv-ariane').value = (Number(item.amountAriane) || 0).toFixed(2);
    document.getElementById('modal-trv-notes').value = item.notes || '';
  } else {
    const parentObj = parentId ? (appState.travauxFund?.items || []).find(x => x.id === parentId) : null;
    if (modalTitle) {
      modalTitle.textContent = parentObj ? `Ajouter une sous-tâche à "${parentObj.reason}"` : 'Ajouter une dépense travaux';
    }
    document.getElementById('modal-trv-id').value = '';
    document.getElementById('modal-trv-reason').value = '';
    if (lotSelect && parentObj && parentObj.lotId) lotSelect.value = parentObj.lotId;
    document.getElementById('modal-trv-date').value = parentObj?.date || new Date().toISOString().slice(0, 10);
    document.getElementById('modal-trv-reimbursed').value = 'false';
    document.getElementById('modal-trv-axel').value = '0.00';
    document.getElementById('modal-trv-ariane').value = '0.00';
    document.getElementById('modal-trv-notes').value = '';
  }
}

/**
 * Render all sections of the Enveloppe Travaux tab.
 * @param {Object} m
 * @param {string} [activeTravauxSearch='']
 * @param {'all'|'unreimbursed'|'reimbursed'} [activeTravauxFilter='all']
 */
export function renderTravauxTab(m, activeTravauxSearch = '', activeTravauxFilter = 'all') {
  const trvPane = document.getElementById('pane-travaux');
  if (!trvPane) return;

  renderTravauxKpiAndBars(m);
  renderTravauxSettlement(m);
  renderTravauxLotsTable(m);
  renderTravauxTable(m, activeTravauxSearch, activeTravauxFilter);
}
