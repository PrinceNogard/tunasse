/**
 * DuoBudget • Household Spending Sankey Diagram Engine
 * Pure functional flow model builder, geometric layout solver, and SVG renderer.
 */

import { formatCurrency } from './utils.js';

const LCL_CATEGORY_META = {
  credit: { icon: '🏦', palette: ['#0ea5e9', '#38bdf8', '#0284c7', '#6366f1'] },
  taxe: { icon: '🏛️', palette: ['#06b6d4', '#22d3ee'] },
  maintenance: { icon: '🔧', palette: ['#14b8a6', '#2dd4bf'] }
};

const REVOLUT_FALLBACK_PALETTE = [
  '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#a855f7', '#64748b'
];

const PERSONAL_CATEGORY_ICONS = {
  'Télécoms & Abos': '📱',
  'Transport & Auto': '🚗',
  'Santé & Mutuelle': '🏥',
  'Sport & Loisirs': '🏋️',
  'Achats & Perso': '🛍️',
  'Épargne & Impôts': '🏦',
  'Autres': '📦'
};

/**
 * Escape HTML/SVG special characters safely
 * @param {string} str
 * @returns {string}
 */
export function escapeSvgText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Truncate label cleanly with ellipsis
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
function truncateLabel(text, maxLen = 28) {
  const s = String(text ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1)}…`;
}

/**
 * Build non-negative partner-to-LCL contributions preserving exact lclTotal conservation
 */
function normalizePartnerLclFlows(p1LclRaw, p2LclRaw, lclTotal, mult) {
  const target = Math.max(0, lclTotal) * mult;
  const p1Pos = Math.max(0, p1LclRaw) * mult;
  const p2Pos = Math.max(0, p2LclRaw) * mult;
  const sum = p1Pos + p2Pos;

  if (target <= 0 || sum <= 0) {
    return { p1Lcl: 0, p2Lcl: 0 };
  }
  const scale = Math.abs(sum - target) > 0.01 ? target / sum : 1;
  return { p1Lcl: p1Pos * scale, p2Lcl: p2Pos * scale };
}

/**
 * Build the 3-column Sankey node and link graph from appState and calculated budgets
 * Column 0: Partners (Axel, Ariane)
 * Column 1: Accounts (LCL, Revolut, optional Direct Loan)
 * Column 2: All Household Expense Lines (LCL items + Revolut envelopes)
 *
 * @param {Object} appState
 * @param {Object} budgets
 * @param {{ period?: 'monthly'|'annual' }} options
 * @returns {Object}
 */
export function buildSpendingSankeyModel(appState = {}, budgets = {}, options = {}) {
  const period = options.period === 'annual' ? 'annual' : 'monthly';
  const includePersonal = options.includePersonal !== false;
  const mult = period === 'annual' ? 12 : 1;
  const split = budgets.split || {};
  const loan = budgets.loan || {};
  const p1 = split.p1 || (appState.profiles && appState.profiles[0]) || { id: 'p1', name: 'Axel', color: '#0ea5e9' };
  const p2 = split.p2 || (appState.profiles && appState.profiles[1]) || { id: 'p2', name: 'Ariane', color: '#8b5cf6' };

  const lclItems = (appState.lclItems || [])
    .filter(it => (Number(it.amount) || 0) > 0)
    .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));

  const revEnvelopes = (appState.revolutEnvelopes || [])
    .filter(env => (Number(env.budget) || 0) > 0)
    .sort((a, b) => (Number(b.budget) || 0) - (Number(a.budget) || 0));

  const personalItems = includePersonal
    ? (appState.personalExpenses || [])
        .filter(pe => (Number(pe.amount) || 0) > 0)
        .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
    : [];

  const p1PersItems = personalItems.filter(pe => pe.ownerId === (p1.id || 'p1'));
  const p2PersItems = personalItems.filter(pe => pe.ownerId === (p2.id || 'p2'));

  const lclTotal = lclItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
  const revTotal = revEnvelopes.reduce((acc, env) => acc + (Number(env.budget) || 0), 0);
  const p1PersTotal = p1PersItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0) * mult;
  const p2PersTotal = p2PersItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0) * mult;

  const { p1Lcl, p2Lcl } = normalizePartnerLclFlows(split.p1Lcl || 0, split.p2Lcl || 0, lclTotal, mult);
  const p1Rev = Math.max(0, split.p1Rev || 0) * mult;
  const p2Rev = Math.max(0, split.p2Rev || 0) * mult;
  const isDirectLoan = loan.method === 'direct' && (Number(loan.monthlyPayment) || 0) > 0;
  const directLoanVal = isDirectLoan ? (Number(loan.monthlyPayment) || 0) * mult : 0;

  const p1LoanVal = isDirectLoan && split.isP1Borrower ? directLoanVal : 0;
  const p2LoanVal = isDirectLoan && !split.isP1Borrower ? directLoanVal : 0;

  const nodes = [];
  const links = [];

  const p1Value = p1Lcl + p1Rev + p1LoanVal + p1PersTotal;
  const p2Value = p2Lcl + p2Rev + p2LoanVal + p2PersTotal;
  const totalValue = p1Value + p2Value;

  if (p1Value > 0) {
    nodes.push({ id: 'p1', col: 0, label: p1.name || 'Partenaire 1', color: p1.color || '#0ea5e9', value: p1Value });
  }
  if (p2Value > 0) {
    nodes.push({ id: 'p2', col: 0, label: p2.name || 'Partenaire 2', color: p2.color || '#8b5cf6', value: p2Value });
  }

  if (lclTotal > 0) {
    nodes.push({ id: 'acct-lcl', col: 1, label: 'Compte Joint LCL', sublabel: 'Maison & Charges Fixes', color: '#0ea5e9', value: lclTotal * mult });
  }
  if (revTotal > 0) {
    nodes.push({ id: 'acct-rev', col: 1, label: 'Compte Revolut', sublabel: 'Vie Courante', color: '#8b5cf6', value: revTotal * mult });
  }
  if (directLoanVal > 0) {
    nodes.push({ id: 'acct-loan', col: 1, label: 'Prêt Familial', sublabel: 'Virement Direct', color: '#f59e0b', value: directLoanVal });
  }
  if (p1PersTotal > 0) {
    nodes.push({ id: 'acct-pers-p1', col: 1, label: `Perso ${p1.name || 'P1'}`, sublabel: 'Autres Dépenses', color: '#06b6d4', value: p1PersTotal });
  }
  if (p2PersTotal > 0) {
    nodes.push({ id: 'acct-pers-p2', col: 1, label: `Perso ${p2.name || 'P2'}`, sublabel: 'Autres Dépenses', color: '#ec4899', value: p2PersTotal });
  }

  if (p1Lcl > 0) links.push({ source: 'p1', target: 'acct-lcl', value: p1Lcl });
  if (p2Lcl > 0) links.push({ source: 'p2', target: 'acct-lcl', value: p2Lcl });
  if (p1Rev > 0) links.push({ source: 'p1', target: 'acct-rev', value: p1Rev });
  if (p2Rev > 0) links.push({ source: 'p2', target: 'acct-rev', value: p2Rev });
  if (p1LoanVal > 0) links.push({ source: 'p1', target: 'acct-loan', value: p1LoanVal });
  if (p2LoanVal > 0) links.push({ source: 'p2', target: 'acct-loan', value: p2LoanVal });
  if (p1PersTotal > 0) links.push({ source: 'p1', target: 'acct-pers-p1', value: p1PersTotal });
  if (p2PersTotal > 0) links.push({ source: 'p2', target: 'acct-pers-p2', value: p2PersTotal });

  lclItems.forEach((it, idx) => {
    const val = (Number(it.amount) || 0) * mult;
    const cat = LCL_CATEGORY_META[it.category] || LCL_CATEGORY_META.credit;
    const nodeId = `exp-lcl-${it.id || idx}`;
    nodes.push({
      id: nodeId,
      col: 2,
      label: it.label || 'Charge LCL',
      icon: cat.icon,
      group: 'LCL',
      color: cat.palette[idx % cat.palette.length],
      value: val
    });
    links.push({ source: 'acct-lcl', target: nodeId, value: val });
  });

  revEnvelopes.forEach((env, idx) => {
    const val = (Number(env.budget) || 0) * mult;
    const nodeId = `exp-rev-${env.id || idx}`;
    nodes.push({
      id: nodeId,
      col: 2,
      label: env.name || 'Enveloppe Revolut',
      icon: env.icon || '📁',
      group: 'Revolut',
      color: env.color || REVOLUT_FALLBACK_PALETTE[idx % REVOLUT_FALLBACK_PALETTE.length],
      value: val
    });
    links.push({ source: 'acct-rev', target: nodeId, value: val });
  });

  if (directLoanVal > 0) {
    const nodeId = 'exp-loan-direct';
    nodes.push({
      id: nodeId,
      col: 2,
      label: 'Équilibrage Prêt Familial',
      icon: '🤝',
      group: 'Prêt',
      color: '#f59e0b',
      value: directLoanVal
    });
    links.push({ source: 'acct-loan', target: nodeId, value: directLoanVal });
  }

  p1PersItems.forEach((pe, idx) => {
    const val = (Number(pe.amount) || 0) * mult;
    const nodeId = `exp-pers-p1-${pe.id || idx}`;
    nodes.push({
      id: nodeId,
      col: 2,
      label: `${pe.label || 'Dépense perso'} (${p1.initials || p1.name || 'P1'})`,
      icon: PERSONAL_CATEGORY_ICONS[pe.category] || '📦',
      group: `Perso ${p1.name || 'P1'}`,
      color: '#06b6d4',
      value: val
    });
    links.push({ source: 'acct-pers-p1', target: nodeId, value: val });
  });

  p2PersItems.forEach((pe, idx) => {
    const val = (Number(pe.amount) || 0) * mult;
    const nodeId = `exp-pers-p2-${pe.id || idx}`;
    nodes.push({
      id: nodeId,
      col: 2,
      label: `${pe.label || 'Dépense perso'} (${p2.initials || p2.name || 'P2'})`,
      icon: PERSONAL_CATEGORY_ICONS[pe.category] || '📦',
      group: `Perso ${p2.name || 'P2'}`,
      color: '#ec4899',
      value: val
    });
    links.push({ source: 'acct-pers-p2', target: nodeId, value: val });
  });

  return { period, includePersonal, mult, totalValue, nodes, links };
}

/**
 * Resolve non-overlapping Y positions for right-hand labels
 * @param {Array} colNodes
 * @param {number} minGap
 * @param {number} minY
 * @param {number} maxY
 */
function resolveLabelPositions(colNodes, minGap = 20, minY = 20, maxY = 1000) {
  const items = colNodes.map(n => ({ node: n, labelY: n.y + n.h / 2 }));
  for (let i = 1; i < items.length; i++) {
    if (items[i].labelY - items[i - 1].labelY < minGap) {
      items[i].labelY = items[i - 1].labelY + minGap;
    }
  }
  if (items.length > 0 && items[items.length - 1].labelY > maxY) {
    items[items.length - 1].labelY = maxY;
    for (let i = items.length - 2; i >= 0; i--) {
      if (items[i + 1].labelY - items[i].labelY < minGap) {
        items[i].labelY = items[i + 1].labelY - minGap;
      }
    }
  }
  if (items.length > 0 && items[0].labelY < minY) {
    const shift = minY - items[0].labelY;
    items.forEach(it => { it.labelY += shift; });
  }
  items.forEach(it => { it.node.labelY = it.labelY; });
}

/**
 * Position a column of nodes vertically using shared pixel-per-euro scale
 */
function layoutColumnNodes(colNodes, x, nodeWidth, pxPerEuro, gap, startY) {
  let curY = startY;
  const totalHeight = colNodes.reduce((s, n) => s + n.value * pxPerEuro, 0) + Math.max(0, colNodes.length - 1) * gap;
  return {
    totalHeight,
    place: (offsetY) => {
      curY = offsetY;
      colNodes.forEach(n => {
        n.x = x;
        n.w = nodeWidth;
        n.y = curY;
        n.h = Math.max(2, n.value * pxPerEuro);
        n.outCursor = n.y;
        n.inCursor = n.y;
        n.labelY = n.y + n.h / 2;
        curY += n.h + gap;
      });
    }
  };
}

/**
 * Compute geometric node coordinates and cubic-bezier ribbon paths
 * @param {Object} model
 * @param {{ width?: number }} opts
 * @returns {Object}
 */
export function computeSankeyLayout(model, opts = {}) {
  const width = opts.width || 1120;
  const paddingTop = 48;
  const paddingBottom = 36;
  const nodeWidth = 18;
  const colX = [170, 445, 700];

  if (!model || model.totalValue <= 0 || !model.nodes.length) {
    return { width, height: 320, nodes: [], links: [], totalValue: 0 };
  }

  const cols = [0, 1, 2].map(c => model.nodes.filter(n => n.col === c));
  const gaps = [38, 54, 16];
  const rightCount = cols[2].length;
  const flowHeight = Math.max(330, rightCount * 20);
  const pxPerEuro = flowHeight / model.totalValue;

  const colMeasurements = cols.map((cn, idx) =>
    layoutColumnNodes(cn, colX[idx], nodeWidth, pxPerEuro, gaps[idx], paddingTop)
  );
  const maxColHeight = Math.max(...colMeasurements.map(m => m.totalHeight));
  const height = Math.ceil(paddingTop + maxColHeight + paddingBottom);

  cols.forEach((cn, idx) => {
    const startY = paddingTop + (maxColHeight - colMeasurements[idx].totalHeight) / 2;
    colMeasurements[idx].place(startY);
  });

  resolveLabelPositions(cols[2], 21, 18, height - 14);

  const nodeMap = new Map(model.nodes.map(n => [n.id, n]));
  const positionedLinks = model.links
    .filter(l => l.value > 0 && nodeMap.has(l.source) && nodeMap.has(l.target))
    .map((l, idx) => {
      const src = nodeMap.get(l.source);
      const tgt = nodeMap.get(l.target);
      const thickness = Math.max(1.5, l.value * pxPerEuro);

      const y0Top = src.outCursor;
      const y0Bot = y0Top + thickness;
      src.outCursor = y0Bot;

      const y1Top = tgt.inCursor;
      const y1Bot = y1Top + thickness;
      tgt.inCursor = y1Bot;

      const x0 = src.x + src.w;
      const x1 = tgt.x;
      const mx = (x0 + x1) / 2;
      const path = `M ${x0.toFixed(1)},${y0Top.toFixed(1)} C ${mx.toFixed(1)},${y0Top.toFixed(1)} ${mx.toFixed(1)},${y1Top.toFixed(1)} ${x1.toFixed(1)},${y1Top.toFixed(1)} L ${x1.toFixed(1)},${y1Bot.toFixed(1)} C ${mx.toFixed(1)},${y1Bot.toFixed(1)} ${mx.toFixed(1)},${y0Bot.toFixed(1)} ${x0.toFixed(1)},${y0Bot.toFixed(1)} Z`;

      return {
        id: `sankey-link-${idx}`,
        sourceNode: src,
        targetNode: tgt,
        value: l.value,
        pct: model.totalValue > 0 ? (l.value / model.totalValue) * 100 : 0,
        path
      };
    });

  return { width, height, nodes: model.nodes, links: positionedLinks, totalValue: model.totalValue };
}

/**
 * Render the interactive Sankey SVG markup
 * @param {Object} model
 * @param {Object} layout
 * @returns {string}
 */
export function renderSankeySvgHtml(model, layout) {
  if (!layout || !layout.nodes.length || layout.totalValue <= 0) {
    return `<div class="sankey-empty">Aucune dépense active à visualiser pour le moment.</div>`;
  }

  const periodSuffix = model.period === 'annual' ? '/ an' : '/ mois';

  const defs = layout.links.map(l => `
    <linearGradient id="grad-${l.id}" gradientUnits="userSpaceOnUse" x1="${l.sourceNode.x + l.sourceNode.w}" y1="0" x2="${l.targetNode.x}" y2="0">
      <stop offset="0%" stop-color="${escapeSvgText(l.sourceNode.color)}" stop-opacity="0.85" />
      <stop offset="100%" stop-color="${escapeSvgText(l.targetNode.color)}" stop-opacity="0.85" />
    </linearGradient>`).join('');

  const linksHtml = layout.links.map(l => {
    const tooltip = `${l.sourceNode.label} → ${l.targetNode.label} : ${formatCurrency(l.value)} ${periodSuffix} (${l.pct.toFixed(1)}%)`;
    return `<path class="sankey-link" d="${l.path}" fill="url(#grad-${l.id})" data-source="${escapeSvgText(l.sourceNode.id)}" data-target="${escapeSvgText(l.targetNode.id)}" data-tooltip="${escapeSvgText(tooltip)}"><title>${escapeSvgText(tooltip)}</title></path>`;
  }).join('');

  const nodesHtml = layout.nodes.map(n => renderNodeSvg(n, layout.totalValue, periodSuffix)).join('');

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" width="100%" style="display:block;width:100%;height:auto;aspect-ratio:${layout.width}/${layout.height};overflow:visible;" class="sankey-svg" role="img" aria-label="Diagramme de Sankey des dépenses du foyer">
      <defs>${defs}</defs>
      <g class="sankey-links-layer">${linksHtml}</g>
      <g class="sankey-nodes-layer">${nodesHtml}</g>
    </svg>`;
}

