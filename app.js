/**
 * DuoBudget • Couple Finance Management & Real-time Loan Equalizer
 * Refactored Modular Architecture (Cyclomatic Complexity < 6)
 * Native ES Module running seamlessly in browser and Node test runner.
 */

import {
  calculateBudgets,
  calculateTravauxMetrics
} from './js/finance.js';

import {
  DEFAULT_STATE,
  getActiveStorageKey,
  loadState,
  validateAndMigrateState
} from './js/state.js';

import { getLotProgressBarConfig } from './js/travaux-ui.js';

import { createLotRemainingNode } from './js/dom.js';

import {
  updateSimulatorRealtime as runSimulatorRealtime,
  updateDashboardCoupleCards,
  renderSimulatorView
} from './js/simulator-ui.js';

import {
  exportTravauxCsv,
  renderTravauxTable,
  renderTravauxDashboardWidget,
  renderTravauxKpiAndBars,
  renderTravauxSettlement,
  renderTravauxTab
} from './js/travaux-view.js';

import {
  renderLclTab,
  renderRevolutTab,
  renderRecentExpensesTable,
  renderTransfersComparison,
  renderSummaryStrip,
  renderLclVsRevolutDonut
} from './js/accounts-view.js';

import { renderSpendingSankey } from './js/sankey-view.js';

import {
  getActiveProfileObj,
  persistAccountCookieAndBackend,
  renderExpensesTab,
  renderAuthorizedDevices,
  renderProfilesTab
} from './js/profiles-view.js';

import { bindDeviceSecurityHandlers } from './js/device-security.js';
import { createModalControllers } from './js/modals-controller.js';
import { bindDataTransferHandlers, bindBankingHandlers } from './js/banking-sync.js';

// ============================================================
// 1. STATE & PERSISTENCE
// ============================================================

let appState = loadState(getActiveStorageKey(), DEFAULT_STATE);
let saveTimeout = null;
let isUserModified = false;
let isHydratedFromServer = (typeof window !== 'undefined' && !!window.__INITIAL_STATE__);
let sankeyPeriod = 'monthly';
let sankeyIncludePersonal = true;
let selectedProfileSubpage = (appState.activeProfileId && appState.activeProfileId !== '')
  ? appState.activeProfileId
  : (appState.profiles?.[0]?.id || 'p1');
let selectedExpensesFilter = 'all';

function syncBackend() {
  if (!isUserModified || !isHydratedFromServer) return;
  if (typeof fetch === 'function' && typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
    fetch('api.php?action=import_json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(appState)
    }).catch(err => console.warn('Backend sync warning:', err));
  }
}

function saveStateDebounced() {
  isUserModified = true;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveStateImmediate();
  }, 300);
}

function saveStateImmediate() {
  isUserModified = true;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getActiveStorageKey(), JSON.stringify(appState));
    }
  } catch (e) {
    console.error('LocalStorage save failed:', e);
  }
  syncBackend();
}

function getBorrowerProfile() {
  return (appState.profiles || []).find(p => p.id === appState.simulator?.borrowerId) || appState.profiles[0];
}

function getLenderProfile() {
  return (appState.profiles || []).find(p => p.id === appState.simulator?.lenderId) || appState.profiles[1];
}

// Active filters for Travaux
let activeTravauxSearch = '';
let activeTravauxFilter = 'all'; // 'all', 'unreimbursed', 'reimbursed'

/** Returns shared context object passed to simulator helpers. */
function getSimulatorCtx() {
  return { appState, getBorrowerProfile, getLenderProfile, saveStateDebounced };
}

/** Triggers real-time simulator recalculation and state debounce. */
function updateSimulatorRealtime(activeInputId = null) {
  runSimulatorRealtime(getSimulatorCtx(), activeInputId);
}

/** Switches active household account and persists preference. */
function switchActiveAccount(profileId, openPage = false) {
  const cleanId = profileId ? String(profileId) : '';
  appState.activeProfileId = cleanId;
  if (cleanId) selectedProfileSubpage = cleanId;
  saveStateImmediate();
  persistAccountCookieAndBackend(cleanId);
  renderAll();
  if (openPage && cleanId) {
    document.getElementById('tab-btn-profiles')?.click();
  }
}

