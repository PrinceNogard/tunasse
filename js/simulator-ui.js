/**
 * DuoBudget • Loan Simulator & Real-time Couple Split UI Module
 * Handles simulator DOM bindings, amortization schedule, offset explainer, and LCL split labels.
 */

import { formatCurrency, escapeHtml } from './utils.js';
import { calculateBudgets, calculateLclRatios, calculateRevolutRatios } from './finance.js';
import { createDomEl, populateSelectOptions, setElText } from './dom.js';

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

/**
 * Synchronize simulator inputs with state while skipping whichever control is actively edited.
 * @param {Object} appState
 * @param {string|null} activeInputId
 * @param {Object} loan
 */
export function syncSimulatorInputs(appState, activeInputId, loan) {
  for (const item of SIMULATOR_INPUT_SYNC) {
    if (activeInputId === item.id) continue;
    const el = document.getElementById(item.id);
    if (el) {
      el.value = item.val ? item.val(loan) : appState.simulator[item.prop];
    }
  }

  setElText('display-duration-years', appState.simulator.durationYears);
  setElText('display-duration-months', loan.totalMonths);
  setElText('label-elapsed-months', `${loan.monthsPaid} mois`);
  setElText('auto-months-paid-display', `${loan.monthsPaid} mois réglés`);

  const [sYear, sMonth] = (appState.simulator.startMonth || '2026-03').split('-');
  const calYear = document.getElementById('cal-selected-year');
  if (calYear && sYear) calYear.textContent = sYear;
  document.querySelectorAll('.cal-month-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.m === sMonth);
  });
}

/**
 * Update simulator summary pills and dashboard repayment card.
 * @param {Object} appState
 * @param {Object} loan
 * @param {Object} borrower
 * @param {Object} lender
 */
export function updateSimulatorMetricPills(appState, loan, borrower, lender) {
  const fmtPayment = formatCurrency(loan.monthlyPayment);
  setElText('sim-monthly-payment', fmtPayment);
  setElText('top-repayment-monthly', `+${fmtPayment}`);
  setElText('top-repayment-tag', `${loan.durationYears} ans`);
  setElText('top-repayment-subtext', `${borrower.name} remb. ${lender.name} (Mois ${loan.monthsPaid}/${loan.totalMonths})`);
  setElText('dash-quick-loan-val', `${formatCurrency(appState.simulator.totalGift)} • ${loan.durationYears} ans = ${fmtPayment}/m`);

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

  setElText('sim-total-borrowed', formatCurrency(loan.borrowedAmount));
  setElText('sim-borrowed-sub', `(${appState.simulator.userShare}% de ${formatCurrency(appState.simulator.totalGift)})`);
  setElText('sim-total-months', `${loan.totalMonths} mois`);
  setElText('sim-years-sub', `(${loan.durationYears} ans)`);
  setElText('sim-total-interests', formatCurrency(loan.totalInterest));
  setElText('sim-interest-sub', `(Taux à ${appState.simulator.interestRate.toFixed(2)}%)`);
  setElText('sim-grand-total', formatCurrency(loan.totalCost));
  setElText('sim-paid-sum-pill', formatCurrency(loan.capitalPaidSoFar));
  setElText('sim-remaining-sum-pill', formatCurrency(loan.remainingCapital));
  setElText('sim-end-date-pill', loan.endDateText);
}

/**
 * Render math explanation text for offset vs direct loan equalization.
 * @param {Object} loan
 * @param {Object} borrower
 * @param {Object} lender
 */
