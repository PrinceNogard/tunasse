/**
 * DuoBudget • Interactive Sankey SVG View & Tooltip Controller
 * Renders household cash-flow Sankey diagram and handles hover highlighting.
 */

import { formatCurrency } from './utils.js';
import { buildSpendingSankeyModel, computeSankeyLayout, renderSankeySvgHtml } from './sankey.js';
import { renderSvgMarkupSafe, setElText } from './dom.js';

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

/**
 * Render the overview Sankey cash-flow SVG, footers, and toggle button states.
 * @param {Object} appState
 * @param {Object} data Computed master budget metrics
 * @param {Object} [travauxMetrics]
 * @param {Object} [options]
 * @param {'monthly'|'annual'} [options.sankeyPeriod='monthly']
 * @param {boolean} [options.sankeyIncludePersonal=true]
 */
export function renderSpendingSankey(appState, data, travauxMetrics = null, { sankeyPeriod = 'monthly', sankeyIncludePersonal = true } = {}) {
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
  setElText('sankey-total-pill', `${formatCurrency(model.totalValue)} ${periodSuffix}`);
  setElText('sankey-foot-lcl', formatCurrency((data.lclTotal || 0) * mult));
  setElText('sankey-foot-rev', formatCurrency((data.revolutBudgetTotal || 0) * mult));
  if (travauxMetrics) {
    setElText('sankey-foot-travaux', formatCurrency(travauxMetrics.totalSpent || 0));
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