/** Orchestrates full re-render across all DuoBudget views. */
function renderAll() {
  const data = calculateBudgets(appState);
  const travauxMetrics = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);

  renderSummaryStrip(appState, data);
  renderLclVsRevolutDonut(data.lclTotal, data.revolutBudgetTotal);
  renderSpendingSankey(appState, data, travauxMetrics, { sankeyPeriod, sankeyIncludePersonal });
  renderSimulatorView(getSimulatorCtx(), data);
  updateDashboardCoupleCards(appState, data, getBorrowerProfile(), getLenderProfile());
  renderTransfersComparison(appState, data);
  renderLclTab(appState, data);
  renderRevolutTab(appState);
  renderRecentExpensesTable(appState);
  renderExpensesTab(appState, data, selectedExpensesFilter);
  selectedProfileSubpage = renderProfilesTab(appState, data, selectedProfileSubpage);
  renderTravauxDashboardWidget(travauxMetrics);
  renderTravauxTab(travauxMetrics, activeTravauxSearch, activeTravauxFilter);
}

// ============================================================
// 5. EVENT LISTENERS & ACTION DISPATCHER (REFACTORED)
// ============================================================

// Declarative click actions to eliminate high cyclomatic complexity
function handleToggleReimbursed(target) {
  const trvId = target.dataset.id;
  const item = (appState.travauxFund?.items || []).find(x => x.id === trvId);
  if (item) {
    item.reimbursed = !item.reimbursed;
    saveStateImmediate();
    renderAll();
  }
}

function handleEditTrv(target) {
  const trvId = target.dataset.id;
  const item = (appState.travauxFund?.items || []).find(x => x.id === trvId);
  if (item) modalControllers?.openTravauxModal(item);
}

function handleDeleteTrv(target) {
  const trvId = target.dataset.id;
  if (confirm('Voulez-vous supprimer cette ligne de travaux ?')) {
    appState.travauxFund.items = appState.travauxFund.items.filter(x => x.id !== trvId);
    saveStateImmediate();
    renderAll();
  }
}

function handleEditLot(target) {
  const lotId = target.dataset.id;
  const lot = (appState.travauxFund?.lots || []).find(l => l.id === lotId);
  if (lot) modalControllers?.openLotModal(lot);
}

function handleDeleteLot(target) {
  const lotId = target.dataset.id;
  if (confirm('Voulez-vous supprimer ce lot de travaux ?')) {
    appState.travauxFund.lots = (appState.travauxFund?.lots || []).filter(l => l.id !== lotId);
    saveStateImmediate();
    renderAll();
  }
}

function handleEditLcl(target) {
  const btn = target.closest('.btn-edit-lcl') || target;
  const lclId = btn.dataset.id;
  const item = (appState.lclItems || []).find(x => x.id === lclId);
  if (!item) return;

  const modal = document.getElementById('lcl-item-modal');
  const title = document.getElementById('lcl-item-modal-title');
  if (title) title.textContent = 'Modifier le poste LCL';
  document.getElementById('modal-lcl-id').value = item.id;
  document.getElementById('modal-lcl-label').value = item.label || '';
  document.getElementById('modal-lcl-amount').value = item.amount || 0;
  document.getElementById('modal-lcl-category').value = item.category || 'credit';
  document.getElementById('modal-lcl-notes').value = item.notes || '';
  if (modal) modal.style.display = 'flex';
}

function handleDeleteLcl(target) {
  const btn = target.closest('.btn-delete-lcl') || target;
  const lclId = btn.dataset.id;
  if (confirm('Supprimer cette charge fixe LCL ?')) {
    appState.lclItems = (appState.lclItems || []).filter(x => x.id !== lclId);
    saveStateImmediate();
    renderAll();
  }
}

function handleDeleteExpense(target) {
  const expId = target.dataset.id;
  if (confirm('Voulez-vous supprimer cette dépense ?')) {
    appState.expenses = (appState.expenses || []).filter(x => x.id !== expId);
    saveStateImmediate();
    renderAll();
  }
}

function handleAddSubtask(target) {
  const parentId = target.dataset.parentId;
  modalControllers?.openTravauxModal(null, parentId);
}

function handleDeleteEnvelope(target) {
  const envId = target.dataset.id;
  if (confirm('Voulez-vous supprimer cette enveloppe budgétaire Revolut ?')) {
    appState.revolutEnvelopes = (appState.revolutEnvelopes || []).filter(e => e.id !== envId);
    saveStateImmediate();
    renderAll();
  }
}

function handleDeletePersonalExpense(target) {
  const id = target.dataset.id;
  appState.personalExpenses = (appState.personalExpenses || []).filter(pe => pe.id !== id);
  saveStateImmediate();
  renderAll();
}

