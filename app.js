/**
 * DuoBudget • Couple Finance Management & Real-time Loan Equalizer
 * Refactored Modular Architecture (Cyclomatic Complexity < 6)
 * Native ES Module running seamlessly in browser and Node test runner.
 */

import {
  formatCurrency,
  formatDateFR,
  escapeHtml
} from './js/utils.js';

import {
  calculateLoanMetrics,
  calculateBudgets,
  calculateTravauxMetrics,
  calculateLclRatios,
  calculateRevolutRatios,
  calculatePersonalSummary,
  resolveItemLot,
  computeElapsedMonths
} from './js/finance.js';

import {
  DEFAULT_STATE,
  getActiveStorageKey,
  loadState,
  validateAndMigrateState
} from './js/state.js';

import {
  getLotStatusConfig,
  getLotProgressBarConfig,
  generateTravauxCsvContent
} from './js/travaux-ui.js';

import {
  buildSpendingSankeyModel,
  computeSankeyLayout,
  renderSankeySvgHtml
} from './js/sankey.js';

// Safe DOM builder helpers (eliminates raw innerHTML interpolation risks)
function createDomEl(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'className') node.className = String(v);
    else if (k === 'textContent') node.textContent = String(v);
    else node.setAttribute(k, String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const ch of list) {
    if (ch == null || ch === false) continue;
    node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
  }
  return node;
}

function populateSelectOptions(selectEl, options, selectedValue = null) {
  if (!selectEl) return;
  const nodes = (options || []).map(opt => {
    const o = document.createElement('option');
    o.value = String(opt.value ?? '');
    o.textContent = String(opt.label ?? '');
    if (opt.selected) o.selected = true;
    return o;
  });
  selectEl.replaceChildren(...nodes);
  if (selectedValue !== null) selectEl.value = String(selectedValue);
}

function createLotRemainingNode(remaining, allocatedBudget) {
  if (remaining < 0) {
    return createDomEl('span', { className: 'font-mono text-rose', style: 'font-weight:700;' }, [`-${formatCurrency(Math.abs(remaining))}`]);
  }
  if (remaining === 0 && allocatedBudget > 0) {
    return createDomEl('span', { className: 'font-mono text-dim' }, ['0,00 € (100%)']);
  }
  return createDomEl('span', { className: 'font-mono text-emerald', style: 'font-weight:700;' }, [`+${formatCurrency(remaining)}`]);
}

function createDiffBadgeNode(diff) {
  const rounded = Math.round(diff * 100) / 100;
  if (Math.abs(rounded) < 0.01) {
    return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(16,185,129,0.15); color:#34d399;' }, ['0,00 € (Équilibré)']);
  }
  if (rounded > 0) {
    return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(56,189,248,0.15); color:#38bdf8;' }, [`+${formatCurrency(rounded)} (Excédent)`]);
  }
  return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(244,63,94,0.15); color:#fb7185;' }, [`-${formatCurrency(Math.abs(rounded))} (Déficit)`]);
}

function renderSvgMarkupSafe(container, svgMarkup) {
  if (!container) return;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
    if (doc && doc.documentElement && !doc.querySelector('parsererror')) {
      container.replaceChildren(document.importNode(doc.documentElement, true));
      return;
    }
  }
  container.textContent = '';
}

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

// ============================================================
// 2. SIMULATOR REAL-TIME SYNCHRONIZATION (REFACTORED)
// ============================================================

const SIMULATOR_INPUT_SYNC = [
  { id: 'num-loan-amount', prop: 'totalGift' },
  { id: 'slider-loan-amount', prop: 'totalGift' },
  { id: 'dash-slider-amount', prop: 'totalGift' },
  { id: 'num-user-share', prop: 'userShare' },
  { id: 'slider-user-share', prop: 'userShare' },
  { id: 'slider-loan-duration', prop: 'durationYears' },
  { id: 'num-loan-interest', prop: 'interestRate' },
  { id: 'slider-loan-interest', prop: 'interestRate' },
  { id: 'input-loan-start-month', prop: 'startMonth' },
  { id: 'num-months-paid', val: (loan) => loan.monthsPaid }
];

function syncSimulatorInputs(activeInputId, loan) {
  for (const item of SIMULATOR_INPUT_SYNC) {
    if (activeInputId === item.id) continue;
    const el = document.getElementById(item.id);
    if (el) {
      el.value = item.val ? item.val(loan) : appState.simulator[item.prop];
    }
  }

  const dispYears = document.getElementById('display-duration-years');
  const dispMonths = document.getElementById('display-duration-months');
  if (dispYears) dispYears.textContent = appState.simulator.durationYears;
  if (dispMonths) dispMonths.textContent = loan.totalMonths;

  const labelElapsed = document.getElementById('label-elapsed-months');
  if (labelElapsed) labelElapsed.textContent = `${loan.monthsPaid} mois`;

  const autoDisplay = document.getElementById('auto-months-paid-display');
  if (autoDisplay) autoDisplay.textContent = `${loan.monthsPaid} mois réglés`;

  const [sYear, sMonth] = (appState.simulator.startMonth || '2026-03').split('-');
  const calYear = document.getElementById('cal-selected-year');
  if (calYear && sYear) calYear.textContent = sYear;
  document.querySelectorAll('.cal-month-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.m === sMonth);
  });
}

function updateSimulatorMetricPills(loan, borrower, lender) {
  const fmtPayment = formatCurrency(loan.monthlyPayment);
  const simMonthly = document.getElementById('sim-monthly-payment');
  if (simMonthly) simMonthly.textContent = fmtPayment;

  const topRepayMonthly = document.getElementById('top-repayment-monthly');
  if (topRepayMonthly) topRepayMonthly.textContent = `+${fmtPayment}`;

  const topRepayTag = document.getElementById('top-repayment-tag');
  if (topRepayTag) topRepayTag.textContent = `${loan.durationYears} ans`;

  const topRepaySub = document.getElementById('top-repayment-subtext');
  if (topRepaySub) topRepaySub.textContent = `${borrower.name} remb. ${lender.name} (Mois ${loan.monthsPaid}/${loan.totalMonths})`;

  const dashQuickVal = document.getElementById('dash-quick-loan-val');
  if (dashQuickVal) dashQuickVal.textContent = `${formatCurrency(appState.simulator.totalGift)} • ${loan.durationYears} ans = ${fmtPayment}/m`;

  const simClarif = document.getElementById('sim-clarification-text');
  if (simClarif) {
    simClarif.replaceChildren(
      document.createTextNode('Montant exact de la mensualité due par '),
      createDomEl('strong', {}, [borrower.name]),
      document.createTextNode(' à '),
      createDomEl('strong', {}, [lender.name]),
      document.createTextNode(' pendant '),
      createDomEl('strong', {}, [`${loan.durationYears} ans`]),
      document.createTextNode(` (${loan.totalMonths} mois).`)
    );
  }

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('sim-total-borrowed', formatCurrency(loan.borrowedAmount));
  setEl('sim-borrowed-sub', `(${appState.simulator.userShare}% de ${formatCurrency(appState.simulator.totalGift)})`);
  setEl('sim-total-months', `${loan.totalMonths} mois`);
  setEl('sim-years-sub', `(${loan.durationYears} ans)`);
  setEl('sim-total-interests', formatCurrency(loan.totalInterest));
  setEl('sim-interest-sub', `(Taux à ${appState.simulator.interestRate.toFixed(2)}%)`);
  setEl('sim-grand-total', formatCurrency(loan.totalCost));
  setEl('sim-paid-sum-pill', formatCurrency(loan.capitalPaidSoFar));
  setEl('sim-remaining-sum-pill', formatCurrency(loan.remainingCapital));
  setEl('sim-end-date-pill', loan.endDateText);
}

function updateSimulatorMathExplainer(loan, borrower, lender) {
  const explainerBox = document.getElementById('offset-explainer-content');
  if (!explainerBox) return;

  const fmtPayment = formatCurrency(loan.monthlyPayment);
  if (loan.method === 'offset') {
    explainerBox.replaceChildren(
      document.createTextNode('Pour éviter tout virement bancaire privé tous les mois entre vous, vous équilibrez directement via le compte commun LCL :'),
      createDomEl('br'),
      document.createTextNode('• '),
      createDomEl('strong', {}, [borrower.name]),
      document.createTextNode(' : verse '),
      createDomEl('strong', {}, [`+${fmtPayment}`]),
      document.createTextNode(' en plus sur le compte commun.'),
      createDomEl('br'),
      document.createTextNode('• '),
      createDomEl('strong', {}, [lender.name]),
      document.createTextNode(' : déduit '),
      createDomEl('strong', {}, [`-${fmtPayment}`]),
      document.createTextNode(' de sa part sur le compte commun.'),
      createDomEl('br'),
      document.createTextNode('• '),
      createDomEl('strong', {}, ['Écart visible sur le compte joint :']),
      document.createTextNode(` ${borrower.name} verse `),
      createDomEl('strong', {}, [`${formatCurrency(loan.monthlyPayment * 2)} de plus que ${lender.name}`]),
      document.createTextNode(' au total chaque mois (le double de la mensualité).')
    );
  } else {
    explainerBox.replaceChildren(
      document.createTextNode('Vous partagez équitablement le montant exigé sur le compte commun LCL et Revolut.'),
      createDomEl('br'),
      document.createTextNode('En parallèle, '),
      createDomEl('strong', {}, [borrower.name]),
      document.createTextNode(' effectue un virement mensuel permanent de '),
      createDomEl('strong', {}, [`${fmtPayment} / mois`]),
      document.createTextNode(' depuis son compte bancaire personnel vers le compte bancaire personnel de '),
      createDomEl('strong', {}, [lender.name]),
      document.createTextNode('.')
    );
  }
}

function updateSimulatorAmortization(loan) {
  const trackMonths = document.getElementById('track-total-months');
  if (trackMonths) trackMonths.textContent = loan.totalMonths;

  const counterBadge = document.getElementById('sim-counter-badge');
  if (counterBadge) {
    counterBadge.replaceChildren(
      document.createTextNode(`Mois ${loan.monthsPaid} / `),
      createDomEl('span', { id: 'track-total-months' }, [String(loan.totalMonths)])
    );
  }

  const progressPct = loan.totalCost > 0 ? (loan.capitalPaidSoFar / loan.totalCost) * 100 : 0;
  const progressFill = document.getElementById('sim-progress-fill');
  if (progressFill) progressFill.style.width = `${Math.max(1, progressPct)}%`;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('sim-paid-so-far', formatCurrency(loan.capitalPaidSoFar));
  setEl('sim-remaining-capital', formatCurrency(loan.remainingCapital));
  setEl('sim-time-remaining-label', loan.remainingTimeText);

  renderAmortizationTable(loan);
}

function updateSimulatorRealtime(activeInputId = null) {
  const data = calculateBudgets(appState);
  const { loan } = data;
  const borrower = getBorrowerProfile();
  const lender = getLenderProfile();

  syncSimulatorInputs(activeInputId, loan);
  updateSimulatorMetricPills(loan, borrower, lender);
  updateSimulatorMathExplainer(loan, borrower, lender);
  updateDashboardCoupleCards(data);
  updateLclSplitDisplay(data);
  updateSimulatorAmortization(loan);
  updatePresetButtonStyles();

  saveStateDebounced();
}

function updatePresetButtonStyles() {
  const currentAmt = appState.simulator?.totalGift;
  const currentShare = appState.simulator?.userShare;
  const currentDur = appState.simulator?.durationYears;

  document.querySelectorAll('.preset-btn').forEach(btn => {
    const target = btn.dataset.target || (btn.dataset.amount ? 'amount' : null);
    const val = Number(btn.dataset.val || btn.dataset.amount);

    let isActive = false;
    if (target === 'amount' && val === currentAmt) isActive = true;
    if (target === 'share' && val === currentShare) isActive = true;
    if (target === 'duration' && val === currentDur) isActive = true;

    if (isActive) btn.classList.add('active');
    else if (target) btn.classList.remove('active');
  });
}