export function updateSimulatorMathExplainer(loan, borrower, lender) {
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

/**
 * Render yearly amortization schedule rows for key milestone years.
 * @param {Object} appState
 * @param {Object} loan
 */
export function renderAmortizationTable(appState, loan) {
  const tbody = document.getElementById('sim-amort-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const years = appState.simulator?.durationYears || 15;
  const startY = appState.simulator?.startMonth ? parseInt(appState.simulator.startMonth.split('-')[0], 10) : 2026;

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

/**
 * Update amortization progress bar, counters, and yearly table.
 * @param {Object} appState
 * @param {Object} loan
 */
export function updateSimulatorAmortization(appState, loan) {
  setElText('track-total-months', loan.totalMonths);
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

  setElText('sim-paid-so-far', formatCurrency(loan.capitalPaidSoFar));
  setElText('sim-remaining-capital', formatCurrency(loan.remainingCapital));
  setElText('sim-time-remaining-label', loan.remainingTimeText);

  renderAmortizationTable(appState, loan);
}

/**
 * Highlight active preset buttons matching current simulator parameters.
 * @param {Object} appState
 */
export function updatePresetButtonStyles(appState) {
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

/**
 * Update Overview couple contribution breakdown cards and equalizer notice.
 * @param {Object} appState
 * @param {Object} data
 * @param {Object} borrower
 * @param {Object} lender
 */
export function updateDashboardCoupleCards(appState, data, borrower, lender) {
  const { split, loan } = data;
  const p1 = split.p1;
  const p2 = split.p2;

  setElText('name-p1-label', `Contribution de ${p1.name}`);
  setElText('contrib-p1-total', formatCurrency(split.p1Total));
  setElText('contrib-p1-lcl', formatCurrency(split.p1Lcl));
  setElText('contrib-p1-rev', formatCurrency(split.p1Rev));

  setElText('name-p2-label', `Contribution de ${p2.name}`);
  setElText('contrib-p2-total', formatCurrency(split.p2Total));
  setElText('contrib-p2-lcl', formatCurrency(split.p2Lcl));
  setElText('contrib-p2-rev', formatCurrency(split.p2Rev));

  const fmtLoan = formatCurrency(loan.monthlyPayment);
  if (split.isP1Borrower) {
    setElText('contrib-p1-breakdown', `dont +${fmtLoan} prêt (${loan.monthsPaid}/${loan.totalMonths} m.)`);
    setElText('contrib-p1-loan', `+${fmtLoan}`);
    setElText('contrib-p2-breakdown', loan.method === 'offset' ? `compensation prêt déduite (-${fmtLoan})` : `reçoit ${fmtLoan} en direct`);
    setElText('contrib-p2-loan', `-${fmtLoan}`);
  } else {
    setElText('contrib-p2-breakdown', `dont +${fmtLoan} prêt (${loan.monthsPaid}/${loan.totalMonths} m.)`);
    setElText('contrib-p2-loan', `+${fmtLoan}`);
    setElText('contrib-p1-breakdown', loan.method === 'offset' ? `compensation prêt déduite (-${fmtLoan})` : `reçoit ${fmtLoan} en direct`);
    setElText('contrib-p1-loan', `-${fmtLoan}`);
  }

  const sumBoth = split.p1Total + split.p2Total;
  const p1Pct = sumBoth > 0 ? (split.p1Total / sumBoth) * 100 : 50;
  const p2Pct = 100 - p1Pct;
  const barP1 = document.getElementById('bar-p1');
  const barP2 = document.getElementById('bar-p2');
  if (barP1) barP1.style.width = `${p1Pct.toFixed(1)}%`;
  if (barP2) barP2.style.width = `${p2Pct.toFixed(1)}%`;

  const lclR = data.lclRatios || calculateLclRatios(appState.profiles || [], appState.lclSplit || {}, appState.splitRule || '50');
  const revR = data.revolutRatios || calculateRevolutRatios(appState.profiles || [], appState.revolutSplit || {}, appState.splitRule || '50');
  const lclLabel = lclR.mode === 'income' ? 'Revenus' : `${lclR.p1Percent}/${lclR.p2Percent}`;
  const revLabel = revR.mode === 'income' ? 'Revenus' : `${revR.p1Percent}/${revR.p2Percent}`;
  const splitText = (lclLabel === revLabel)
    ? (lclR.mode === 'income' ? 'Proportionnelle aux Revenus + Prêt compensé' : `${lclLabel} + Prêt compensé`)
    : `LCL ${lclLabel} · Revolut ${revLabel} + Prêt compensé`;
  setElText('split-mode-label', splitText);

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

/**
 * Update LCL tab partner monthly quote-parts and offset breakdowns.
 * @param {Object} appState
 * @param {Object} data
 */
export function updateLclSplitDisplay(appState, data) {
  const { split, loan, lclTotal } = data;
  const p1 = split.p1;
  const p2 = split.p2;
  const lclRatios = data.lclRatios || calculateLclRatios(appState.profiles || [], appState.lclSplit || {}, appState.splitRule || '50');

  setElText('lcl-p1-name', `Part mensuelle de ${p1.name}`);
  setElText('lcl-p1-amount', formatCurrency(split.p1Lcl));
  setElText('lcl-p2-name', `Part mensuelle de ${p2.name}`);
  setElText('lcl-p2-amount', formatCurrency(split.p2Lcl));

  const fmtLoan = formatCurrency(loan.monthlyPayment);
  if (loan.method === 'offset') {
    if (split.isP1Borrower) {
      setElText('lcl-p1-sub', `Base (${formatCurrency(lclTotal * lclRatios.p1Ratio)} - ${lclRatios.p1Percent}%) + Prêt (+${fmtLoan})`);
      setElText('lcl-p2-sub', `Base (${formatCurrency(lclTotal * lclRatios.p2Ratio)} - ${lclRatios.p2Percent}%) - Prêt (-${fmtLoan})`);
    } else {
      setElText('lcl-p1-sub', `Base (${formatCurrency(lclTotal * lclRatios.p1Ratio)} - ${lclRatios.p1Percent}%) - Prêt (-${fmtLoan})`);
      setElText('lcl-p2-sub', `Base (${formatCurrency(lclTotal * lclRatios.p2Ratio)} - ${lclRatios.p2Percent}%) + Prêt (+${fmtLoan})`);
    }
  } else {
    setElText('lcl-p1-sub', `Quote-part exacte (${lclRatios.p1Percent}%)`);
    setElText('lcl-p2-sub', `Quote-part exacte (${lclRatios.p2Percent}%)`);
  }
}

/**
 * Recompute loan + budget metrics in real time and refresh dependent UI controls.
 * @param {Object} ctx
 * @param {Object} ctx.appState
 * @param {Function} ctx.getBorrowerProfile
 * @param {Function} ctx.getLenderProfile
 * @param {Function} [ctx.saveStateDebounced]
 * @param {string|null} [activeInputId]
 */
export function updateSimulatorRealtime({ appState, getBorrowerProfile, getLenderProfile, saveStateDebounced }, activeInputId = null) {
  const data = calculateBudgets(appState);
  const { loan } = data;
  const borrower = getBorrowerProfile();
  const lender = getLenderProfile();

  syncSimulatorInputs(appState, activeInputId, loan);
  updateSimulatorMetricPills(appState, loan, borrower, lender);
  updateSimulatorMathExplainer(loan, borrower, lender);
  updateDashboardCoupleCards(appState, data, borrower, lender);
  updateLclSplitDisplay(appState, data);
  updateSimulatorAmortization(appState, loan);
  updatePresetButtonStyles(appState);

  if (typeof saveStateDebounced === 'function') saveStateDebounced();
}

/**
 * Render the Simulator tab header, borrower/lender selects, and real-time fields.
 * @param {Object} ctx
 * @param {Object} data
 */
export function renderSimulatorView(ctx, data) {
  const { appState, getBorrowerProfile, getLenderProfile } = ctx;
  const borrower = getBorrowerProfile();
  const lender = getLenderProfile();

  populateSelectOptions(
    document.getElementById('select-loan-borrower'),
    (appState.profiles || []).map(p => ({
      value: p.id,
      label: p.name,
      selected: p.id === appState.simulator?.borrowerId
    }))
  );
  populateSelectOptions(
    document.getElementById('select-loan-lender'),
    (appState.profiles || []).map(p => ({
      value: p.id,
      label: p.name,
      selected: p.id === appState.simulator?.lenderId
    }))
  );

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

  // Render metrics & schedule synchronously without triggering a redundant debounced save
  const loan = data.loan;
  syncSimulatorInputs(appState, null, loan);
  updateSimulatorMetricPills(appState, loan, borrower, lender);
  updateSimulatorMathExplainer(loan, borrower, lender);
  updateDashboardCoupleCards(appState, data, borrower, lender);
  updateLclSplitDisplay(appState, data);
  updateSimulatorAmortization(appState, loan);
  updatePresetButtonStyles(appState);
}