function handleOpenPersonalPage(target) {
  const profId = target.dataset.profileId;
  if (profId) {
    selectedProfileSubpage = renderProfilesTab(appState, null, profId);
    document.getElementById('profiles-subtabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function handleTakeAccount(target) {
  const profId = target.dataset.profileId;
  if (profId) switchActiveAccount(profId);
}

const CLICK_DISPATCHERS = [
  { selector: '.btn-toggle-reimbursed', handler: handleToggleReimbursed },
  { selector: '.btn-add-subtask', handler: handleAddSubtask },
  { selector: '.btn-edit-trv, .btn-edit-travaux', handler: handleEditTrv },
  { selector: '.btn-delete-trv, .btn-delete-travaux', handler: handleDeleteTrv },
  { selector: '.btn-edit-lot', handler: handleEditLot },
  { selector: '.btn-delete-lot', handler: handleDeleteLot },
  { selector: '.btn-edit-lcl', handler: handleEditLcl },
  { selector: '.btn-delete-lcl', handler: handleDeleteLcl },
  { selector: '.btn-delete-envelope', handler: handleDeleteEnvelope },
  { selector: '.btn-delete-expense', handler: handleDeleteExpense },
  { selector: '.btn-delete-personal-expense', handler: handleDeletePersonalExpense },
  { selector: '.btn-open-personal-page', handler: handleOpenPersonalPage },
  { selector: '.btn-take-account, .btn-quick-take-account', handler: handleTakeAccount },
  { selector: '#btn-profile-logout', handler: () => switchActiveAccount('') }
];

let modalControllers = null;

// Initialization
function initApp() {
  renderAll();
  modalControllers = createModalControllers({
    getState: () => appState,
    saveStateImmediate,
    renderAll
  });
  modalControllers.bindModalHandlers();

  if (!isHydratedFromServer && typeof fetch === 'function' && typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
    fetch('api.php?action=get_state')
      .then(r => r.json())
      .then(data => {
        if (data && data.success && data.state) {
          appState = validateAndMigrateState(data.state, DEFAULT_STATE);
          isHydratedFromServer = true;
          renderAll();
        }
      })
      .catch(() => { });
  }

  // Navigation Tabs
  document.querySelectorAll('.nav-tab').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => {
      document.querySelectorAll('.nav-tab').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

      tabBtn.classList.add('active');
      tabBtn.setAttribute('aria-selected', 'true');
      const targetPane = document.getElementById(`pane-${tabBtn.dataset.tab}`);
      if (targetPane) targetPane.classList.add('active');
      if (window.location.hash !== `#${tabBtn.dataset.tab}`) {
        window.history.replaceState(null, '', `#${tabBtn.dataset.tab}`);
      }
    });
  });

  // Hash-based tab routing
  function handleHashNavigation() {
    const tabName = (window.location.hash || '').replace('#', '');
    if (tabName) {
      const targetBtn = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
      if (targetBtn) targetBtn.click();
    }
  }
  handleHashNavigation();
  window.addEventListener('hashchange', handleHashNavigation);

  // Quick jump buttons
  const jumpBtn = document.getElementById('btn-jump-to-simulator');
  if (jumpBtn) {
    jumpBtn.addEventListener('click', () => {
      const simTab = document.getElementById('tab-btn-simulator');
      if (simTab) simTab.click();
    });
  }
  const jumpSim = document.getElementById('card-quick-equalizer');
  if (jumpSim) jumpSim.addEventListener('click', () => document.getElementById('tab-btn-simulator')?.click());
  const jumpTrv = document.getElementById('card-quick-travaux');
  if (jumpTrv) jumpTrv.addEventListener('click', () => document.getElementById('tab-btn-travaux')?.click());
  const jumpTrv2 = document.getElementById('btn-jump-to-travaux');
  if (jumpTrv2) jumpTrv2.addEventListener('click', () => document.getElementById('tab-btn-travaux')?.click());
  const jumpTrv3 = document.getElementById('dash-travaux-card');
  if (jumpTrv3) jumpTrv3.addEventListener('click', () => document.getElementById('tab-btn-travaux')?.click());

  document.querySelectorAll('.sankey-period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sankeyPeriod = btn.dataset.period === 'annual' ? 'annual' : 'monthly';
      const data = calculateBudgets(appState);
      const travauxMetrics = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);
      renderSpendingSankey(appState, data, travauxMetrics, { sankeyPeriod, sankeyIncludePersonal });
    });
  });

  const btnSankeyPers = document.getElementById('btn-sankey-toggle-personal');
  if (btnSankeyPers) {
    btnSankeyPers.addEventListener('click', () => {
      sankeyIncludePersonal = !sankeyIncludePersonal;
      const data = calculateBudgets(appState);
      const travauxMetrics = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);
      renderSpendingSankey(appState, data, travauxMetrics, { sankeyPeriod, sankeyIncludePersonal });
    });
  }

  // Header Domus-style Account Switcher & Profile Subpages
  const headerAccSelect = document.getElementById('header-active-profile-select');
  if (headerAccSelect) {
    headerAccSelect.addEventListener('change', (e) => {
      switchActiveAccount(e.target.value);
    });
  }
  const headerAvatar = document.getElementById('header-account-avatar');
  if (headerAvatar) {
    headerAvatar.style.cursor = 'pointer';
    headerAvatar.addEventListener('click', () => {
      const active = getActiveProfileObj(appState);
      selectedProfileSubpage = active ? active.id : (appState.profiles?.[0]?.id || 'p1');
      document.getElementById('tab-btn-profiles')?.click();
      selectedProfileSubpage = renderProfilesTab(appState, null, selectedProfileSubpage);
    });
  }
  document.querySelectorAll('.profile-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedProfileSubpage = renderProfilesTab(appState, null, btn.dataset.subpage || 'p1');
    });
  });

  const persForm = document.getElementById('personal-expense-add-form');
  if (persForm) {
    persForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const labelEl = document.getElementById('input-personal-label');
      const catEl = document.getElementById('input-personal-category');
      const amtEl = document.getElementById('input-personal-amount');
      const label = (labelEl?.value || '').trim();
      const amount = parseFloat(amtEl?.value) || 0;
      if (!label) return;
      const ownerId = selectedProfileSubpage !== 'household'
        ? selectedProfileSubpage
        : (appState.activeProfileId || appState.profiles?.[0]?.id || 'p1');
      if (!Array.isArray(appState.personalExpenses)) appState.personalExpenses = [];
      appState.personalExpenses.push({
        id: `pers-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ownerId,
        label,
        category: catEl?.value || 'Autres',
        amount: Math.max(0, amount)
      });
      if (labelEl) labelEl.value = '';
      if (amtEl) amtEl.value = '';
      saveStateImmediate();
      renderAll();
    });
  }

  const expensesPageForm = document.getElementById('expenses-page-add-form');
  if (expensesPageForm) {
    expensesPageForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const ownerEl = document.getElementById('input-expenses-page-profile');
      const labelEl = document.getElementById('input-expenses-page-label');
      const catEl = document.getElementById('input-expenses-page-category');
      const amtEl = document.getElementById('input-expenses-page-amount');
      const label = (labelEl?.value || '').trim();
      const amount = parseFloat(amtEl?.value) || 0;
      if (!label) return;
      const ownerId = ownerEl?.value || appState.profiles?.[0]?.id || 'p1';
      if (!Array.isArray(appState.personalExpenses)) appState.personalExpenses = [];
      appState.personalExpenses.push({
        id: `pers-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ownerId,
        label,
        category: catEl?.value || 'Autres',
        amount: Math.max(0, amount)
      });
      if (labelEl) labelEl.value = '';
      if (amtEl) amtEl.value = '';
      saveStateImmediate();
      renderAll();
    });
  }

  document.querySelectorAll('.expenses-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedExpensesFilter = btn.dataset.filter || 'all';
      renderExpensesTab(appState, null, selectedExpensesFilter);
    });
  });

  // Profile Net Incomes, Split Rule & Actual Transfers
  document.addEventListener('input', (e) => {
    if (e.target.classList.contains('transfer-input')) {
      if (!appState.actualTransfers) appState.actualTransfers = {};
      const id = e.target.id;
      const val = parseFloat(e.target.value) || 0;
      if (id === 'actual-lcl-p1') appState.actualTransfers.p1Lcl = val;
      if (id === 'actual-lcl-p2') appState.actualTransfers.p2Lcl = val;
      if (id === 'actual-rev-p1') appState.actualTransfers.p1Rev = val;
      if (id === 'actual-rev-p2') appState.actualTransfers.p2Rev = val;
      saveStateDebounced();
      const data = calculateBudgets(appState);
      renderTransfersComparison(appState, data);
    }
    if (e.target.classList.contains('input-env-budget')) {
      const envId = e.target.dataset.id;
      const val = parseFloat(e.target.value) || 0;
      const env = (appState.revolutEnvelopes || []).find(x => x.id === envId);
      if (env) {
        env.budget = val;
        renderAll();
        saveStateDebounced();
      }
    }
    if (e.target.classList.contains('input-lot-budget')) {
      const lotId = e.target.dataset.id;
      const val = parseFloat(e.target.value) || 0;
      const lot = (appState.travauxFund?.lots || []).find(x => x.id === lotId);
      if (lot) {
        lot.allocatedBudget = val;
        saveStateDebounced();
        const m = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);
        const row = e.target.closest('tr');
        if (row) {
          const lotStat = (m.lots || []).find(l => l.id === lotId) || {
            remaining: val - (lot.totalSpent || 0),
            percentConsumed: val > 0 ? ((lot.totalSpent || 0) / val) * 100 : 0,
            isOverBudget: (lot.totalSpent || 0) > val,
            allocatedBudget: val
          };
          const remCell = row.querySelector('.lot-rem-cell');
          if (remCell) remCell.replaceChildren(createLotRemainingNode(lotStat.remaining, val));
          const { barColor, clampedPct } = getLotProgressBarConfig(lotStat.percentConsumed, lotStat.isOverBudget);
          const fill = row.querySelector('.lot-progress-fill');
          if (fill) {
            fill.style.width = `${clampedPct.toFixed(1)}%`;
            fill.style.backgroundColor = barColor;
          }
          const pctLabel = row.querySelector('.lot-progress-label');
          if (pctLabel) {
            pctLabel.textContent = `${lotStat.percentConsumed.toFixed(1)}%`;
            pctLabel.className = `lot-progress-label font-mono ${lotStat.isOverBudget ? 'text-rose' : ''}`;
          }
        }
        updateLotsKpiStrip(m);
        updateLotsTableFooter(m);
        renderTravauxKpiAndBars(m);
        renderTravauxSettlement(m);
        renderTravauxDashboardWidget(m);
      }
    }
    if (e.target.classList.contains('profile-name-input') || e.target.classList.contains('profile-input-name')) {
      const p = appState.profiles.find(x => x.id === e.target.dataset.id) || (appState.profiles && appState.profiles[Number(e.target.dataset.index)]);
      if (p) {
        p.name = e.target.value.trim() || p.name;
        saveStateImmediate();
        renderAll();
      }
    }
    if (e.target.classList.contains('profile-income-input') || e.target.classList.contains('profile-input-income')) {
      const p = appState.profiles.find(x => x.id === e.target.dataset.id) || (appState.profiles && appState.profiles[Number(e.target.dataset.index)]);
      if (p) {
        p.income = parseFloat(e.target.value) || 0;
        saveStateImmediate();
        renderAll();
      }
    }
    if (e.target.classList.contains('profile-initials-input')) {
      const p = appState.profiles.find(x => x.id === e.target.dataset.id);
      if (p) {
        p.initials = e.target.value.trim().toUpperCase().slice(0, 3) || p.initials;
        saveStateDebounced();
        renderAll();
      }
    }
    if (e.target.classList.contains('profile-color-input')) {
      const p = appState.profiles.find(x => x.id === e.target.dataset.id);
      if (p) {
        p.color = e.target.value || p.color;
        saveStateDebounced();
        renderAll();
      }
    }
    if (e.target.classList.contains('input-personal-expense-label')) {
      const item = (appState.personalExpenses || []).find(it => it.id === e.target.dataset.id);
      if (item) {
        item.label = e.target.value;
        saveStateDebounced();
        renderAll();
      }
    }
    if (e.target.classList.contains('input-recent-expense-desc')) {
      const item = (appState.expenses || []).find(ex => ex.id === e.target.dataset.id);
      if (item) {
        item.desc = e.target.value;
        saveStateDebounced();
      }
    }
    if (e.target.classList.contains('input-personal-expense-amount')) {
      const item = (appState.personalExpenses || []).find(it => it.id === e.target.dataset.id);
      if (item) {
        item.amount = Math.max(0, parseFloat(e.target.value) || 0);
        renderAll();
        saveStateDebounced();
      }
    }
    if (e.target.classList.contains('input-lcl-amount')) {
      const item = (appState.lclItems || []).find(it => it.id === e.target.dataset.id);
      if (item) {
        item.amount = parseFloat(e.target.value) || 0;
        renderAll();
        saveStateDebounced();
      }
    }
  });

  document.addEventListener('change', (e) => {
    if (
      e.target.classList.contains('transfer-input') ||
      e.target.classList.contains('input-env-budget') ||
      e.target.classList.contains('input-lot-budget') ||
      e.target.classList.contains('input-lcl-amount') ||
      e.target.classList.contains('input-personal-expense-amount') ||
      e.target.classList.contains('input-personal-expense-label') ||
      e.target.classList.contains('select-personal-expense-category') ||
      e.target.classList.contains('input-recent-expense-desc')
    ) {
      if (e.target.classList.contains('input-lcl-amount')) {
        const item = (appState.lclItems || []).find(it => it.id === e.target.dataset.id);
        if (item) item.amount = parseFloat(e.target.value) || 0;
      }
      if (e.target.classList.contains('input-personal-expense-amount')) {
        const item = (appState.personalExpenses || []).find(it => it.id === e.target.dataset.id);
        if (item) item.amount = Math.max(0, parseFloat(e.target.value) || 0);
      }
      if (e.target.classList.contains('input-personal-expense-label')) {
        const item = (appState.personalExpenses || []).find(it => it.id === e.target.dataset.id);
        if (item) {
          item.label = e.target.value.trim() || 'Dépense';
          e.target.value = item.label;
        }
      }
      if (e.target.classList.contains('select-personal-expense-category')) {
        const item = (appState.personalExpenses || []).find(it => it.id === e.target.dataset.id);
        if (item) item.category = e.target.value || 'Autres';
      }
      if (e.target.classList.contains('input-recent-expense-desc')) {
        const item = (appState.expenses || []).find(ex => ex.id === e.target.dataset.id);
        if (item) {
          item.desc = e.target.value.trim() || 'Dépense';
          e.target.value = item.desc;
        }
      }
      saveStateImmediate();
      if (
        e.target.classList.contains('input-env-budget') ||
        e.target.classList.contains('input-lcl-amount') ||
        e.target.classList.contains('input-personal-expense-amount') ||
        e.target.classList.contains('input-personal-expense-label') ||
        e.target.classList.contains('select-personal-expense-category')
      ) renderAll();
    }
  });

  document.querySelectorAll('input[name="split-rule"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      appState.splitRule = e.target.value;
      saveStateImmediate();
      renderAll();
    });
  });

  const setupInteractiveSplitBar = (containerId, sliderId, applyFn) => {
    const container = document.getElementById(containerId);
    const slider = document.getElementById(sliderId);

    if (slider) {
      const syncSlider = (e) => applyFn(e.target.value, 'custom');
      slider.addEventListener('input', syncSlider);
      slider.addEventListener('change', syncSlider);
    }

    if (container) {
      let isDragging = false;

      const calcPct = (clientX) => {
        const rect = container.getBoundingClientRect();
        if (!rect.width) return 50;
        const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
        return Math.max(0, Math.min(100, Math.round((x / rect.width) * 100)));
      };

      container.addEventListener('pointerdown', (e) => {
        isDragging = true;
        try { container.setPointerCapture(e.pointerId); } catch (_) { }
        applyFn(calcPct(e.clientX), 'custom');
      });

      container.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        applyFn(calcPct(e.clientX), 'custom');
      });

      const endDrag = (e) => {
        if (isDragging) {
          isDragging = false;
          try { container.releasePointerCapture(e.pointerId); } catch (_) { }
        }
      };

      container.addEventListener('pointerup', endDrag);
      container.addEventListener('pointercancel', endDrag);
    }
  };

  /** Shared binder for LCL and Revolut percentage split inputs & preset buttons. */
  const bindAccountSplitControls = ({ barId, sliderId, p1Id, p2Id, presetSelector, applyFn }) => {
    setupInteractiveSplitBar(barId, sliderId, applyFn);
    const bindInput = (id, toP1) => {
      const el = document.getElementById(id);
      if (!el) return;
      const onChange = (e) => {
        const val = e.target.value.trim();
        if (val !== '') applyFn(toP1(Number(val) || 0), 'custom');
      };
      el.addEventListener('input', onChange);
      el.addEventListener('change', onChange);
    };
    bindInput(p1Id, v => v);
    bindInput(p2Id, v => 100 - v);

    document.querySelectorAll(presetSelector).forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset;
        if (preset === '50') {
          applyFn(50, '50');
        } else if (preset === 'income') {
          const p1Income = Number(appState.profiles?.[0]?.income) || 2500;
          const p2Income = Number(appState.profiles?.[1]?.income) || 2500;
          const total = p1Income + p2Income;
          applyFn(total > 0 ? Math.round((p1Income / total) * 100) : 50, 'income');
        } else if (preset === '60' || preset === '70') {
          applyFn(Number(preset), 'custom');
        }
      });
    });
  };

  /** Updates either LCL or Revolut split state and triggers save + re-render. */
  const updateAccountSplit = (stateKey, p1Pct, mode = 'custom') => {
    const p1 = Math.max(0, Math.min(100, Math.round(Number(p1Pct) || 0)));
    appState[stateKey] = { mode, p1Percent: p1, p2Percent: 100 - p1 };
    renderAll();
    saveStateDebounced();
  };

  bindAccountSplitControls({
    barId: 'lcl-split-bar-container',
    sliderId: 'slider-lcl-split',
    p1Id: 'input-lcl-split-p1',
    p2Id: 'input-lcl-split-p2',
    presetSelector: '.lcl-preset-btn',
    applyFn: (pct, mode) => updateAccountSplit('lclSplit', pct, mode)
  });

  // Taxe Foncière Inputs
  const tfAnnual = document.getElementById('input-tf-annual');
  const tfMonthly = document.getElementById('input-tf-monthly');
  if (tfAnnual) {
    tfAnnual.addEventListener('input', (e) => {
      const annualVal = parseFloat(e.target.value) || 0;
      const monthlyVal = Math.round((annualVal / 12) * 100) / 100;
      if (tfMonthly && document.activeElement !== tfMonthly) tfMonthly.value = Math.round(monthlyVal);
      const taxeItem = (appState.lclItems || []).find(it => it.category === 'taxe');
      if (taxeItem) {
        taxeItem.amount = monthlyVal;
        renderAll();
        saveStateDebounced();
      }
    });
  }
  if (tfMonthly) {
    tfMonthly.addEventListener('input', (e) => {
      const monthlyVal = parseFloat(e.target.value) || 0;
      const annualVal = Math.round(monthlyVal * 12);
      if (tfAnnual && document.activeElement !== tfAnnual) tfAnnual.value = annualVal;
      const taxeItem = (appState.lclItems || []).find(it => it.category === 'taxe');
      if (taxeItem) {
        taxeItem.amount = monthlyVal;
        renderAll();
        saveStateDebounced();
      }
    });
  }

  bindAccountSplitControls({
    barId: 'rev-split-bar-container',
    sliderId: 'slider-rev-split',
    p1Id: 'input-rev-split-p1',
    p2Id: 'input-rev-split-p2',
    presetSelector: '.rev-preset-btn',
    applyFn: (pct, mode) => updateAccountSplit('revolutSplit', pct, mode)
  });

  // Simulator Sliders & Inputs
  const bindRealtime = (id, prop, isFloat = false) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', (e) => {
      const val = isFloat ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
      if (!isNaN(val)) {
        appState.simulator[prop] = val;
        updateSimulatorRealtime(id);
      }
    });
  };

  bindRealtime('slider-loan-amount', 'totalGift', true);
  bindRealtime('num-loan-amount', 'totalGift', true);
  bindRealtime('dash-slider-amount', 'totalGift', true);
  bindRealtime('slider-user-share', 'userShare', true);
  bindRealtime('num-user-share', 'userShare', true);
  bindRealtime('slider-loan-duration', 'durationYears', false);
  bindRealtime('slider-loan-interest', 'interestRate', true);
  bindRealtime('num-loan-interest', 'interestRate', true);

  const startMonthInput = document.getElementById('input-loan-start-month');
  if (startMonthInput) {
    startMonthInput.addEventListener('change', (e) => {
      appState.simulator.startMonth = e.target.value;
      delete appState.simulator.monthsPaid;
      updateSimulatorRealtime('input-loan-start-month');
    });
  }

  // Interactive Month Calendar Selector handlers
  document.querySelectorAll('.cal-month-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const year = document.getElementById('cal-selected-year')?.textContent.trim() || '2026';
      const m = btn.dataset.m;
      const startMonth = `${year}-${m}`;
      appState.simulator.startMonth = startMonth;
      delete appState.simulator.monthsPaid;
      if (startMonthInput) startMonthInput.value = startMonth;
      updateSimulatorRealtime('input-loan-start-month');
    });
  });

  const shiftCalendarYear = (delta) => {
    const calYear = document.getElementById('cal-selected-year');
    if (!calYear) return;
    const newYear = parseInt(calYear.textContent, 10) + delta;
    calYear.textContent = newYear;
    const [_, sMonth] = (appState.simulator.startMonth || '2026-03').split('-');
    const startMonth = `${newYear}-${sMonth || '03'}`;
    appState.simulator.startMonth = startMonth;
    delete appState.simulator.monthsPaid;
    if (startMonthInput) startMonthInput.value = startMonth;
    updateSimulatorRealtime('input-loan-start-month');
  };
  document.getElementById('btn-cal-year-prev')?.addEventListener('click', () => shiftCalendarYear(-1));
  document.getElementById('btn-cal-year-next')?.addEventListener('click', () => shiftCalendarYear(1));

  // Preset buttons (Amount, Share, Duration, Start Month)
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.start) {
        const now = new Date();
        const curY = now.getFullYear();
        const curM = String(now.getMonth() + 1).padStart(2, '0');
        if (btn.dataset.start === 'current') {
          appState.simulator.startMonth = `${curY}-${curM}`;
        } else if (btn.dataset.start === '6m') {
          const d = new Date(now.getFullYear(), now.getMonth() - 5, 1);
          appState.simulator.startMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        } else if (btn.dataset.start === '8m') {
          appState.simulator.startMonth = '2026-03';
        } else if (btn.dataset.start === '1y') {
          const d = new Date(now.getFullYear() - 1, now.getMonth() + 1, 1);
          appState.simulator.startMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        } else if (btn.dataset.start === 'jan24') {
          appState.simulator.startMonth = '2024-01';
        }
        delete appState.simulator.monthsPaid;
        if (startMonthInput) startMonthInput.value = appState.simulator.startMonth;
        updateSimulatorRealtime('input-loan-start-month');
        return;
      }

      const target = btn.dataset.target || (btn.dataset.amount ? 'amount' : null);
      const val = Number(btn.dataset.val || btn.dataset.amount);

      if (target === 'amount') appState.simulator.totalGift = val;
      if (target === 'share') appState.simulator.userShare = val;
      if (target === 'duration') appState.simulator.durationYears = val;

      updateSimulatorRealtime();
    });
  });

  // Repayment method radio selector
  document.querySelectorAll('input[name="repay-method"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      appState.simulator.method = e.target.value;
      updateSimulatorRealtime();
    });
  });

  // Partner Roles
  const borrowerSelect = document.getElementById('select-loan-borrower');
  if (borrowerSelect) {
    borrowerSelect.addEventListener('change', (e) => {
      appState.simulator.borrowerId = e.target.value;
      updateSimulatorRealtime();
    });
  }

  const lenderSelect = document.getElementById('select-loan-lender');
  if (lenderSelect) {
    lenderSelect.addEventListener('change', (e) => {
      appState.simulator.lenderId = e.target.value;
      updateSimulatorRealtime();
    });
  }

  // Export CSV & Print
  const btnExportCsv = document.getElementById('btn-export-travaux-csv');
  if (btnExportCsv) btnExportCsv.addEventListener('click', () => exportTravauxCsv(appState));

  const btnPrint = document.getElementById('btn-print-travaux');
  if (btnPrint) btnPrint.addEventListener('click', () => window.print());

  // Search & Filters
  const trvSearchInput = document.getElementById('travaux-search-input');
  if (trvSearchInput) {
    trvSearchInput.addEventListener('input', (e) => {
      activeTravauxSearch = e.target.value;
      renderTravauxTable(calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule), activeTravauxSearch, activeTravauxFilter);
    });
  }

  const filterPills = [
    document.getElementById('filter-trv-all'),
    document.getElementById('filter-trv-unreimbursed'),
    document.getElementById('filter-trv-reimbursed')
  ].filter(Boolean);

  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeTravauxFilter = pill.dataset.filter || 'all';
      renderTravauxTable(calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule), activeTravauxSearch, activeTravauxFilter);
    });
  });

  // Action dispatcher on click
  document.addEventListener('click', (e) => {
    for (const { selector, handler } of CLICK_DISPATCHERS) {
      const target = e.target.closest(selector);
      if (target) {
        handler(target);
        return;
      }
    }
  });

  const transferBankingCtx = {
    getState: () => appState,
    setState: (next) => { appState = next; },
    saveStateImmediate,
    renderAll
  };
  bindDataTransferHandlers(transferBankingCtx);
  bindBankingHandlers(transferBankingCtx);
  bindDeviceSecurityHandlers({ onDevicesUpdated: () => renderAuthorizedDevices(appState) });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}