function updateDashboardCoupleCards(data) {
  const { split, loan } = data;
  const p1 = split.p1;
  const p2 = split.p2;
  const borrower = getBorrowerProfile();
  const lender = getLenderProfile();

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('name-p1-label', `Contribution de ${p1.name}`);
  setEl('contrib-p1-total', formatCurrency(split.p1Total));
  setEl('contrib-p1-lcl', formatCurrency(split.p1Lcl));
  setEl('contrib-p1-rev', formatCurrency(split.p1Rev));

  setEl('name-p2-label', `Contribution de ${p2.name}`);
  setEl('contrib-p2-total', formatCurrency(split.p2Total));
  setEl('contrib-p2-lcl', formatCurrency(split.p2Lcl));
  setEl('contrib-p2-rev', formatCurrency(split.p2Rev));

  const fmtLoan = formatCurrency(loan.monthlyPayment);
  if (split.isP1Borrower) {
    setEl('contrib-p1-breakdown', `dont +${fmtLoan} prêt (${loan.monthsPaid}/${loan.totalMonths} m.)`);
    setEl('contrib-p1-loan', `+${fmtLoan}`);
    setEl('contrib-p2-breakdown', loan.method === 'offset' ? `compensation prêt déduite (-${fmtLoan})` : `reçoit ${fmtLoan} en direct`);
    setEl('contrib-p2-loan', `-${fmtLoan}`);
  } else {
    setEl('contrib-p2-breakdown', `dont +${fmtLoan} prêt (${loan.monthsPaid}/${loan.totalMonths} m.)`);
    setEl('contrib-p2-loan', `+${fmtLoan}`);
    setEl('contrib-p1-breakdown', loan.method === 'offset' ? `compensation prêt déduite (-${fmtLoan})` : `reçoit ${fmtLoan} en direct`);
    setEl('contrib-p1-loan', `-${fmtLoan}`);
  }

  const sumBoth = split.p1Total + split.p2Total;
  const p1Pct = sumBoth > 0 ? (split.p1Total / sumBoth) * 100 : 50;
  const p2Pct = 100 - p1Pct;
  const barP1 = document.getElementById('bar-p1');
  const barP2 = document.getElementById('bar-p2');
  if (barP1) barP1.style.width = `${p1Pct.toFixed(1)}%`;
  if (barP2) barP2.style.width = `${p2Pct.toFixed(1)}%`;

  // Dynamic pill update for split mode label
  const lclR = data.lclRatios || calculateLclRatios(appState.profiles || [], appState.lclSplit || {}, appState.splitRule || '50');
  const revR = data.revolutRatios || calculateRevolutRatios(appState.profiles || [], appState.revolutSplit || {}, appState.splitRule || '50');
  const lclLabel = lclR.mode === 'income' ? 'Revenus' : `${lclR.p1Percent}/${lclR.p2Percent}`;
  const revLabel = revR.mode === 'income' ? 'Revenus' : `${revR.p1Percent}/${revR.p2Percent}`;
  const splitText = (lclLabel === revLabel)
    ? (lclR.mode === 'income' ? 'Proportionnelle aux Revenus + Prêt compensé' : `${lclLabel} + Prêt compensé`)
    : `LCL ${lclLabel} · Revolut ${revLabel} + Prêt compensé`;
  setEl('split-mode-label', splitText);

  const noticeEl = document.getElementById('equalizer-notice-text');
  if (!noticeEl) return;

  if (loan.method === 'offset') {
    noticeEl.replaceChildren(
      createDomEl('strong', {}, ['Équilibrage automatique sur les comptes :']),
      document.createTextNode(` ${p1.name} verse `),
      createDomEl('strong', {}, [formatCurrency(split.p1Total)]),
      document.createTextNode(` et ${p2.name} verse `),
      createDomEl('strong', {}, [formatCurrency(split.p2Total)]),
      document.createTextNode('.'),
      createDomEl('br'),
      document.createTextNode(`${borrower.name} verse `),
      createDomEl('strong', {}, [`${formatCurrency(split.diffAmount)} de plus que ${lender.name}`]),
      document.createTextNode(' sur le compte commun LCL pour compenser exactement la mensualité de '),
      createDomEl('strong', {}, [fmtLoan]),
      document.createTextNode('.'),
      createDomEl('br'),
      createDomEl('small', { style: 'color:#94a3b8;' }, [
        document.createTextNode('📅 Progression : '),
        createDomEl('strong', {}, [String(loan.monthsPaid)]),
        document.createTextNode(` mensualités déjà réglées (${formatCurrency(loan.capitalPaidSoFar)}), reste `),
        createDomEl('strong', {}, [formatCurrency(loan.remainingCapital)]),
        document.createTextNode('.')
      ])
    );
  } else {
    noticeEl.replaceChildren(
      createDomEl('strong', {}, ['Équilibrage par virement direct :']),
      document.createTextNode(` Vous alimentez tous les deux les comptes communs selon la clé (${appState.splitRule === '50' ? '50/50' : 'prorata'}), et ${borrower.name} verse séparément `),
      createDomEl('strong', {}, [fmtLoan]),
      document.createTextNode(` sur le compte personnel de ${lender.name}.`)
    );
  }
}

function updateLclSplitDisplay(data) {
  const { split, loan, lclTotal } = data;
  const p1 = split.p1;
  const p2 = split.p2;
  const lclRatios = data.lclRatios || calculateLclRatios(appState.profiles || [], appState.lclSplit || {}, appState.splitRule || '50');

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('lcl-p1-name', `Part mensuelle de ${p1.name}`);
  setEl('lcl-p1-amount', formatCurrency(split.p1Lcl));
  setEl('lcl-p2-name', `Part mensuelle de ${p2.name}`);
  setEl('lcl-p2-amount', formatCurrency(split.p2Lcl));

  const fmtLoan = formatCurrency(loan.monthlyPayment);
  if (loan.method === 'offset') {
    if (split.isP1Borrower) {
      setEl('lcl-p1-sub', `Base (${formatCurrency(lclTotal * lclRatios.p1Ratio)} - ${lclRatios.p1Percent}%) + Prêt (+${fmtLoan})`);
      setEl('lcl-p2-sub', `Base (${formatCurrency(lclTotal * lclRatios.p2Ratio)} - ${lclRatios.p2Percent}%) - Prêt (-${fmtLoan})`);
    } else {
      setEl('lcl-p1-sub', `Base (${formatCurrency(lclTotal * lclRatios.p1Ratio)} - ${lclRatios.p1Percent}%) - Prêt (-${fmtLoan})`);
      setEl('lcl-p2-sub', `Base (${formatCurrency(lclTotal * lclRatios.p2Ratio)} - ${lclRatios.p2Percent}%) + Prêt (+${fmtLoan})`);
    }
  } else {
    setEl('lcl-p1-sub', `Quote-part exacte (${lclRatios.p1Percent}%)`);
    setEl('lcl-p2-sub', `Quote-part exacte (${lclRatios.p2Percent}%)`);
  }
}