function renderNodeSvg(n, totalValue, periodSuffix) {
  const pct = totalValue > 0 ? ((n.value / totalValue) * 100).toFixed(1) : '0.0';
  const amountStr = formatCurrency(n.value);
  const tooltip = `${n.label} : ${amountStr} ${periodSuffix} (${pct}%)`;
  const rectHtml = `<rect class="sankey-node-rect" x="${n.x}" y="${n.y.toFixed(1)}" width="${n.w}" height="${n.h.toFixed(1)}" rx="4" fill="${escapeSvgText(n.color)}" />`;

  let labelHtml = '';
  if (n.col === 0) {
    const lx = n.x - 10;
    const cy = n.y + n.h / 2;
    labelHtml = `
      <text x="${lx}" y="${(cy - 6).toFixed(1)}" text-anchor="end" fill="#f8fafc" class="sankey-label-title">${escapeSvgText(n.label)}</text>
      <text x="${lx}" y="${(cy + 10).toFixed(1)}" text-anchor="end" fill="#cbd5e1" class="sankey-label-value">${escapeSvgText(amountStr)} <tspan fill="#94a3b8" class="sankey-label-pct">(${pct}%)</tspan></text>`;
  } else if (n.col === 1) {
    const cx = n.x + n.w / 2;
    const ly = n.y - 10;
    labelHtml = `
      <text x="${cx}" y="${(ly - 13).toFixed(1)}" text-anchor="middle" fill="#f8fafc" class="sankey-label-title">${escapeSvgText(n.label)}</text>
      <text x="${cx}" y="${ly.toFixed(1)}" text-anchor="middle" fill="#cbd5e1" class="sankey-label-value">${escapeSvgText(amountStr)} <tspan fill="#94a3b8" class="sankey-label-pct">(${pct}%)</tspan></text>`;
  } else {
    const lx = n.x + n.w + 12;
    const ly = n.labelY;
    const cy = n.y + n.h / 2;
    const leader = Math.abs(ly - cy) > 4
      ? `<line x1="${n.x + n.w}" y1="${cy.toFixed(1)}" x2="${lx - 4}" y2="${ly.toFixed(1)}" stroke="${escapeSvgText(n.color)}" stroke-opacity="0.4" stroke-width="1" />`
      : '';
    const displayTitle = `${n.icon ? n.icon + ' ' : ''}${truncateLabel(n.label, 34)}`;
    labelHtml = `
      ${leader}
      <text x="${lx}" y="${(ly + 4).toFixed(1)}" text-anchor="start" fill="#e2e8f0" class="sankey-label-item">
        <tspan fill="#e2e8f0" class="sankey-item-name">${escapeSvgText(displayTitle)}</tspan>
        <tspan fill="#f8fafc" class="sankey-item-val"> • ${escapeSvgText(amountStr)}</tspan>
        <tspan fill="#94a3b8" class="sankey-label-pct"> (${pct}%)</tspan>
      </text>`;
  }

  return `<g class="sankey-node" data-id="${escapeSvgText(n.id)}" data-tooltip="${escapeSvgText(tooltip)}">${rectHtml}${labelHtml}<title>${escapeSvgText(tooltip)}</title></g>`;
}
