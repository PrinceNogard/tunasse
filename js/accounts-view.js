/**
 * DuoBudget • Accounts (LCL, Revolut), Transfers Comparison & Overview Strip UI Module
 */

import { formatCurrency, formatDateFR, escapeHtml } from './utils.js';
import { calculateLclRatios, calculateRevolutRatios } from './finance.js';
import { createDomEl, createDiffBadgeNode, setElText } from './dom.js';
import { updateLclSplitDisplay } from './simulator-ui.js';

/**
 * Pick an appropriate emoji icon for an LCL fixed charge item label.
 * @param {string} label
 * @returns {string}
 */
export function getItemIcon(label) {
  const l = (label || '').toLowerCase();
  if (l.includes('prêt') || l.includes('immo')) return '🏠';
  if (l.includes('assurance')) return '🛡️';
  if (l.includes('taxe')) return '📋';
  if (l.includes('travaux') || l.includes('entretien')) return '🔨';
  return '🏦';
}

/**
 * Create a single LCL fixed charge row element with inline monthly amount editor.
 * @param {Object} item
 * @returns {HTMLDivElement}
 */
export function createLclItemRow(item) {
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

/**
 * Render the LCL stacked proportional bar and legend chips.
 * @param {Object} appState
 * @param {number} total
 */
export function renderLclStackedBar(appState, total) {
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

function updateSplitPresetButtons(selector, ratios) {
  document.querySelectorAll(selector).forEach(btn => {
    const preset = btn.dataset.preset;
    const isActive =
      (preset === '50' && ratios.p1Percent === 50 && ratios.p2Percent === 50 && ratios.mode !== 'income') ||
      (preset === 'income' && ratios.mode === 'income') ||
      (preset === '60' && ratios.p1Percent === 60) ||
      (preset === '70' && ratios.p1Percent === 70);

    btn.classList.toggle('btn-primary', isActive);
    btn.classList.toggle('btn-secondary', !isActive);
  });
}

/**
 * Render LCL account subtotals, taxe foncière inputs, split slider, and item rows.
 * @param {Object} appState
 * @param {Object} data
 */
export function renderLclTab(appState, data) {
  const { lclTotal, lclAnnual, creditSubtotal, taxeSubtotal, maintSubtotal } = data;

  setElText('lcl-banner-total', formatCurrency(lclTotal));
  setElText('lcl-banner-annual', `${formatCurrency(lclAnnual)} / an`);
  setElText('subtotal-credit-pack', formatCurrency(creditSubtotal));
  setElText('subtotal-taxe-pack', formatCurrency(taxeSubtotal));
  setElText('subtotal-maintenance-pack', formatCurrency(maintSubtotal));
  setElText('ps-credit-val', formatCurrency(creditSubtotal));
  setElText('ps-taxe-val', formatCurrency(taxeSubtotal));
  setElText('ps-maint-val', formatCurrency(maintSubtotal));
  setElText('ps-total-val', formatCurrency(lclTotal));
  setElText('lcl-pack-count-tag', `${appState.lclItems.length} postes fixes`);

  const tfAnnualInput = document.getElementById('input-tf-annual');
  const tfMonthlyInput = document.getElementById('input-tf-monthly');
  if (tfAnnualInput && document.activeElement !== tfAnnualInput) tfAnnualInput.value = Math.round(taxeSubtotal * 12);
  if (tfMonthlyInput && document.activeElement !== tfMonthlyInput) tfMonthlyInput.value = Math.round(taxeSubtotal);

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

  setElText('lcl-p1-name-display', p1.name);
  setElText('lcl-p2-name-display', p2.name);
  setElText('lcl-p1-amount-preview', `${formatCurrency(data.split.p1Lcl)} / mois`);
  setElText('lcl-p2-amount-preview', `${formatCurrency(data.split.p2Lcl)} / mois`);

  updateSplitPresetButtons('.lcl-preset-btn', lclRatios);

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

  updateLclSplitDisplay(appState, data);
  renderLclStackedBar(appState, lclTotal);
}

/**
 * Render Revolut budget tab, partner split slider, and envelope inline editors.
 * @param {Object} appState
 */
export function renderRevolutTab(appState) {
  const revolutBudgetTotal = (appState.revolutEnvelopes || []).reduce((sum, e) => sum + (Number(e.budget) || 0), 0);
  const revRatios = calculateRevolutRatios(appState.profiles || [], appState.revolutSplit || {}, appState.splitRule || '50');
  const p1 = (appState.profiles && appState.profiles[0]) || { name: 'Axel', color: '#0ea5e9', initials: 'AX' };
  const p2 = (appState.profiles && appState.profiles[1]) || { name: 'Ariane', color: '#8b5cf6', initials: 'AR' };

  setElText('rev-banner-total', formatCurrency(revolutBudgetTotal));
  setElText('rev-banner-annual', `${formatCurrency(revolutBudgetTotal * 12)} / an`);
  setElText('revolut-envelopes-total-display', formatCurrency(revolutBudgetTotal));
  setElText('revolut-envelopes-p1-total', formatCurrency(revolutBudgetTotal * revRatios.p1Ratio));
  setElText('revolut-envelopes-p2-total', formatCurrency(revolutBudgetTotal * revRatios.p2Ratio));

  setElText('th-revolut-p1', `Part ${p1.name} (${revRatios.p1Percent}%)`);
  setElText('th-revolut-p2', `Part ${p2.name} (${revRatios.p2Percent}%)`);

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

  setElText('rev-p1-name-display', p1.name);
  setElText('rev-p2-name-display', p2.name);
  setElText('rev-p1-amount-preview', `${formatCurrency(revolutBudgetTotal * revRatios.p1Ratio)} / mois`);
  setElText('rev-p2-amount-preview', `${formatCurrency(revolutBudgetTotal * revRatios.p2Ratio)} / mois`);

  updateSplitPresetButtons('.rev-preset-btn', revRatios);

  const tbody = document.getElementById('revolut-envelopes-tbody');
  if (!tbody) return;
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

/**
 * Render the 5 most recent shared account transactions with live description editing.
 * @param {Object} appState
 */
export function renderRecentExpensesTable(appState) {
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

/**
 * Compare theoretical partner account targets vs actual programmed standing orders.
 * @param {Object} appState
 * @param {Object} data
 */
export function renderTransfersComparison(appState, data) {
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

  setElText('target-lcl-p1', formatCurrency(p1Lcl));
  setElText('target-lcl-p2', formatCurrency(p2Lcl));
  setElText('target-rev-p1', formatCurrency(p1Rev));
  setElText('target-rev-p2', formatCurrency(p2Rev));
  setElText('target-total-p1', formatCurrency(p1Total));
  setElText('target-total-p2', formatCurrency(p2Total));

  if (!appState.actualTransfers) {
    appState.actualTransfers = { p1Lcl: 760.44, p2Lcl: 621.56, p1Rev: 450.00, p2Rev: 450.00 };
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

  setElText('actual-total-lcl', formatCurrency(actualLclTotal));
  setElText('actual-total-rev', formatCurrency(actualRevTotal));
  setElText('actual-sum-p1', formatCurrency(actualP1Sum));
  setElText('actual-sum-p2', formatCurrency(actualP2Sum));
  setElText('actual-grand-total', formatCurrency(actualGrandTotal));

  const diffLcl = actualLclTotal - data.lclTotal;
  const diffRev = actualRevTotal - (data.revolutTotal || data.revolutBudgetTotal);
  const diffGrand = actualGrandTotal - (data.totalMonthly || data.globalMonthlyBudget);

  setDiffBadge('diff-lcl', diffLcl);
  setDiffBadge('diff-rev', diffRev);
  setDiffBadge('diff-grand-total', diffGrand);
  setElText('transfer-lcl-subtotal', `Package Logement (${formatCurrency(data.lclTotal)})`);
  setElText('transfer-rev-subtotal', `Vie Courante Foyer (${formatCurrency(data.revolutTotal || data.revolutBudgetTotal)})`);
}

/**
 * Render top hero strip KPIs and header couple display.
 * @param {Object} appState
 * @param {Object} data
 */
export function renderSummaryStrip(appState, data) {
  const { globalMonthlyBudget, globalAnnualBudget, lclTotal, revolutBudgetTotal, revolutSpentThisMonth } = data;

  setElText('top-total-budget', formatCurrency(globalMonthlyBudget));
  setElText('top-total-annual', `${formatCurrency(globalAnnualBudget)} / an`);
  setElText('top-lcl-budget', formatCurrency(lclTotal));
  setElText('top-revolut-budget', formatCurrency(revolutBudgetTotal));
  setElText('top-revolut-spent', `${formatCurrency(revolutSpentThisMonth || 0)} dépensés ce mois`);

  setElText('auto-lcl-p1', formatCurrency(data.p1Contrib?.lcl || 0));
  setElText('auto-lcl-p2', formatCurrency(data.p2Contrib?.lcl || 0));
  setElText('auto-rev-p1', formatCurrency(data.p1Contrib?.rev || 0));
  setElText('auto-rev-p2', formatCurrency(data.p2Contrib?.rev || 0));
  setElText('auto-total-p1', formatCurrency(data.p1Contrib?.total || 0));
  setElText('auto-total-p2', formatCurrency(data.p2Contrib?.total || 0));

  renderTransfersComparison(appState, data);

  const p1 = appState.profiles[0];
  const p2 = appState.profiles[1];
  const strip = document.getElementById('header-profiles-display');
  if (strip && p1 && p2) {
    strip.replaceChildren(
      createDomEl('span', { className: 'header-couple-names' }, [`${p1.name} & ${p2.name}`])
    );
  }
}

/**
 * Render the SVG donut chart comparing LCL vs Revolut shares and annual forecast.
 * @param {number} lcl
 * @param {number} rev
 */
export function renderLclVsRevolutDonut(lcl, rev) {
  const svg = document.getElementById('global-donut-svg') || document.getElementById('donut-svg');
  const legend = document.getElementById('global-donut-legend') || document.getElementById('donut-legend');
  const centerVal = document.getElementById('donut-center-total');

  const total = lcl + rev;
  if (centerVal) centerVal.textContent = formatCurrency(total);

  setElText('forecast-lcl-annual', formatCurrency(lcl * 12));
  setElText('forecast-revolut-annual', formatCurrency(rev * 12));
  setElText('forecast-total-annual', formatCurrency(total * 12));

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