function renderAmortizationTable(loan) {
  const tbody = document.getElementById('sim-amort-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const years = appState.simulator?.durationYears || 15;
  const startY = appState.simulator?.startMonth ? parseInt(appState.simulator.startMonth.split('-')[0]) : 2026;

  for (let y = 1; y <= years; y++) {
    const calendarYear = startY + (y - 1);
    const monthsPaidInYear = Math.max(0, Math.min(12, loan.monthsPaid - ((y - 1) * 12)));
    const monthsCumulativeAtYearEnd = Math.min(loan.totalMonths, y * 12);
    const paidAtYearEnd = loan.monthlyPayment * monthsCumulativeAtYearEnd;
    const remainingAtYearEnd = Math.max(0, loan.totalCost - paidAtYearEnd);

    let statusClass = 'status-future';
    let statusLabel = 'À venir';
    if (loan.monthsPaid >= y * 12) {
      statusClass = 'status-paid';
      statusLabel = '✓ Déjà payé';
    } else if (loan.monthsPaid > (y - 1) * 12) {
      statusClass = 'status-current';
      statusLabel = `En cours (${monthsPaidInYear}/12 m)`;
    }

    if (y <= 4 || y === Math.round(years / 2) || y === years) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>Année ${escapeHtml(y)} <span style="font-size:0.75rem; color:var(--text-dim);">(${escapeHtml(calendarYear)})</span></strong></td>
        <td>${escapeHtml(formatCurrency(loan.monthlyPayment))}/m</td>
        <td>${escapeHtml(formatCurrency(paidAtYearEnd))}</td>
        <td class="font-mono text-amber">${escapeHtml(formatCurrency(remainingAtYearEnd))}</td>
        <td class="text-center"><span class="${escapeHtml(statusClass)}">${escapeHtml(statusLabel)}</span></td>
      `;
      tbody.appendChild(tr);
    }
  }
}

// ============================================================
// 3. RENOVATION (TRAVAUX) SECTION (REFACTORED)
// ============================================================

function updateLotsKpiStrip(m) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const totalAlloc = m.totalAllocatedLots != null ? m.totalAllocatedLots : m.initialBudget;
  const rem = m.lotsRemaining != null ? m.lotsRemaining : (totalAlloc - m.totalConsumed);
  const pct = m.lotsSpentPct != null ? m.lotsSpentPct : (m.lotsPercentageConsumed != null ? m.lotsPercentageConsumed : m.percentageConsumed);
  const remPct = m.lotsRemainingPct != null ? m.lotsRemainingPct : m.percentageRemaining;
  const unalloc = m.unallocatedBudget != null ? m.unallocatedBudget : ((m.remainingBudget != null ? m.remainingBudget : (m.initialBudget - m.totalConsumed)) - rem);

  setEl('lots-kpi-total-budget', formatCurrency(totalAlloc));
  setEl('lots-kpi-total-spent', formatCurrency(m.totalConsumed));
  setEl('lots-kpi-total-spent-pct', `(${pct.toFixed(1)}%)`);
  setEl('lots-kpi-total-remaining', formatCurrency(rem));
  setEl('lots-kpi-total-rem-pct', `(${remPct.toFixed(1)}%)`);
  setEl('lots-kpi-reserve', formatCurrency(unalloc));
  setEl('lots-kpi-axel', formatCurrency(m.totalAxel));
  setEl('lots-kpi-ariane', formatCurrency(m.totalAriane));
}

function createLotRowElement(lot) {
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

function updateLotsTableFooter(m) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  const totalAlloc = m.totalAllocatedLots != null ? m.totalAllocatedLots : m.initialBudget;
  const rem = m.lotsRemaining != null ? m.lotsRemaining : m.remainingBudget;
  const pct = m.lotsSpentPct != null ? m.lotsSpentPct : (m.lotsPercentageConsumed != null ? m.lotsPercentageConsumed : m.percentageConsumed);

  // 1. Cumul Estimé / Chiffré des lots chantiers
  setEl('tfoot-lots-budget', formatCurrency(totalAlloc));
  setEl('tfoot-lots-spent', formatCurrency(m.totalConsumed));
  setEl('tfoot-lots-axel', formatCurrency(m.totalAxel));
  setEl('tfoot-lots-ariane', formatCurrency(m.totalAriane));

  const footRem = document.getElementById('tfoot-lots-remaining');
  if (footRem) {
    const isNeg = rem < 0;
    footRem.textContent = `${isNeg ? '-' : '+'}${formatCurrency(Math.abs(rem))}`;
    footRem.className = `text-right font-mono ${isNeg ? 'text-rose' : 'text-emerald'}`;
  }

  const footFill = document.getElementById('tfoot-lots-progress-fill');
  if (footFill) footFill.style.width = `${Math.min(100, pct).toFixed(2)}%`;
  setEl('tfoot-lots-progress-pct', `${pct.toFixed(1)}%`);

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

  // 2. Réserve / Disponible non chiffré sur l'enveloppe
  // Calcul explicite : Solde restant de l'enveloppe - Prévu chantiers restant à payer
  const remBudget = m.remainingBudget != null ? m.remainingBudget : (m.initialBudget - m.totalConsumed);
  const plannedRem = m.lotsRemaining != null ? m.lotsRemaining : (totalAlloc - m.totalConsumed);
  const unalloc = m.unallocatedBudget != null ? m.unallocatedBudget : Number((remBudget - plannedRem).toFixed(2));
  const isUnallocNeg = unalloc < 0;

  setEl('tfoot-reserve-calc-label', `Solde enveloppe (${formatCurrency(remBudget)}) − Prévu chantiers (${formatCurrency(plannedRem)})`);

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
  setEl('tfoot-reserve-pct', `${marginPct.toFixed(1)}% de l'enveloppe`);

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

  // 3. Enveloppe Globale de Financement (Budget Réel Total)
  setEl('tfoot-global-budget', formatCurrency(m.initialBudget));
  setEl('tfoot-global-spent', formatCurrency(m.totalConsumed));
  setEl('tfoot-global-axel', formatCurrency(m.totalAxel));
  setEl('tfoot-global-ariane', formatCurrency(m.totalAriane));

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
  setEl('tfoot-global-progress-pct', `${globPct.toFixed(1)}%`);
}

function renderTravauxLotsTable(m) {
  const tbody = document.getElementById('travaux-lots-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  updateLotsKpiStrip(m);
  for (const lot of (m.lots || [])) {
    tbody.appendChild(createLotRowElement(lot));
  }
  updateLotsTableFooter(m);
}

function exportTravauxCsv() {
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

function filterTravauxItems(items, query, filterStatus) {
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

function createTravauxItemRow(item, lot, isSubtask = false) {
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

function updateTravauxFilterCounters(m) {
  const unreimbursedCount = m.items.filter(x => !x.reimbursed).length;
  const reimbursedCount = m.items.filter(x => x.reimbursed).length;

  const countAll = document.getElementById('count-trv-all');
  const countUnreimbursed = document.getElementById('count-trv-unreimbursed');
  const countReimbursed = document.getElementById('count-trv-reimbursed');

  if (countAll) countAll.textContent = m.items.length;
  if (countUnreimbursed) countUnreimbursed.textContent = unreimbursedCount;
  if (countReimbursed) countReimbursed.textContent = reimbursedCount;

  return { unreimbursedCount, reimbursedCount };
}

function updateTravauxFooter(m, unreimbursedCount) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('tfoot-axel-total', formatCurrency(m.totalAxel));
  setEl('tfoot-ariane-total', formatCurrency(m.totalAriane));
  setEl('tfoot-consumed-total', formatCurrency(m.totalConsumed));
  setEl('tfoot-remaining-total', formatCurrency(m.remainingBudget));
  setEl('tfoot-initial-display', formatCurrency(m.initialBudget));
  setEl('tfoot-consumed-display', formatCurrency(m.totalConsumed));

  const footStatus = document.getElementById('tfoot-status-summary');
  if (footStatus) {
    footStatus.textContent = `${unreimbursedCount} non remboursé${unreimbursedCount > 1 ? 's' : ''}`;
  }
}

function renderTravauxTable(m) {
  const tbody = document.getElementById('travaux-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const { unreimbursedCount } = updateTravauxFilterCounters(m);
  const filtered = filterTravauxItems(m.items, activeTravauxSearch, activeTravauxFilter);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-dim" style="padding: 28px;">Aucune dépense travaux ne correspond aux critères de recherche.</td></tr>`;
  } else {
    // Hierarchical sort: parent items followed by their sub-tasks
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
        for (const ch of childrenByParent[p.id]) {
          ordered.push({ item: ch, isSubtask: true });
        }
        delete childrenByParent[p.id];
      }
    }
    // Any remaining orphans
    for (const parentId in childrenByParent) {
      for (const orphan of childrenByParent[parentId]) {
        ordered.push({ item: orphan, isSubtask: true });
      }
    }

    for (const entry of ordered) {
      const lot = resolveItemLot(entry.item, m.lots);
      tbody.appendChild(createTravauxItemRow(entry.item, lot, entry.isSubtask));
    }
  }

  updateTravauxFooter(m, unreimbursedCount);
}

function renderTravauxDashboardWidget(m) {
  const dashBudget = document.getElementById('dash-trv-budget');
  if (!dashBudget) return;

  dashBudget.textContent = formatCurrency(m.initialBudget);
  document.getElementById('dash-trv-consumed').textContent = formatCurrency(m.totalConsumed);
  document.getElementById('dash-trv-consumed-pct').textContent = `${m.percentageConsumed.toFixed(1)}% du budget`;
  document.getElementById('dash-trv-remaining').textContent = formatCurrency(m.remainingBudget);
  document.getElementById('dash-trv-remaining-pct').textContent = `${m.percentageRemaining.toFixed(1)}% restant`;

  document.getElementById('dash-trv-p1').textContent = `Axel : ${formatCurrency(m.totalAxel)}`;
  document.getElementById('dash-trv-p2').textContent = `Ariane : ${formatCurrency(m.totalAriane)}`;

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

  const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setEl('dash-trv-legend-axel', formatCurrency(m.totalAxel));
  setEl('dash-trv-legend-ariane', formatCurrency(m.totalAriane));
  setEl('dash-trv-legend-planned', formatCurrency(m.pendingPlannedBudget));
  setEl('dash-trv-legend-rem', formatCurrency(m.marginBudget || 0));

  const topTrvTag = document.getElementById('top-travaux-tag');
  if (topTrvTag) topTrvTag.textContent = `Reste ${formatCurrency(m.remainingBudget)}`;
  const topTrvCons = document.getElementById('top-travaux-consumed');
  if (topTrvCons) topTrvCons.textContent = formatCurrency(m.totalConsumed);
  const topTrvSub = document.getElementById('top-travaux-subtext');
  if (topTrvSub) topTrvSub.textContent = `consommé sur ${formatCurrency(m.initialBudget)}`;
}

function renderTravauxKpiAndBars(m) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('trv-kpi-total-budget', formatCurrency(m.initialBudget));
  setEl('trv-kpi-consumed', formatCurrency(m.totalConsumed));
  setEl('trv-kpi-consumed-badge', `${m.percentageConsumed.toFixed(1)}% engagé`);
  setEl('trv-kpi-items-count', `Sur ${m.items.length} factures / acomptes`);
  setEl('trv-kpi-remaining', formatCurrency(m.remainingBudget));
  setEl('trv-kpi-remaining-badge', `${m.percentageRemaining.toFixed(1)}% dispo`);
  const planned = m.lotsRemaining != null ? m.lotsRemaining : (m.pendingPlannedBudget != null ? m.pendingPlannedBudget : 0);
  const reserve = m.unallocatedBudget != null ? m.unallocatedBudget : (m.marginBudget || 0);
  setEl('trv-kpi-remaining-subtext', `Dont ${formatCurrency(planned)} prévus chantiers • ${formatCurrency(reserve)} réserve libre`);

  const deltaValEl = document.getElementById('trv-kpi-delta');
  const deltaSubEl = document.getElementById('trv-kpi-delta-sub');
  if (deltaValEl && deltaSubEl) {
    const isArianeLeading = m.advanceDelta >= 0;
    deltaValEl.textContent = `+${formatCurrency(Math.abs(m.advanceDelta))}`;
    deltaValEl.className = `kpi-value font-mono ${isArianeLeading ? 'text-violet' : 'text-cyan'}`;
    deltaSubEl.textContent = isArianeLeading ? "Ariane a avancé plus qu'Axel" : "Axel a avancé plus qu'Ariane";
  }

  if (m.marginBudget > 0) {
    setEl('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers • ${formatCurrency(m.marginBudget)} réserve libre`);
  } else if (m.isOverAllocated) {
    setEl('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers (sur-allocation +${formatCurrency(m.overAllocatedAmount)})`);
  } else {
    setEl('trv-visual-status', `${formatCurrency(m.totalConsumed)} payés • ${formatCurrency(m.pendingPlannedBudget)} prévus chantiers à consommer`);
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

  setEl('trv-legend-axel-val', formatCurrency(m.totalAxel));
  setEl('trv-legend-axel-pct', `${m.axelShareOfConsumed.toFixed(1)}% du payé • ${m.axelBudgetPct.toFixed(1)}% du budget`);
  setEl('trv-legend-ariane-val', formatCurrency(m.totalAriane));
  setEl('trv-legend-ariane-pct', `${m.arianeShareOfConsumed.toFixed(1)}% du payé • ${m.arianeBudgetPct.toFixed(1)}% du budget`);
  setEl('trv-legend-planned-val', formatCurrency(m.pendingPlannedBudget));
  setEl('trv-legend-planned-pct', `${m.pendingPlannedPct.toFixed(1)}% de l'enveloppe chantiers`);
  setEl('trv-legend-rem-val', formatCurrency(m.marginBudget || 0));
  setEl('trv-legend-rem-pct', `${(m.marginPct || 0).toFixed(1)}% non engagé`);
}

function renderTravauxSettlement(m) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('trv-reimburse-axel', formatCurrency(m.totalAxel));
  setEl('trv-reimburse-axel-status', m.unreimbursedAxel > 0 ? `À percevoir : ${formatCurrency(m.unreimbursedAxel)}` : '✓ Entièrement remboursé');
  setEl('trv-reimburse-ariane', formatCurrency(m.totalAriane));
  setEl('trv-reimburse-ariane-status', m.unreimbursedAriane > 0 ? `À percevoir : ${formatCurrency(m.unreimbursedAriane)}` : '✓ Entièrement remboursé');
  setEl('trv-reimburse-total', formatCurrency(m.totalConsumed));
  setEl('trv-reimburse-after-rem', formatCurrency(m.remainingBudget));

  setEl('trv-eq-target-50', formatCurrency(m.target50Share));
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

function renderTravauxTab(m) {
  const trvPane = document.getElementById('pane-travaux');
  if (!trvPane) return;

  renderTravauxKpiAndBars(m);
  renderTravauxSettlement(m);
  renderTravauxLotsTable(m);
  renderTravauxTable(m);
}

// ============================================================
// 4. LCL & REVOLUT VIEW RENDERERS
// ============================================================

function getItemIcon(label) {
  const l = (label || '').toLowerCase();
  if (l.includes('prêt') || l.includes('immo')) return '🏠';
  if (l.includes('assurance')) return '🛡️';
  if (l.includes('taxe')) return '📋';
  if (l.includes('travaux') || l.includes('entretien')) return '🔨';
  return '🏦';
}

function createLclItemRow(item) {
  const annualVal = (Number(item.amount) || 0) * 12;
  const row = document.createElement('div');
  row.className = 'lcl-item-row';
  row.dataset.id = item.id;
  row.innerHTML = `
    <div class="lcl-item-left">
      <div class="lcl-item-icon">
        ${escapeHtml(getItemIcon(item.label))}
      </div>
      <div class="lcl-item-info">
        <h4>${escapeHtml(item.label)}</h4>
        <p>${escapeHtml(item.notes || '')}</p>
      </div>
    </div>
    <div class="lcl-item-right" style="display:flex; align-items:center; gap:12px;">
      <div style="text-align:right;">
        <div style="display:inline-flex; align-items:center; gap:4px; justify-content:flex-end;">
          <input type="number" step="5" min="0" class="input-lcl-amount font-mono" data-id="${escapeHtml(item.id)}" value="${escapeHtml(item.amount)}">
          <span class="text-dim">€</span>
        </div>
        <div class="lcl-item-annual" style="font-size:0.75rem; color:var(--text-dim); margin-top:2px;">${escapeHtml(formatCurrency(annualVal))} / an</div>
      </div>
      <div style="display:flex; align-items:center; gap:4px;">
        <button class="btn-icon btn-edit-lcl" data-id="${escapeHtml(item.id)}" title="Modifier">✏️</button>
        <button class="lcl-actions-btn delete-btn btn-delete-lcl" data-id="${escapeHtml(item.id)}" title="Supprimer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    </div>
  `;
  return row;
}

function renderLclStackedBar(total) {
  const stack = document.getElementById('lcl-progress-stack');
  const legend = document.getElementById('lcl-stack-legend');
  if (!stack || !legend) return;
  stack.innerHTML = '';
  legend.innerHTML = '';

  if (total <= 0) return;
  const colors = ['#0ea5e9', '#6366f1', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899'];

  (appState.lclItems || []).forEach((item, idx) => {
    const color = colors[idx % colors.length];
    const pct = (item.amount / total) * 100;

    const seg = document.createElement('div');
    seg.className = 'stack-segment';
    seg.style.width = `${pct}%`;
    seg.style.backgroundColor = color;
    seg.title = `${item.label}: ${formatCurrency(item.amount)} (${pct.toFixed(1)}%)`;
    stack.appendChild(seg);

    const leg = createDomEl('div', { className: 'legend-item' }, [
      createDomEl('div', { className: 'legend-label-wrap' }, [
        createDomEl('span', { className: 'legend-color-dot', style: `background: ${color};` }),
        createDomEl('span', { style: 'font-size:0.75rem;' }, [`${item.label} (${pct.toFixed(0)}%)`])
      ])
    ]);
    legend.appendChild(leg);
  });
}

function renderLclTab(data) {
  const { lclTotal, lclAnnual, creditSubtotal, taxeSubtotal, maintSubtotal } = data;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('lcl-banner-total', formatCurrency(lclTotal));
  setEl('lcl-banner-annual', `${formatCurrency(lclAnnual)} / an`);
  setEl('subtotal-credit-pack', formatCurrency(creditSubtotal));
  setEl('subtotal-taxe-pack', formatCurrency(taxeSubtotal));
  setEl('subtotal-maintenance-pack', formatCurrency(maintSubtotal));
  setEl('ps-credit-val', formatCurrency(creditSubtotal));
  setEl('ps-taxe-val', formatCurrency(taxeSubtotal));
  setEl('ps-maint-val', formatCurrency(maintSubtotal));
  setEl('ps-total-val', formatCurrency(lclTotal));
  setEl('lcl-pack-count-tag', `${appState.lclItems.length} postes fixes`);

  const tfAnnualInput = document.getElementById('input-tf-annual');
  const tfMonthlyInput = document.getElementById('input-tf-monthly');
  if (tfAnnualInput && document.activeElement !== tfAnnualInput) tfAnnualInput.value = Math.round(taxeSubtotal * 12);
  if (tfMonthlyInput && document.activeElement !== tfMonthlyInput) tfMonthlyInput.value = Math.round(taxeSubtotal);

  // LCL Split Controller UI
  const lclRatios = data.lclRatios || calculateLclRatios(appState.profiles || [], appState.lclSplit || {}, appState.splitRule || '50');
  const p1 = (appState.profiles && appState.profiles[0]) || { name: 'Axel' };
  const p2 = (appState.profiles && appState.profiles[1]) || { name: 'Ariane' };

  const inLclP1 = document.getElementById('input-lcl-split-p1');
  const inLclP2 = document.getElementById('input-lcl-split-p2');
  const sliderLcl = document.getElementById('slider-lcl-split');
  const indLcl = document.getElementById('lcl-split-indicator');
  const barLclP1 = document.getElementById('lcl-split-bar-p1');
  const barLclP2 = document.getElementById('lcl-split-bar-p2');

  if (inLclP1 && document.activeElement !== inLclP1) inLclP1.value = lclRatios.p1Percent;
  if (inLclP2 && document.activeElement !== inLclP2) inLclP2.value = lclRatios.p2Percent;
  if (sliderLcl && document.activeElement !== sliderLcl) sliderLcl.value = lclRatios.p1Percent;
  if (indLcl) indLcl.textContent = `${lclRatios.p1Percent}% / ${lclRatios.p2Percent}%`;
  if (barLclP1) barLclP1.style.width = `${lclRatios.p1Percent}%`;
  if (barLclP2) barLclP2.style.width = `${lclRatios.p2Percent}%`;

  setEl('lcl-p1-name-display', p1.name);
  setEl('lcl-p2-name-display', p2.name);
  setEl('lcl-p1-amount-preview', `${formatCurrency(data.split.p1Lcl)} / mois`);
  setEl('lcl-p2-amount-preview', `${formatCurrency(data.split.p2Lcl)} / mois`);

  // Presets styling
  document.querySelectorAll('.lcl-preset-btn').forEach(btn => {
    const preset = btn.dataset.preset;
    let isActive = false;
    if (preset === '50' && lclRatios.p1Percent === 50 && lclRatios.p2Percent === 50 && lclRatios.mode !== 'income') {
      isActive = true;
    } else if (preset === 'income' && lclRatios.mode === 'income') {
      isActive = true;
    } else if (preset === '60' && lclRatios.p1Percent === 60) {
      isActive = true;
    } else if (preset === '70' && lclRatios.p1Percent === 70) {
      isActive = true;
    }

    if (isActive) {
      btn.classList.add('btn-primary');
      btn.classList.remove('btn-secondary');
    } else {
      btn.classList.add('btn-secondary');
      btn.classList.remove('btn-primary');
    }
  });

  const updateOrBuildLclItems = (container, items) => {
    if (!container) return;
    const existingRows = Array.from(container.querySelectorAll('.lcl-item-row'));
    const canReuse = existingRows.length === items.length && items.every((it, idx) => existingRows[idx]?.dataset?.id === it.id);
    if (canReuse) {
      items.forEach((item, idx) => {
        const row = existingRows[idx];
        const input = row.querySelector('.input-lcl-amount');
        if (input && document.activeElement !== input) input.value = item.amount;
        const annualEl = row.querySelector('.lcl-item-annual');
        if (annualEl) annualEl.textContent = `${formatCurrency((Number(item.amount) || 0) * 12)} / an`;
      });
    } else {
      container.innerHTML = '';
      items.forEach(item => container.appendChild(createLclItemRow(item)));
    }
  };

  updateOrBuildLclItems(document.getElementById('lcl-credit-items'), appState.lclItems.filter(i => (i.category === 'credit' || !i.category)));
  updateOrBuildLclItems(document.getElementById('lcl-maintenance-items'), appState.lclItems.filter(i => i.category === 'maintenance'));

  updateLclSplitDisplay(data);
  renderLclStackedBar(lclTotal);
}

function renderRevolutTab(data) {
  const revolutBudgetTotal = (appState.revolutEnvelopes || []).reduce((sum, e) => sum + (Number(e.budget) || 0), 0);
  const revRatios = calculateRevolutRatios(appState.profiles || [], appState.revolutSplit || {}, appState.splitRule || '50');
  const p1 = (appState.profiles && appState.profiles[0]) || { name: 'Axel', color: '#0ea5e9', initials: 'AX' };
  const p2 = (appState.profiles && appState.profiles[1]) || { name: 'Ariane', color: '#8b5cf6', initials: 'AR' };

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('rev-banner-total', formatCurrency(revolutBudgetTotal));
  setEl('rev-banner-annual', `${formatCurrency(revolutBudgetTotal * 12)} / an`);
  setEl('revolut-envelopes-total-display', formatCurrency(revolutBudgetTotal));
  setEl('revolut-envelopes-p1-total', formatCurrency(revolutBudgetTotal * revRatios.p1Ratio));
  setEl('revolut-envelopes-p2-total', formatCurrency(revolutBudgetTotal * revRatios.p2Ratio));

  // Table headers
  const th1 = document.getElementById('th-revolut-p1');
  if (th1) th1.textContent = `Part ${p1.name} (${revRatios.p1Percent}%)`;
  const th2 = document.getElementById('th-revolut-p2');
  if (th2) th2.textContent = `Part ${p2.name} (${revRatios.p2Percent}%)`;

  // Split control boxes
  const inP1 = document.getElementById('input-rev-split-p1');
  const inP2 = document.getElementById('input-rev-split-p2');
  const slider = document.getElementById('slider-rev-split');
  const ind = document.getElementById('rev-split-indicator');
  const barP1 = document.getElementById('rev-split-bar-p1');
  const barP2 = document.getElementById('rev-split-bar-p2');

  if (inP1 && document.activeElement !== inP1) inP1.value = revRatios.p1Percent;
  if (inP2 && document.activeElement !== inP2) inP2.value = revRatios.p2Percent;
  if (slider && document.activeElement !== slider) slider.value = revRatios.p1Percent;
  if (ind) ind.textContent = `${revRatios.p1Percent}% / ${revRatios.p2Percent}%`;
  if (barP1) barP1.style.width = `${revRatios.p1Percent}%`;
  if (barP2) barP2.style.width = `${revRatios.p2Percent}%`;

  setEl('rev-p1-name-display', p1.name);
  setEl('rev-p2-name-display', p2.name);
  setEl('rev-p1-amount-preview', `${formatCurrency(revolutBudgetTotal * revRatios.p1Ratio)} / mois`);
  setEl('rev-p2-amount-preview', `${formatCurrency(revolutBudgetTotal * revRatios.p2Ratio)} / mois`);

  // Presets styling
  document.querySelectorAll('.rev-preset-btn').forEach(btn => {
    const preset = btn.dataset.preset;
    let isActive = false;
    if (preset === '50' && revRatios.p1Percent === 50 && revRatios.p2Percent === 50 && revRatios.mode !== 'income') {
      isActive = true;
    } else if (preset === 'income' && revRatios.mode === 'income') {
      isActive = true;
    } else if (preset === '60' && revRatios.p1Percent === 60) {
      isActive = true;
    } else if (preset === '70' && revRatios.p1Percent === 70) {
      isActive = true;
    }

    if (isActive) {
      btn.classList.add('btn-primary');
      btn.classList.remove('btn-secondary');
    } else {
      btn.classList.add('btn-secondary');
      btn.classList.remove('btn-primary');
    }
  });

  const tbody = document.getElementById('revolut-envelopes-tbody');
  if (tbody) {
    const envelopes = appState.revolutEnvelopes || [];
    const existingRows = Array.from(tbody.querySelectorAll('tr[data-id]'));
    const allFound = envelopes.length > 0 && envelopes.length === existingRows.length && envelopes.every(env => tbody.querySelector(`tr[data-id="${env.id}"]`));

    if (allFound) {
      envelopes.forEach(env => {
        const tr = tbody.querySelector(`tr[data-id="${env.id}"]`);
        if (!tr) return;
        const b = Number(env.budget) || 0;
        const input = tr.querySelector('.input-env-budget');
        if (input && document.activeElement !== input) input.value = b;
        const half1 = tr.querySelector('.env-half-p1');
        const half2 = tr.querySelector('.env-half-p2');
        if (half1) half1.textContent = formatCurrency(b * revRatios.p1Ratio);
        if (half2) half2.textContent = formatCurrency(b * revRatios.p2Ratio);
      });
    } else {
      tbody.innerHTML = '';
      envelopes.forEach(env => {
        const b = Number(env.budget) || 0;
        const part1 = b * revRatios.p1Ratio;
        const part2 = b * revRatios.p2Ratio;
        const tr = document.createElement('tr');
        tr.dataset.id = env.id;
        tr.innerHTML = `
          <td>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="envelope-icon" style="font-size:1.15rem;">${escapeHtml(env.icon || '📁')}</span>
              <strong style="color:var(--text-main);">${escapeHtml(env.name)}</strong>
            </div>
          </td>
          <td class="text-right">
            <div style="display:inline-flex; align-items:center; gap:4px; justify-content:flex-end;">
              <input type="number" step="5" min="0" class="input-env-budget font-mono" data-id="${escapeHtml(env.id)}" value="${escapeHtml(b)}">
              <span class="text-dim">€</span>
            </div>
          </td>
          <td class="text-right font-mono text-cyan env-half-p1">${escapeHtml(formatCurrency(part1))}</td>
          <td class="text-right font-mono text-violet env-half-p2">${escapeHtml(formatCurrency(part2))}</td>
          <td class="text-center">
            <button type="button" class="btn-icon btn-delete-envelope" data-id="${escapeHtml(env.id)}" title="Supprimer cette enveloppe">🗑️</button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }
  }
}

function renderRecentExpensesTable() {
  const tbody = document.getElementById('recent-expenses-tbody');
  if (!tbody) return;

  const recent = [...(appState.expenses || [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const existing = Array.from(tbody.querySelectorAll('tr[data-id]'));
  const canReuse = existing.length === recent.length && recent.every((e, i) => existing[i]?.dataset.id === e.id);
  if (canReuse) {
    recent.forEach(e => {
      const descInput = tbody.querySelector(`tr[data-id="${e.id}"] .input-recent-expense-desc`);
      if (descInput && document.activeElement !== descInput) descInput.value = e.desc || '';
    });
    return;
  }

  tbody.innerHTML = '';
  recent.forEach(e => {
    const isLcl = e.account === 'LCL';
    const tr = document.createElement('tr');
    tr.dataset.id = e.id;
    tr.innerHTML = `
      <td>${escapeHtml(formatDateFR(e.date))}</td>
      <td><input type="text" class="input-recent-expense-desc" data-id="${escapeHtml(e.id)}" value="${escapeHtml(e.desc || '')}" aria-label="Description de la dépense"></td>
      <td>
        <span class="bank-tag ${escapeHtml(isLcl ? 'lcl-tag' : 'rev-tag')}">${escapeHtml(e.account)}</span>
      </td>
      <td><span class="badge-tag" style="background: rgba(255,255,255,0.06);">${escapeHtml(e.category)}</span></td>
      <td>${escapeHtml(e.payer)}</td>
      <td class="text-right font-mono" style="font-weight: 700; color: ${escapeHtml(isLcl ? '#38bdf8' : '#ffffff')};">${escapeHtml(formatCurrency(e.amount))}</td>
      <td class="text-center">
        <button class="delete-btn btn-delete-expense" data-id="${escapeHtml(e.id)}" title="Supprimer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

const PERSONAL_CAT_ICONS = {
  'Télécoms & Abos': '📱',
  'Transport & Auto': '🚗',
  'Santé & Mutuelle': '🏥',
  'Sport & Loisirs': '🏋️',
  'Achats & Perso': '🛍️',
  'Épargne & Impôts': '🏦',
  'Autres': '📦'
};

function getActiveProfileObj() {
  const activeId = appState.activeProfileId || '';
  if (!activeId) return null;
  return (appState.profiles || []).find(p => p.id === activeId) || null;
}

function persistAccountCookieAndBackend(profileId) {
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

function renderHeaderAccountSwitcher() {
  const selectEl = document.getElementById('header-active-profile-select');
  const avatarEl = document.getElementById('header-account-avatar');
  const active = getActiveProfileObj();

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

function renderProfileSessionHeader(profiles, active) {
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

function renderPersonalExpensesTable(profile, items) {
  const tbody = document.getElementById('personal-expenses-tbody');
  if (!tbody) return;

  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center text-dim" style="padding:24px;">Aucune dépense personnelle ajoutée pour le moment. Utilisez le formulaire ci-dessus.</td></tr>';
    return;
  }

  const existing = Array.from(tbody.querySelectorAll('tr[data-id]'));
  const canReuse = existing.length === items.length && items.every(it => tbody.querySelector(`tr[data-id="${it.id}"]`));
  if (canReuse) {
    items.forEach(it => {
      const row = tbody.querySelector(`tr[data-id="${it.id}"]`);
      if (!row) return;
      const labelInput = row.querySelector('.input-personal-expense-label');
      if (labelInput && document.activeElement !== labelInput) labelInput.value = it.label || '';
      const catSelect = row.querySelector('.select-personal-expense-category');
      if (catSelect && document.activeElement !== catSelect) catSelect.value = it.category || 'Autres';
      const input = row.querySelector('.input-personal-expense-amount');
      if (input && document.activeElement !== input) input.value = Number(it.amount) || 0;
    });
    return;
  }

  tbody.replaceChildren(...items.map(it => {
    const amt = Number(it.amount) || 0;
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
    return createDomEl('tr', { 'data-id': it.id }, [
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
      createDomEl('td', {}, [catSelect]),
      createDomEl('td', { className: 'text-right' }, [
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
      ]),
      createDomEl('td', { className: 'text-center' }, [
        createDomEl('button', {
          type: 'button',
          className: 'btn-icon btn-delete-personal-expense',
          'data-id': it.id,
          title: 'Supprimer cette dépense personnelle'
        }, ['🗑️'])
      ])
    ]);
  }));
}

function renderSelectedProfileEditor(profile) {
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

function renderPersonalPage(profile, summary, isActiveAccount) {
  if (!profile || !summary) return;
  const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  const avatar = document.getElementById('personal-banner-avatar');
  if (avatar) {
    avatar.textContent = profile.initials || profile.name.slice(0, 2).toUpperCase();
    avatar.style.background = profile.color || '#0ea5e9';
  }
  setEl('personal-banner-title', `Espace de ${profile.name}`);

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
  const resteStr = formatCurrency(summary.resteAVivre);
  if (kpiResteEl) {
    kpiResteEl.textContent = resteStr;
    kpiResteEl.className = `stat-value ${summary.resteAVivre >= 0 ? 'text-emerald' : 'text-rose'}`;
  }
  const sharedLcl = Number(summary.sharedLcl) || 0;
  const sharedRev = Number(summary.sharedRevolut) || 0;
  const sharedDirectLoan = Number(summary.sharedDirectLoan) || 0;
  const lclWithLoan = sharedLcl + sharedDirectLoan;

  setEl('personal-kpi-income', formatCurrency(summary.income));
  setEl('personal-kpi-shared-lcl', formatCurrency(sharedLcl));
  setEl('personal-kpi-lcl-sub', sharedDirectLoan > 0
    ? `+ ${formatCurrency(sharedDirectLoan)} prêt direct`
    : 'Crédits & charges fixes');
  setEl('personal-kpi-shared-revolut', formatCurrency(sharedRev));
  setEl('personal-kpi-rev-sub', summary.income > 0
    ? `${((sharedRev / summary.income) * 100).toFixed(1)}% du revenu net`
    : 'Vie courante & enveloppes');
  setEl('personal-kpi-personal', formatCurrency(summary.personalTotal));
  setEl('personal-kpi-annual', `${formatCurrency(summary.personalAnnual)} / an`);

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
  setEl('personal-kpi-reste-pct', `${restePct.toFixed(0)}% disponible`);
  setEl('personal-leg-lcl', formatCurrency(lclWithLoan));
  setEl('personal-leg-rev', formatCurrency(sharedRev));
  setEl('personal-leg-shared', formatCurrency(summary.sharedTotal));
  setEl('personal-leg-perso', formatCurrency(summary.personalTotal));
  setEl('personal-leg-reste', formatCurrency(summary.resteAVivre));

  setEl('personal-expenses-title', `Autres Dépenses de ${profile.name}`);
  setEl('personal-settings-title', `Paramètres • ${profile.name}`);
  setEl('personal-table-total', formatCurrency(summary.personalTotal));
  setEl('personal-table-annual', `${formatCurrency(summary.personalAnnual)} / an`);

  renderPersonalExpensesTable(profile, summary.items || []);
  renderSelectedProfileEditor(profile);
}

/**
 * Renders the dedicated Personal Expenses (hors couple) tab using appState.personalExpenses.
 */
function renderExpensesTab(data) {
  const profiles = appState.profiles || [];
  const p1 = profiles[0] || { id: 'p1', name: 'Axel', initials: 'AX', color: '#0ea5e9' };
  const p2 = profiles[1] || { id: 'p2', name: 'Ariane', initials: 'AR', color: '#8b5cf6' };
  const budgets = data || calculateBudgets(appState);
  const personalSummary = calculatePersonalSummary(profiles, budgets, appState.personalExpenses || []);
  const s1 = personalSummary[p1.id] || { personalTotal: 0, personalAnnual: 0, resteAVivre: 0, items: [] };
  const s2 = personalSummary[p2.id] || { personalTotal: 0, personalAnnual: 0, resteAVivre: 0, items: [] };

  const totalAll = s1.personalTotal + s2.personalTotal;
  const totalAllAnnual = totalAll * 12;

  const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setEl('expenses-banner-total', formatCurrency(totalAll));
  setEl('expenses-banner-annual', `${formatCurrency(totalAllAnnual)} / an`);

  // Partner cards & filter labels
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
    setEl(`expenses-p${idx}-name`, prof.name);
    setEl(`expenses-leg-p${idx}-name`, prof.name);
    setEl(`expenses-p${idx}-total`, formatCurrency(sum.personalTotal));
    setEl(`expenses-p${idx}-annual`, `${formatCurrency(sum.personalAnnual)} / an`);
    const count = (sum.items || []).length;
    setEl(`expenses-p${idx}-count`, `${count} dépense${count > 1 ? 's' : ''} • Reste à vivre : ${formatCurrency(sum.resteAVivre)}`);

    const filterBtn = document.getElementById(`btn-expenses-filter-p${idx}`);
    if (filterBtn) {
      filterBtn.dataset.filter = prof.id;
      filterBtn.textContent = prof.name;
    }
  });

  // Update owner select options without losing user's current selection
  const ownerSelect = document.getElementById('input-expenses-page-profile');
  if (ownerSelect) {
    const prevVal = ownerSelect.value;
    populateSelectOptions(
      ownerSelect,
      profiles.map(p => ({ value: p.id, label: p.name })),
      profiles.some(p => p.id === prevVal) ? prevVal : null
    );
  }

  // Filter buttons active state
  document.querySelectorAll('.expenses-filter-btn').forEach(btn => {
    const isActive = btn.dataset.filter === selectedExpensesFilter;
    btn.classList.toggle('btn-primary', isActive);
    btn.classList.toggle('btn-secondary', !isActive);
  });

  // Comparative bar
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
  setEl('expenses-leg-p1-pct', `${p1Pct}% (${formatCurrency(s1.personalTotal)})`);
  setEl('expenses-leg-p2-pct', `${p2Pct}% (${formatCurrency(s2.personalTotal)})`);

  // Filtered items table
  const allItems = appState.personalExpenses || [];
  const filteredItems = selectedExpensesFilter === 'all'
    ? allItems
    : allItems.filter(it => it.ownerId === selectedExpensesFilter);

  const filteredTotal = filteredItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const activeFilterProf = profiles.find(p => p.id === selectedExpensesFilter);
  setEl('expenses-page-total-label', activeFilterProf ? `TOTAL DÉPENSES PERSO (${activeFilterProf.name.toUpperCase()})` : 'TOTAL DÉPENSES PERSONNELLES');
  setEl('expenses-page-total-display', formatCurrency(filteredTotal));
  setEl('expenses-page-annual-display', `${formatCurrency(filteredTotal * 12)} / an`);

  const tbody = document.getElementById('expenses-page-tbody');
  if (!tbody) return;

  if (!filteredItems.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-dim" style="padding:28px;">Aucune dépense personnelle enregistrée pour ce filtre. Utilisez le formulaire ci-dessus.</td></tr>';
    return;
  }

  const existing = Array.from(tbody.querySelectorAll('tr[data-id]'));
  const canReuse = existing.length === filteredItems.length && filteredItems.every(it => tbody.querySelector(`tr[data-id="${it.id}"]`));
  if (canReuse) {
    filteredItems.forEach(it => {
      const row = tbody.querySelector(`tr[data-id="${it.id}"]`);
      if (!row) return;
      const labelInput = row.querySelector('.input-personal-expense-label');
      if (labelInput && document.activeElement !== labelInput) labelInput.value = it.label || '';
      const catSelect = row.querySelector('.select-personal-expense-category');
      if (catSelect && document.activeElement !== catSelect) catSelect.value = it.category || 'Autres';
      const input = row.querySelector('.input-personal-expense-amount');
      if (input && document.activeElement !== input) input.value = Number(it.amount) || 0;
      const annualCell = row.querySelector('.expenses-page-row-annual');
      if (annualCell) annualCell.textContent = formatCurrency((Number(it.amount) || 0) * 12);
    });
    return;
  }

  tbody.replaceChildren(...filteredItems.map(it => {
    const amt = Number(it.amount) || 0;
    const owner = profiles.find(p => p.id === it.ownerId) || p1;
    const ownerColor = owner.color || '#0ea5e9';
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
    return createDomEl('tr', { 'data-id': it.id }, [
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
      createDomEl('td', {}, [catSelect]),
      createDomEl('td', {}, [
        createDomEl('span', {
          className: 'badge-tag',
          style: `background:${ownerColor}22; color:${ownerColor}; border:1px solid ${ownerColor}44;`
        }, [owner.name])
      ]),
      createDomEl('td', { className: 'text-right' }, [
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
      ]),
      createDomEl('td', { className: 'text-right font-mono text-dim expenses-page-row-annual' }, [formatCurrency(amt * 12)]),
      createDomEl('td', { className: 'text-center' }, [
        createDomEl('button', {
          type: 'button',
          className: 'btn-icon btn-delete-personal-expense',
          'data-id': it.id,
          title: 'Supprimer cette dépense personnelle'
        }, ['🗑️'])
      ])
    ]);
  }));
}

function renderAuthorizedDevices() {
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

function renderProfilesTab(data) {
  const profiles = appState.profiles || [];
  const budgets = data || calculateBudgets(appState);
  const personalSummary = calculatePersonalSummary(profiles, budgets, appState.personalExpenses || []);
  const active = getActiveProfileObj();
  const activeId = active ? active.id : '';

  renderHeaderAccountSwitcher();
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
  if (selectedProfileSubpage === 'household') {
    if (personalPanel) personalPanel.style.display = 'none';
    if (householdPanel) householdPanel.style.display = 'block';
  } else {
    const targetProfile = profiles.find(p => p.id === selectedProfileSubpage) || profiles[0];
    if (targetProfile) {
      selectedProfileSubpage = targetProfile.id;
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

  updateBankingStatusUI();
  renderAuthorizedDevices();
}

function updateBankingStatusUI() {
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

  const lastSyncEl = document.getElementById('banking-last-sync-display');
  if (lastSyncEl) {
    lastSyncEl.textContent = banking.last_global_sync || 'Jamais';
  }
}


function renderTransfersComparison(data) {
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const setDiffBadge = (id, diff) => {
    const el = document.getElementById(id);
    if (el) el.replaceChildren(createDiffBadgeNode(diff));
  };

  const p1Lcl = data.p1Contrib?.lcl ?? (data.split?.p1Lcl || 0);
  const p2Lcl = data.p2Contrib?.lcl ?? (data.split?.p2Lcl || 0);
  const p1Rev = data.p1Contrib?.rev ?? (data.split?.p1Rev || 0);
  const p2Rev = data.p2Contrib?.rev ?? (data.split?.p2Rev || 0);
  const p1Total = data.p1Contrib?.total ?? (data.split?.p1Total || 0);
  const p2Total = data.p2Contrib?.total ?? (data.split?.p2Total || 0);

  // Theoretical targets
  setEl('target-lcl-p1', formatCurrency(p1Lcl));
  setEl('target-lcl-p2', formatCurrency(p2Lcl));
  setEl('target-rev-p1', formatCurrency(p1Rev));
  setEl('target-rev-p2', formatCurrency(p2Rev));
  setEl('target-total-p1', formatCurrency(p1Total));
  setEl('target-total-p2', formatCurrency(p2Total));

  // Actual transfers
  if (!appState.actualTransfers) {
    appState.actualTransfers = {
      p1Lcl: 760.44,
      p2Lcl: 621.56,
      p1Rev: 450.00,
      p2Rev: 450.00
    };
  }

  const act = appState.actualTransfers;
  const inLcl1 = document.getElementById('actual-lcl-p1');
  const inLcl2 = document.getElementById('actual-lcl-p2');
  const inRev1 = document.getElementById('actual-rev-p1');
  const inRev2 = document.getElementById('actual-rev-p2');

  if (inLcl1 && document.activeElement !== inLcl1) inLcl1.value = act.p1Lcl ?? 760.44;
  if (inLcl2 && document.activeElement !== inLcl2) inLcl2.value = act.p2Lcl ?? 621.56;
  if (inRev1 && document.activeElement !== inRev1) inRev1.value = act.p1Rev ?? 450.00;
  if (inRev2 && document.activeElement !== inRev2) inRev2.value = act.p2Rev ?? 450.00;

  const actualLclTotal = (Number(act.p1Lcl) || 0) + (Number(act.p2Lcl) || 0);
  const actualRevTotal = (Number(act.p1Rev) || 0) + (Number(act.p2Rev) || 0);
  const actualP1Sum = (Number(act.p1Lcl) || 0) + (Number(act.p1Rev) || 0);
  const actualP2Sum = (Number(act.p2Lcl) || 0) + (Number(act.p2Rev) || 0);
  const actualGrandTotal = actualLclTotal + actualRevTotal;

  setEl('actual-total-lcl', formatCurrency(actualLclTotal));
  setEl('actual-total-rev', formatCurrency(actualRevTotal));
  setEl('actual-sum-p1', formatCurrency(actualP1Sum));
  setEl('actual-sum-p2', formatCurrency(actualP2Sum));
  setEl('actual-grand-total', formatCurrency(actualGrandTotal));

  const diffLcl = actualLclTotal - data.lclTotal;
  const diffRev = actualRevTotal - (data.revolutTotal || data.revolutBudgetTotal);
  const diffGrand = actualGrandTotal - (data.totalMonthly || data.globalMonthlyBudget);

  setDiffBadge('diff-lcl', diffLcl);
  setDiffBadge('diff-rev', diffRev);
  setDiffBadge('diff-grand-total', diffGrand);
  setEl('transfer-lcl-subtotal', `Package Logement (${formatCurrency(data.lclTotal)})`);
  setEl('transfer-rev-subtotal', `Vie Courante Foyer (${formatCurrency(data.revolutTotal || data.revolutBudgetTotal)})`);
}

function renderSummaryStrip(data) {
  const { globalMonthlyBudget, globalAnnualBudget, lclTotal, revolutBudgetTotal, revolutSpentThisMonth } = data;
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('top-total-budget', formatCurrency(globalMonthlyBudget));
  setEl('top-total-annual', `${formatCurrency(globalAnnualBudget)} / an`);
  setEl('top-lcl-budget', formatCurrency(lclTotal));
  setEl('top-revolut-budget', formatCurrency(revolutBudgetTotal));
  setEl('top-revolut-spent', `${formatCurrency(revolutSpentThisMonth || 0)} dépensés ce mois`);

  // Update Automatic Transfers Table cells
  setEl('auto-lcl-p1', formatCurrency(data.p1Contrib?.lcl || 0));
  setEl('auto-lcl-p2', formatCurrency(data.p2Contrib?.lcl || 0));
  setEl('auto-rev-p1', formatCurrency(data.p1Contrib?.rev || 0));
  setEl('auto-rev-p2', formatCurrency(data.p2Contrib?.rev || 0));
  setEl('auto-total-p1', formatCurrency(data.p1Contrib?.total || 0));
  setEl('auto-total-p2', formatCurrency(data.p2Contrib?.total || 0));

  renderTransfersComparison(data);

  const p1 = appState.profiles[0];
  const p2 = appState.profiles[1];
  const strip = document.getElementById('header-profiles-display');
  if (strip && p1 && p2) {
    strip.replaceChildren(
      createDomEl('span', { className: 'header-couple-names' }, [`${p1.name} & ${p2.name}`])
    );
  }
}

function renderLclVsRevolutDonut(lcl, rev) {
  const svg = document.getElementById('global-donut-svg') || document.getElementById('donut-svg');
  const legend = document.getElementById('global-donut-legend') || document.getElementById('donut-legend');
  const centerVal = document.getElementById('donut-center-total');

  const total = lcl + rev;
  if (centerVal) {
    centerVal.textContent = formatCurrency(total);
  }

  // Update annual projections
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('forecast-lcl-annual', formatCurrency(lcl * 12));
  setEl('forecast-revolut-annual', formatCurrency(rev * 12));
  setEl('forecast-total-annual', formatCurrency(total * 12));

  if (!svg || !legend) return;

  if (total <= 0) {
    svg.replaceChildren();
    legend.replaceChildren(createDomEl('span', { className: 'text-dim' }, ['Aucune donnée']));
    return;
  }

  const lclPct = (lcl / total) * 100;
  const revPct = (rev / total) * 100;
  const lclDash = `${lclPct.toFixed(2)} ${(100 - lclPct).toFixed(2)}`;
  const revDash = `${revPct.toFixed(2)} ${(100 - revPct).toFixed(2)}`;
  const revOffset = -lclPct;

  const svgNs = 'http://www.w3.org/2000/svg';
  const makeCircle = (attrs) => {
    const c = document.createElementNS(svgNs, 'circle');
    for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, String(v));
    return c;
  };
  svg.replaceChildren(
    makeCircle({ cx: 50, cy: 50, r: 38, pathLength: 100, fill: 'transparent', stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 8 }),
    makeCircle({ cx: 50, cy: 50, r: 38, pathLength: 100, fill: 'transparent', stroke: '#38bdf8', 'stroke-width': 8, 'stroke-dasharray': lclDash, 'stroke-dashoffset': 0, transform: 'rotate(-90 50 50)' }),
    makeCircle({ cx: 50, cy: 50, r: 38, pathLength: 100, fill: 'transparent', stroke: '#818cf8', 'stroke-width': 8, 'stroke-dasharray': revDash, 'stroke-dashoffset': revOffset.toFixed(2), transform: 'rotate(-90 50 50)' })
  );

  legend.replaceChildren(
    createDomEl('div', { className: 'legend-item' }, [
      createDomEl('div', { className: 'legend-label-wrap' }, [
        createDomEl('span', { className: 'legend-color-dot', style: 'background: #38bdf8;' }),
        createDomEl('span', {}, [`LCL Package Immo Statique (${lclPct.toFixed(0)}%)`])
      ]),
      createDomEl('span', { className: 'legend-val text-cyan' }, [formatCurrency(lcl)])
    ]),
    createDomEl('div', { className: 'legend-item' }, [
      createDomEl('div', { className: 'legend-label-wrap' }, [
        createDomEl('span', { className: 'legend-color-dot', style: 'background: #818cf8;' }),
        createDomEl('span', {}, [`Revolut Vie Commune (${revPct.toFixed(0)}%)`])
      ]),
      createDomEl('span', { className: 'legend-val text-violet' }, [formatCurrency(rev)])
    ])
  );
}

function renderSimulatorView(data) {
  const borrower = getBorrowerProfile();
  const lender = getLenderProfile();

  const bSelect = document.getElementById('select-loan-borrower');
  const lSelect = document.getElementById('select-loan-lender');

  if (bSelect) {
    populateSelectOptions(
      bSelect,
      (appState.profiles || []).map(p => ({
        value: p.id,
        label: p.name,
        selected: p.id === appState.simulator?.borrowerId
      }))
    );
  }

  if (lSelect) {
    populateSelectOptions(
      lSelect,
      (appState.profiles || []).map(p => ({
        value: p.id,
        label: p.name,
        selected: p.id === appState.simulator?.lenderId
      }))
    );
  }

  const heroDesc = document.getElementById('sim-hero-description');
  if (heroDesc) {
    const gift = appState.simulator?.totalGift || 0;
    const share = appState.simulator?.userShare || 0;
    const years = appState.simulator?.durationYears || 0;
    heroDesc.replaceChildren(
      document.createTextNode('Prêt familial de '),
      createDomEl('strong', {}, [formatCurrency(gift)]),
      document.createTextNode(' consenti par '),
      createDomEl('strong', {}, [lender.name]),
      document.createTextNode('. '),
      createDomEl('strong', {}, [borrower.name]),
      document.createTextNode(` rembourse sa part (${share}% = ${formatCurrency(gift * (share / 100))}) sur `),
      createDomEl('strong', {}, [`${years} ans`]),
      document.createTextNode(` (${years * 12} mois). Le nombre de mensualités déjà versées est calculé automatiquement depuis la date de départ jusqu'au mois actuel.`)
    );
  }

  const directRadio = document.getElementById('method-direct');
  const offsetRadio = document.getElementById('method-offset');
  if (directRadio) directRadio.checked = (appState.simulator?.method === 'direct');
  if (offsetRadio) offsetRadio.checked = (appState.simulator?.method === 'offset');

  const fmtPayment = formatCurrency(data.loan.monthlyPayment);
  const descOffset = document.getElementById('method-desc-offset');
  const descDirect = document.getElementById('method-desc-direct');

  if (descOffset) {
    descOffset.replaceChildren(
      document.createTextNode(`Zéro virement privé ! ${borrower.name} verse `),
      createDomEl('strong', {}, [`+${fmtPayment}`]),
      document.createTextNode(` de plus au compte joint LCL et ${lender.name} verse `),
      createDomEl('strong', {}, [`-${fmtPayment}`]),
      document.createTextNode(' de moins.')
    );
  }
  if (descDirect) {
    descDirect.replaceChildren(
      document.createTextNode('Vous alimentez selon la clé convenue le compte joint, et '),
      document.createTextNode(`${borrower.name} effectue un virement mensuel séparé de `),
      createDomEl('strong', {}, [fmtPayment]),
      document.createTextNode(` sur le compte perso de ${lender.name}.`)
    );
  }

  updateSimulatorRealtime();
}

function positionSankeyTooltip(tooltip, stage, clientX, clientY, text) {
  if (!tooltip || !stage || !text) return;
  tooltip.textContent = text;
  tooltip.style.display = 'block';
  const stageRect = stage.getBoundingClientRect();
  const relX = clientX - stageRect.left + 12;
  const relY = clientY - stageRect.top - 34;
  const maxX = Math.max(8, stageRect.width - tooltip.offsetWidth - 10);
  tooltip.style.left = `${Math.max(8, Math.min(maxX, relX))}px`;
  tooltip.style.top = `${Math.max(6, relY)}px`;
}

function setSankeyHighlight(container, matcher) {
  container.querySelectorAll('.sankey-link').forEach(link => {
    const isActive = matcher ? matcher(link) : false;
    link.classList.toggle('is-highlighted', Boolean(matcher && isActive));
    link.classList.toggle('is-dimmed', Boolean(matcher && !isActive));
  });
}

function bindSankeyStageInteractions(stage, container, tooltip) {
  if (!stage || !container || stage.dataset.sankeyBound === '1') return;
  stage.dataset.sankeyBound = '1';

  stage.addEventListener('mousemove', (e) => {
    const linkEl = e.target.closest('.sankey-link');
    const nodeEl = !linkEl ? e.target.closest('.sankey-node') : null;
    if (linkEl) {
      setSankeyHighlight(container, el => el === linkEl);
      positionSankeyTooltip(tooltip, stage, e.clientX, e.clientY, linkEl.dataset.tooltip);
    } else if (nodeEl) {
      const nodeId = nodeEl.dataset.id;
      setSankeyHighlight(container, el => el.dataset.source === nodeId || el.dataset.target === nodeId);
      positionSankeyTooltip(tooltip, stage, e.clientX, e.clientY, nodeEl.dataset.tooltip);
    } else {
      setSankeyHighlight(container, null);
      if (tooltip) tooltip.style.display = 'none';
    }
  });

  stage.addEventListener('mouseleave', () => {
    setSankeyHighlight(container, null);
    if (tooltip) tooltip.style.display = 'none';
  });
}

function renderSpendingSankey(data, travauxMetrics) {
  const container = document.getElementById('dash-sankey-container');
  if (!container) return;

  const model = buildSpendingSankeyModel(appState, data, {
    period: sankeyPeriod,
    includePersonal: sankeyIncludePersonal
  });
  const layout = computeSankeyLayout(model);
  renderSvgMarkupSafe(container, renderSankeySvgHtml(model, layout));

  const stage = document.getElementById('dash-sankey-stage');
  const tooltip = document.getElementById('dash-sankey-tooltip');
  bindSankeyStageInteractions(stage, container, tooltip);

  const periodSuffix = sankeyPeriod === 'annual' ? '/ an' : '/ mois';
  const mult = sankeyPeriod === 'annual' ? 12 : 1;
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('sankey-total-pill', `${formatCurrency(model.totalValue)} ${periodSuffix}`);
  setEl('sankey-foot-lcl', formatCurrency((data.lclTotal || 0) * mult));
  setEl('sankey-foot-rev', formatCurrency((data.revolutBudgetTotal || 0) * mult));
  if (travauxMetrics) {
    setEl('sankey-foot-travaux', formatCurrency(travauxMetrics.totalSpent || 0));
  }

  document.querySelectorAll('.sankey-period-btn').forEach(btn => {
    const active = btn.dataset.period === sankeyPeriod;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-secondary', !active);
    btn.classList.toggle('active', active);
  });

  const persToggle = document.getElementById('btn-sankey-toggle-personal');
  if (persToggle) {
    persToggle.classList.toggle('btn-primary', sankeyIncludePersonal);
    persToggle.classList.toggle('btn-secondary', !sankeyIncludePersonal);
    persToggle.classList.toggle('active', sankeyIncludePersonal);
    persToggle.setAttribute('aria-pressed', sankeyIncludePersonal ? 'true' : 'false');
  }
}

function renderAll() {
  const data = calculateBudgets(appState);
  const travauxMetrics = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);

  renderSummaryStrip(data);
  renderLclVsRevolutDonut(data.lclTotal, data.revolutBudgetTotal);
  renderSpendingSankey(data, travauxMetrics);
  renderSimulatorView(data);
  updateDashboardCoupleCards(data);
  renderTransfersComparison(data);
  renderLclTab(data);
  renderRevolutTab(data);
  renderRecentExpensesTable();
  renderExpensesTab(data);
  renderProfilesTab(data);
  renderTravauxDashboardWidget(travauxMetrics);
  renderTravauxTab(travauxMetrics);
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
  if (item) openTravauxModal(item);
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
  if (lot) openLotModal(lot);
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
  openTravauxModal(null, parentId);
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
    selectedProfileSubpage = profId;
    renderProfilesTab();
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

// Travaux expense modal
const travauxModal = document.getElementById('travaux-modal');
const travauxForm = document.getElementById('travaux-form');

function populateTravauxModal(item, parentId, modalTitle, lotSelect, parentSelect) {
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

function openTravauxModal(item = null, parentId = null) {
  if (!travauxModal || !travauxForm) return;
  travauxForm.reset();
  const modalTitle = document.getElementById('travaux-modal-title');
  const p1 = appState.profiles[0];
  const p2 = appState.profiles[1];

  const setLabel = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  setLabel('modal-trv-axel-label', `Avance ${p1.name} (€)`);
  setLabel('modal-trv-ariane-label', `Avance ${p2.name} (€)`);
  setLabel('btn-split-100-axel', `100% ${p1.name}`);
  setLabel('btn-split-100-ariane', `100% ${p2.name}`);

  const lotSelect = document.getElementById('modal-trv-lot');
  if (lotSelect) {
    const lots = appState.travauxFund?.lots || DEFAULT_STATE.travauxFund.lots;
    populateSelectOptions(
      lotSelect,
      lots.map(l => ({ value: l.id, label: `${l.icon || '🔨'} ${l.name} (${formatCurrency(l.allocatedBudget)})` }))
    );
  }

  const parentSelect = document.getElementById('modal-trv-parent');
  populateTravauxModal(item, parentId, modalTitle, lotSelect, parentSelect);
  travauxModal.style.display = 'flex';
}

function closeTravauxModal() {
  if (travauxModal) travauxModal.style.display = 'none';
}

// Lot modal
const lotModal = document.getElementById('travaux-lot-modal');
const lotForm = document.getElementById('travaux-lot-form');

function openLotModal(lot = null) {
  if (!lotModal || !lotForm) return;
  lotForm.reset();
  const modalTitle = document.getElementById('travaux-lot-modal-title');
  if (lot) {
    if (modalTitle) modalTitle.textContent = 'Modifier le lot de travaux';
    document.getElementById('modal-lot-id').value = lot.id;
    document.getElementById('modal-lot-name').value = lot.name || '';
    document.getElementById('modal-lot-budget').value = lot.allocatedBudget || 0;
    document.getElementById('modal-lot-status').value = lot.status || 'ongoing';
    document.getElementById('modal-lot-icon').value = lot.icon || '🔨';
    document.getElementById('modal-lot-notes').value = lot.notes || '';
  } else {
    if (modalTitle) modalTitle.textContent = 'Nouveau lot de travaux';
    document.getElementById('modal-lot-id').value = '';
    document.getElementById('modal-lot-name').value = '';
    document.getElementById('modal-lot-budget').value = '2000';
    document.getElementById('modal-lot-status').value = 'ongoing';
    document.getElementById('modal-lot-icon').value = '🔨';
    document.getElementById('modal-lot-notes').value = '';
  }
  lotModal.style.display = 'flex';
}

function closeLotModal() {
  if (lotModal) lotModal.style.display = 'none';
}

// Initialization
function initApp() {
  renderAll();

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
      renderSpendingSankey(data, travauxMetrics);
    });
  });

  const btnSankeyPers = document.getElementById('btn-sankey-toggle-personal');
  if (btnSankeyPers) {
    btnSankeyPers.addEventListener('click', () => {
      sankeyIncludePersonal = !sankeyIncludePersonal;
      const data = calculateBudgets(appState);
      const travauxMetrics = calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule);
      renderSpendingSankey(data, travauxMetrics);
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
      const active = getActiveProfileObj();
      selectedProfileSubpage = active ? active.id : (appState.profiles?.[0]?.id || 'p1');
      document.getElementById('tab-btn-profiles')?.click();
      renderProfilesTab();
    });
  }
  document.querySelectorAll('.profile-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedProfileSubpage = btn.dataset.subpage || 'p1';
      renderProfilesTab();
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
      renderExpensesTab();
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
      renderTransfersComparison(data);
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

  // LCL Split Percentage Handlers
  const applyLclSplit = (p1Pct, mode = 'custom') => {
    const p1 = Math.max(0, Math.min(100, Math.round(Number(p1Pct) || 0)));
    appState.lclSplit = {
      mode: mode,
      p1Percent: p1,
      p2Percent: 100 - p1
    };
    renderAll();
    saveStateDebounced();
  };

  setupInteractiveSplitBar('lcl-split-bar-container', 'slider-lcl-split', applyLclSplit);

  const inLclP1 = document.getElementById('input-lcl-split-p1');
  if (inLclP1) {
    const handleLclP1 = (e) => {
      const val = e.target.value.trim();
      if (val === '') return;
      applyLclSplit(val, 'custom');
    };
    inLclP1.addEventListener('input', handleLclP1);
    inLclP1.addEventListener('change', handleLclP1);
  }

  const inLclP2 = document.getElementById('input-lcl-split-p2');
  if (inLclP2) {
    const handleLclP2 = (e) => {
      const val = e.target.value.trim();
      if (val === '') return;
      const p2Val = Number(val) || 0;
      applyLclSplit(100 - p2Val, 'custom');
    };
    inLclP2.addEventListener('input', handleLclP2);
    inLclP2.addEventListener('change', handleLclP2);
  }

  document.querySelectorAll('.lcl-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      if (preset === '50') {
        applyLclSplit(50, '50');
      } else if (preset === 'income') {
        const p1Income = Number(appState.profiles?.[0]?.income) || 2500;
        const p2Income = Number(appState.profiles?.[1]?.income) || 2500;
        const total = p1Income + p2Income;
        const pct = total > 0 ? Math.round((p1Income / total) * 100) : 50;
        applyLclSplit(pct, 'income');
      } else if (preset === '60') {
        applyLclSplit(60, 'custom');
      } else if (preset === '70') {
        applyLclSplit(70, 'custom');
      }
    });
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

  // Revolut Split Percentage Handlers
  const applyRevolutSplit = (p1Pct, mode = 'custom') => {
    const p1 = Math.max(0, Math.min(100, Math.round(Number(p1Pct) || 0)));
    appState.revolutSplit = {
      mode: mode,
      p1Percent: p1,
      p2Percent: 100 - p1
    };
    renderAll();
    saveStateDebounced();
  };

  setupInteractiveSplitBar('rev-split-bar-container', 'slider-rev-split', applyRevolutSplit);

  const inRevP1 = document.getElementById('input-rev-split-p1');
  if (inRevP1) {
    const handleRevP1 = (e) => {
      const val = e.target.value.trim();
      if (val === '') return;
      applyRevolutSplit(val, 'custom');
    };
    inRevP1.addEventListener('input', handleRevP1);
    inRevP1.addEventListener('change', handleRevP1);
  }

  const inRevP2 = document.getElementById('input-rev-split-p2');
  if (inRevP2) {
    const handleRevP2 = (e) => {
      const val = e.target.value.trim();
      if (val === '') return;
      const p2Val = Number(val) || 0;
      applyRevolutSplit(100 - p2Val, 'custom');
    };
    inRevP2.addEventListener('input', handleRevP2);
    inRevP2.addEventListener('change', handleRevP2);
  }

  document.querySelectorAll('.rev-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      if (preset === '50') {
        applyRevolutSplit(50, '50');
      } else if (preset === 'income') {
        const p1Income = Number(appState.profiles?.[0]?.income) || 2500;
        const p2Income = Number(appState.profiles?.[1]?.income) || 2500;
        const total = p1Income + p2Income;
        const pct = total > 0 ? Math.round((p1Income / total) * 100) : 50;
        applyRevolutSplit(pct, 'income');
      } else if (preset === '60') {
        applyRevolutSplit(60, 'custom');
      } else if (preset === '70') {
        applyRevolutSplit(70, 'custom');
      }
    });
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

  const prevYearBtn = document.getElementById('btn-cal-year-prev');
  const nextYearBtn = document.getElementById('btn-cal-year-next');
  if (prevYearBtn) {
    prevYearBtn.addEventListener('click', () => {
      const calYear = document.getElementById('cal-selected-year');
      if (!calYear) return;
      const newYear = parseInt(calYear.textContent, 10) - 1;
      calYear.textContent = newYear;
      const [_, sMonth] = (appState.simulator.startMonth || '2026-03').split('-');
      const startMonth = `${newYear}-${sMonth || '03'}`;
      appState.simulator.startMonth = startMonth;
      delete appState.simulator.monthsPaid;
      if (startMonthInput) startMonthInput.value = startMonth;
      updateSimulatorRealtime('input-loan-start-month');
    });
  }
  if (nextYearBtn) {
    nextYearBtn.addEventListener('click', () => {
      const calYear = document.getElementById('cal-selected-year');
      if (!calYear) return;
      const newYear = parseInt(calYear.textContent, 10) + 1;
      calYear.textContent = newYear;
      const [_, sMonth] = (appState.simulator.startMonth || '2026-03').split('-');
      const startMonth = `${newYear}-${sMonth || '03'}`;
      appState.simulator.startMonth = startMonth;
      delete appState.simulator.monthsPaid;
      if (startMonthInput) startMonthInput.value = startMonth;
      updateSimulatorRealtime('input-loan-start-month');
    });
  }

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

  // Quick Expense Modal
  const expenseModal = document.getElementById('expense-modal');
  const btnQuickExpense = document.getElementById('btn-quick-expense');
  const btnAddRevExpense = document.getElementById('btn-add-revolut-expense');
  const btnCloseExpenseModal = document.getElementById('btn-close-modal');
  const btnCancelModal = document.getElementById('btn-cancel-modal');
  const expenseForm = document.getElementById('expense-form');

  function openExpenseModal(defaultAccount = 'Revolut') {
    if (!expenseModal || !expenseForm) return;
    expenseForm.reset();
    document.getElementById('modal-expense-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('modal-expense-account').value = defaultAccount;

    const payerSelect = document.getElementById('modal-expense-payer');
    if (payerSelect) {
      populateSelectOptions(
        payerSelect,
        [
          { value: 'Carte Revolut Commune', label: 'Carte Revolut Commune' },
          { value: 'Compte LCL', label: 'Compte LCL (Prélèvement)' },
          ...(appState.profiles || []).map(p => ({ value: p.name, label: `Avancé par ${p.name}` }))
        ]
      );
    }
    expenseModal.style.display = 'flex';
  }

  function closeExpenseModal() {
    if (expenseModal) expenseModal.style.display = 'none';
  }

  const btnBannerExpense = document.getElementById('btn-quick-expense-banner');
  if (btnBannerExpense) btnBannerExpense.addEventListener('click', () => openExpenseModal());
  if (btnQuickExpense) btnQuickExpense.addEventListener('click', () => openExpenseModal());
  if (btnAddRevExpense) btnAddRevExpense.addEventListener('click', () => openExpenseModal('Revolut'));
  if (btnCloseExpenseModal) btnCloseExpenseModal.addEventListener('click', closeExpenseModal);
  if (btnCancelModal) btnCancelModal.addEventListener('click', closeExpenseModal);

  if (expenseForm) {
    expenseForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const newExp = {
        id: 'exp-' + Date.now(),
        desc: document.getElementById('modal-expense-desc').value.trim(),
        amount: parseFloat(document.getElementById('modal-expense-amount').value) || 0,
        date: document.getElementById('modal-expense-date').value,
        account: document.getElementById('modal-expense-account').value,
        category: document.getElementById('modal-expense-cat').value,
        payer: document.getElementById('modal-expense-payer').value
      };
      appState.expenses.unshift(newExp);
      saveStateImmediate();
      closeExpenseModal();
      renderAll();
    });
  }

  // Travaux Modal Open/Close/Submit
  const btnOpenTravauxModal = document.getElementById('btn-open-travaux-modal');
  const btnAddTravauxRow = document.getElementById('btn-add-travaux-row');
  const btnCloseTravauxModal = document.getElementById('btn-close-travaux-modal');
  const btnCancelTravauxModal = document.getElementById('btn-cancel-travaux-modal');

  if (btnOpenTravauxModal) btnOpenTravauxModal.addEventListener('click', () => openTravauxModal());
  if (btnAddTravauxRow) btnAddTravauxRow.addEventListener('click', () => openTravauxModal());
  if (btnCloseTravauxModal) btnCloseTravauxModal.addEventListener('click', closeTravauxModal);
  if (btnCancelTravauxModal) btnCancelTravauxModal.addEventListener('click', closeTravauxModal);

  document.getElementById('btn-split-50-trv')?.addEventListener('click', () => {
    const ax = parseFloat(document.getElementById('modal-trv-axel').value) || 0;
    const ar = parseFloat(document.getElementById('modal-trv-ariane').value) || 0;
    let sum = ax + ar;
    if (sum === 0) {
      const asked = prompt('Montant total de la dépense travaux à diviser 50/50 (€) :', '1000');
      sum = parseFloat(asked) || 0;
    }
    const half = (sum / 2).toFixed(2);
    document.getElementById('modal-trv-axel').value = half;
    document.getElementById('modal-trv-ariane').value = half;
  });

  document.getElementById('btn-split-100-axel')?.addEventListener('click', () => {
    const ax = parseFloat(document.getElementById('modal-trv-axel').value) || 0;
    const ar = parseFloat(document.getElementById('modal-trv-ariane').value) || 0;
    const sum = ax + ar;
    document.getElementById('modal-trv-axel').value = sum.toFixed(2);
    document.getElementById('modal-trv-ariane').value = '0.00';
  });

  document.getElementById('btn-split-100-ariane')?.addEventListener('click', () => {
    const ax = parseFloat(document.getElementById('modal-trv-axel').value) || 0;
    const ar = parseFloat(document.getElementById('modal-trv-ariane').value) || 0;
    const sum = ax + ar;
    document.getElementById('modal-trv-axel').value = '0.00';
    document.getElementById('modal-trv-ariane').value = sum.toFixed(2);
  });

  if (travauxForm) {
    travauxForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const trvId = document.getElementById('modal-trv-id').value;
      const reasonVal = document.getElementById('modal-trv-reason').value.trim();
      const lotIdVal = document.getElementById('modal-trv-lot') ? document.getElementById('modal-trv-lot').value : '';
      const parentIdVal = document.getElementById('modal-trv-parent') ? document.getElementById('modal-trv-parent').value : '';
      const dateVal = document.getElementById('modal-trv-date').value;
      const reimbursedVal = (document.getElementById('modal-trv-reimbursed').value === 'true');
      const axelVal = parseFloat(document.getElementById('modal-trv-axel').value) || 0;
      const arianeVal = parseFloat(document.getElementById('modal-trv-ariane').value) || 0;
      const notesVal = document.getElementById('modal-trv-notes').value.trim();

      if (!appState.travauxFund) {
        appState.travauxFund = JSON.parse(JSON.stringify(DEFAULT_STATE.travauxFund));
      }

      if (trvId) {
        const target = appState.travauxFund.items.find(x => x.id === trvId);
        if (target) {
          target.reason = reasonVal;
          target.lotId = lotIdVal;
          target.parentId = parentIdVal || null;
          target.date = dateVal;
          target.reimbursed = reimbursedVal;
          target.amountAxel = axelVal;
          target.amountAriane = arianeVal;
          target.notes = notesVal;
        }
      } else {
        const newItem = {
          id: 'trv-' + Date.now(),
          reason: reasonVal,
          lotId: lotIdVal,
          parentId: parentIdVal || null,
          date: dateVal,
          reimbursed: reimbursedVal,
          amountAxel: axelVal,
          amountAriane: arianeVal,
          notes: notesVal
        };
        appState.travauxFund.items.push(newItem);
      }

      saveStateImmediate();
      closeTravauxModal();
      renderAll();
    });
  }

  // Revolut Envelopes Modal
  const revCatModal = document.getElementById('revolut-cat-modal');
  const revCatForm = document.getElementById('revolut-cat-form');
  const btnAddRevCat = document.getElementById('btn-add-revolut-cat');
  const btnCloseRevCatModal = document.getElementById('btn-close-revolut-cat-modal');
  const btnCancelRevCatModal = document.getElementById('btn-cancel-revolut-cat-modal');

  if (btnAddRevCat) {
    btnAddRevCat.addEventListener('click', () => {
      if (!revCatModal || !revCatForm) return;
      revCatForm.reset();
      document.getElementById('modal-rev-cat-id').value = '';
      document.getElementById('modal-rev-cat-icon').value = '🛒';
      document.getElementById('modal-rev-cat-budget').value = '100';
      revCatModal.style.display = 'flex';
    });
  }
  if (btnCloseRevCatModal) btnCloseRevCatModal.addEventListener('click', () => { if (revCatModal) revCatModal.style.display = 'none'; });
  if (btnCancelRevCatModal) btnCancelRevCatModal.addEventListener('click', () => { if (revCatModal) revCatModal.style.display = 'none'; });

  if (revCatForm) {
    revCatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('modal-rev-cat-name').value.trim();
      const budget = parseFloat(document.getElementById('modal-rev-cat-budget').value) || 0;
      const icon = document.getElementById('modal-rev-cat-icon').value.trim() || '📁';
      if (!name) return;

      if (!appState.revolutEnvelopes) appState.revolutEnvelopes = [];
      appState.revolutEnvelopes.push({
        id: 'rev-cat-' + Date.now(),
        name,
        budget,
        icon,
        color: '#8b5cf6'
      });
      saveStateImmediate();
      if (revCatModal) revCatModal.style.display = 'none';
      renderAll();
    });
  }

  // LCL Item Modal
  const lclModal = document.getElementById('lcl-item-modal');
  const lclForm = document.getElementById('lcl-item-form');
  const btnAddLcl = document.getElementById('btn-add-lcl-item');
  const btnCloseLcl = document.getElementById('btn-close-lcl-modal');
  const btnCancelLcl = document.getElementById('btn-cancel-lcl-modal');

  if (btnAddLcl) {
    btnAddLcl.addEventListener('click', () => {
      if (!lclModal || !lclForm) return;
      lclForm.reset();
      const title = document.getElementById('lcl-item-modal-title');
      if (title) title.textContent = 'Ajouter un poste LCL';
      document.getElementById('modal-lcl-id').value = '';
      document.getElementById('modal-lcl-amount').value = '50';
      document.getElementById('modal-lcl-category').value = 'credit';
      lclModal.style.display = 'flex';
    });
  }
  if (btnCloseLcl) btnCloseLcl.addEventListener('click', () => { if (lclModal) lclModal.style.display = 'none'; });
  if (btnCancelLcl) btnCancelLcl.addEventListener('click', () => { if (lclModal) lclModal.style.display = 'none'; });

  if (lclForm) {
    lclForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('modal-lcl-id').value;
      const label = document.getElementById('modal-lcl-label').value.trim();
      const amount = parseFloat(document.getElementById('modal-lcl-amount').value) || 0;
      const category = document.getElementById('modal-lcl-category').value;
      const notes = document.getElementById('modal-lcl-notes').value.trim();
      if (!label) return;

      if (!appState.lclItems) appState.lclItems = [];
      if (id) {
        const existing = appState.lclItems.find(it => it.id === id);
        if (existing) {
          existing.label = label;
          existing.amount = amount;
          existing.category = category;
          existing.notes = notes;
        }
      } else {
        appState.lclItems.push({
          id: 'lcl-' + Date.now(),
          label,
          amount,
          category,
          notes,
          type: 'monthly'
        });
      }
      saveStateImmediate();
      if (lclModal) lclModal.style.display = 'none';
      renderAll();
    });
  }

  // Travaux Lots Modal
  const btnAddTravauxLot = document.getElementById('btn-add-travaux-lot');
  const btnCloseLotModal = document.getElementById('btn-close-lot-modal');
  const btnCancelLotModal = document.getElementById('btn-cancel-lot-modal');

  if (btnAddTravauxLot) btnAddTravauxLot.addEventListener('click', () => openLotModal());
  if (btnCloseLotModal) btnCloseLotModal.addEventListener('click', closeLotModal);
  if (btnCancelLotModal) btnCancelLotModal.addEventListener('click', closeLotModal);

  if (lotForm) {
    lotForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const lotId = document.getElementById('modal-lot-id').value;
      const nameVal = document.getElementById('modal-lot-name').value.trim();
      const budgetVal = parseFloat(document.getElementById('modal-lot-budget').value) || 0;
      const statusVal = document.getElementById('modal-lot-status').value;
      const iconVal = document.getElementById('modal-lot-icon').value.trim() || '🔨';
      const notesVal = document.getElementById('modal-lot-notes').value.trim();

      if (!appState.travauxFund.lots) {
        appState.travauxFund.lots = JSON.parse(JSON.stringify(DEFAULT_STATE.travauxFund.lots));
      }

      if (lotId) {
        const target = appState.travauxFund.lots.find(l => l.id === lotId);
        if (target) {
          target.name = nameVal;
          target.allocatedBudget = budgetVal;
          target.status = statusVal;
          target.icon = iconVal;
          target.notes = notesVal;
        }
      } else {
        const newLot = {
          id: 'lot-' + Date.now(),
          name: nameVal,
          allocatedBudget: budgetVal,
          status: statusVal,
          icon: iconVal,
          notes: notesVal
        };
        appState.travauxFund.lots.push(newLot);
      }

      saveStateImmediate();
      closeLotModal();
      renderAll();
    });
  }

  // Export CSV & Print
  const btnExportCsv = document.getElementById('btn-export-travaux-csv');
  if (btnExportCsv) btnExportCsv.addEventListener('click', exportTravauxCsv);

  const btnPrint = document.getElementById('btn-print-travaux');
  if (btnPrint) btnPrint.addEventListener('click', () => window.print());

  // Search & Filters
  const trvSearchInput = document.getElementById('travaux-search-input');
  if (trvSearchInput) {
    trvSearchInput.addEventListener('input', (e) => {
      activeTravauxSearch = e.target.value;
      renderTravauxTable(calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule));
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
      renderTravauxTable(calculateTravauxMetrics(appState.travauxFund, appState.profiles, appState.splitRule));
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

  // JSON Export / Import
  const exportBtn1 = document.getElementById('btn-export-data');
  const exportBtn2 = document.getElementById('btn-export-json');
  const exportJsonHandler = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(appState, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `DuoBudget_${appState.profiles[0].name}_${appState.profiles[1].name}_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
  };
  if (exportBtn1) exportBtn1.addEventListener('click', exportJsonHandler);
  if (exportBtn2) exportBtn2.addEventListener('click', exportJsonHandler);

  const importFileInput = document.getElementById('import-json-file');
  if (importFileInput) {
    importFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const imported = JSON.parse(event.target.result);
          if (imported.profiles && imported.simulator && imported.lclItems && imported.revolutEnvelopes) {
            appState = imported;
            saveStateImmediate();
            renderAll();
            alert('Données importées avec succès !');
          } else {
            alert('Fichier JSON incompatible avec DuoBudget.');
          }
        } catch (err) {
          alert('Erreur lors de la lecture du fichier JSON : ' + err.message);
        }
      };
      reader.readAsText(file);
    });
  }

  const resetBtn = document.getElementById('btn-reset-all-data');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (confirm('Attention : réinitialiser toutes les données aux valeurs par défaut pour Axel et Ariane ?')) {
        appState = JSON.parse(JSON.stringify(DEFAULT_STATE));
        saveStateImmediate();
        renderAll();
        alert('Application réinitialisée avec succès !');
      }
    });
  }

  // --- Open Banking (DSP2) Event Listeners ---
  const btnOpenBanking = document.getElementById('btn-open-banking-config');
  const modalBanking = document.getElementById('banking-modal');
  const btnCloseBanking = document.getElementById('btn-close-banking-modal');
  const btnCancelBanking = document.getElementById('btn-cancel-banking-modal');

  if (btnOpenBanking) {
    btnOpenBanking.addEventListener('click', () => {
      const secretIdInput = document.getElementById('banking-secret-id');
      const secretKeyInput = document.getElementById('banking-secret-key');
      if (secretIdInput) secretIdInput.value = appState.banking?.secret_id || '';
      if (secretKeyInput) secretKeyInput.value = appState.banking?.secret_key || '';
      if (modalBanking) modalBanking.style.display = 'flex';
    });
  }

  if (btnCloseBanking) {
    btnCloseBanking.addEventListener('click', () => {
      if (modalBanking) modalBanking.style.display = 'none';
    });
  }

  if (btnCancelBanking) {
    btnCancelBanking.addEventListener('click', () => {
      if (modalBanking) modalBanking.style.display = 'none';
    });
  }

  const bankingForm = document.getElementById('banking-config-form');
  if (bankingForm) {
    bankingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sId = document.getElementById('banking-secret-id').value.trim();
      const sKey = document.getElementById('banking-secret-key').value.trim();
      if (!appState.banking) appState.banking = {};
      appState.banking.secret_id = sId;
      appState.banking.secret_key = sKey;
      saveStateImmediate();
      try {
        await fetch('api.php?action=banking_configure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret_id: sId, secret_key: sKey })
        });
        alert('Clés Open Banking enregistrées avec succès !');
        if (modalBanking) modalBanking.style.display = 'none';
        renderAll();
      } catch (err) {
        alert('Erreur enregistrement clés : ' + err.message);
      }
    });
  }

  const connectBank = async (inst) => {
    try {
      const res = await fetch('api.php?action=banking_connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ institution: inst })
      });
      const data = await res.json();
      if (data.success && data.link) {
        window.location.href = data.link;
      } else {
        alert('Erreur connexion ' + inst.toUpperCase() + ' : ' + (data.error || 'Lien indisponible'));
      }
    } catch (err) {
      alert('Erreur réseau: ' + err.message);
    }
  };

  const btnConnLcl = document.getElementById('btn-connect-lcl');
  if (btnConnLcl) btnConnLcl.addEventListener('click', () => connectBank('lcl'));

  const btnConnRev = document.getElementById('btn-connect-revolut');
  if (btnConnRev) btnConnRev.addEventListener('click', () => connectBank('revolut'));

  const btnTriggerSync = document.getElementById('btn-trigger-bank-sync');
  if (btnTriggerSync) {
    btnTriggerSync.addEventListener('click', async () => {
      btnTriggerSync.disabled = true;
      btnTriggerSync.textContent = '⟳ Synchronisation en cours...';
      try {
        const res = await fetch('api.php?action=banking_sync', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          if (data.banking) appState.banking = data.banking;
          saveStateImmediate();
          renderAll();
          alert('Synchronisation bancaire terminée avec succès !');
        } else {
          alert('Erreur de synchronisation: ' + (data.error || 'Échec'));
        }
      } catch (err) {
        alert('Erreur réseau: ' + err.message);
      } finally {
        btnTriggerSync.disabled = false;
        btnTriggerSync.textContent = '⟳ Synchroniser maintenant';
      }
    });
  }

  function bindDeviceSecurityHandlers() {
    const unlockModal = document.getElementById('master-unlock-modal');
    const openUnlock = () => {
      if (typeof window !== 'undefined' && typeof window.openMasterUnlockModal === 'function') {
        window.openMasterUnlockModal();
      } else if (unlockModal) {
        unlockModal.style.display = 'flex';
      }
    };
    const closeUnlock = () => {
      if (typeof window !== 'undefined' && typeof window.closeMasterUnlockModal === 'function') {
        window.closeMasterUnlockModal();
      } else if (unlockModal) {
        unlockModal.style.display = 'none';
      }
    };

    ['btn-open-master-unlock', 'btn-devices-unlock-trigger'].forEach(id => {
      const el = document.getElementById(id);
      if (el && !el.getAttribute('onclick')) el.addEventListener('click', openUnlock);
    });
    ['btn-close-master-unlock-modal', 'btn-cancel-master-unlock'].forEach(id => {
      const el = document.getElementById(id);
      if (el && !el.getAttribute('onclick')) el.addEventListener('click', closeUnlock);
    });

    const pairingModal = document.getElementById('pairing-modal');
      const openPair = document.getElementById('btn-open-pairing-modal');
      const closePair = document.getElementById('btn-close-pairing-modal');
      if (openPair && pairingModal) {
        openPair.addEventListener('click', () => {
          if (typeof window !== 'undefined' && window.__IS_DEMO_MODE__ === true) {
            openUnlock();
            return;
          }
          const resBox = document.getElementById('pairing-result-box');
          if (resBox) resBox.style.display = 'none';
          pairingModal.style.display = 'flex';
        });
      }
      if (closePair && pairingModal) {
    closePair.addEventListener('click', () => { pairingModal.style.display = 'none'; });
  }

  const pairForm = document.getElementById('pairing-generate-form');
  if (pairForm) {
    pairForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const profileId = document.getElementById('pairing-profile-select')?.value || '';
      const suggestedName = document.getElementById('pairing-suggested-name')?.value || '';
      const res = await fetch('api.php?action=generate_pairing_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId, suggestedName })
      });
      const data = await res.json();
      if (data.success && data.pairingUrl) {
        const qrImg = document.getElementById('pairing-qr-img');
        const urlInput = document.getElementById('pairing-magic-url');
        const resBox = document.getElementById('pairing-result-box');
        if (qrImg) qrImg.src = data.qrUrl || '';
        if (urlInput) urlInput.value = data.pairingUrl;
        if (resBox) resBox.style.display = 'block';
      } else {
        alert(data.error || 'Impossible de générer le lien.');
      }
    });
  }

  const copyPairBtn = document.getElementById('btn-copy-pairing-url');
  if (copyPairBtn) {
    copyPairBtn.addEventListener('click', () => {
      const urlInput = document.getElementById('pairing-magic-url');
      if (urlInput && navigator.clipboard) {
        navigator.clipboard.writeText(urlInput.value).then(() => {
          copyPairBtn.textContent = '✓ Copié';
          setTimeout(() => { copyPairBtn.textContent = '📋 Copier'; }, 2000);
        });
      }
    });
  }

  const pinForm = document.getElementById('master-pin-change-form');
  if (pinForm) {
    pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPin = document.getElementById('input-old-master-pin')?.value || '';
      const newPin = document.getElementById('input-new-master-pin')?.value || '';
      const fb = document.getElementById('pin-change-feedback');
      const res = await fetch('api.php?action=update_master_pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_pin: oldPin, new_pin: newPin })
      });
      const data = await res.json();
      if (fb) {
        fb.textContent = data.success ? '✓ Code PIN Maître mis à jour !' : (data.error || 'Erreur');
        fb.className = `mt-2 ${data.success ? 'text-emerald' : 'text-rose'}`;
      }
      if (data.success) pinForm.reset();
    });
  }

  document.addEventListener('click', async (e) => {
    const revBtn = e.target.closest('.btn-revoke-device');
    if (!revBtn) return;
    if (!confirm('Révoquer cet appareil ? Il basculera en Mode Démonstration.')) return;
    const res = await fetch('api.php?action=revoke_device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: revBtn.dataset.id })
    });
    const data = await res.json();
    if (data.success && typeof window !== 'undefined') {
      window.__AUTHORIZED_DEVICES__ = data.devices || [];
      renderAuthorizedDevices();
    }
  });
}

const btnDemo = document.getElementById('btn-banking-demo-mode');
if (btnDemo) {
  btnDemo.addEventListener('click', () => {
    if (!appState.banking) appState.banking = {};
    appState.banking.accounts = [
      { id: 'sim_acc_lcl_01', name: 'Compte Courant LCL', institution: 'lcl', institution_id: 'LCL_FR_CL42', status: 'connected', last_balance: 1450.20, last_sync: new Date().toISOString().replace('T', ' ').slice(0, 19) },
      { id: 'sim_acc_rev_02', name: 'Carte Commune Revolut', institution: 'revolut', institution_id: 'REVOLUT_REVOFR22', status: 'connected', last_balance: 620.40, last_sync: new Date().toISOString().replace('T', ' ').slice(0, 19) }
    ];
    appState.banking.last_global_sync = new Date().toISOString().replace('T', ' ').slice(0, 19);
    saveStateImmediate();
    if (modalBanking) modalBanking.style.display = 'none';
    renderAll();
    alert('Mode Démo activé : Les comptes LCL (1 450,20 €) et Revolut (620,40 €) sont maintenant connectés et synchronisés !');
  });
}
bindDeviceSecurityHandlers();
  }

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}
