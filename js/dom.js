/**
 * DuoBudget • Shared Safe DOM Helpers & Formatting Mappings
 * Provides XSS-safe DOM node builders and select option populators without raw innerHTML.
 */

import { formatCurrency } from './utils.js';

/** Icon lookup table for personal expense categories. */
export const PERSONAL_CAT_ICONS = {
  'Télécoms & Abos': '📱',
  'Transport & Auto': '🚗',
  'Santé & Mutuelle': '🏥',
  'Sport & Loisirs': '🏋️',
  'Achats & Perso': '🛍️',
  'Épargne & Impôts': '🏦',
  'Autres': '📦'
};

/**
 * Safely set textContent on a DOM element matching id if present.
 * @param {string} id
 * @param {string|number} value
 */
export function setElText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/**
 * Create a DOM element with attributes and safe text/Element children.
 * @param {string} tag
 * @param {Record<string, string|number>} [attrs]
 * @param {Array<Node|string|boolean|null>} [children]
 * @returns {HTMLElement}
 */
export function createDomEl(tag, attrs = {}, children = []) {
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

/**
 * Populate a <select> element cleanly using Option DOM nodes.
 * @param {HTMLSelectElement|null} selectEl
 * @param {Array<{value: string|number, label: string, selected?: boolean}>} options
 * @param {string|number|null} [selectedValue]
 */
export function populateSelectOptions(selectEl, options, selectedValue = null) {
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

/**
 * Build a styled variance badge span for renovation lot remaining balance.
 * @param {number} remaining
 * @param {number} allocatedBudget
 * @returns {HTMLSpanElement}
 */
export function createLotRemainingNode(remaining, allocatedBudget) {
  if (remaining < 0) {
    return createDomEl('span', { className: 'font-mono text-rose', style: 'font-weight:700;' }, [`-${formatCurrency(Math.abs(remaining))}`]);
  }
  if (remaining === 0 && allocatedBudget > 0) {
    return createDomEl('span', { className: 'font-mono text-dim' }, ['0,00 € (100%)']);
  }
  return createDomEl('span', { className: 'font-mono text-emerald', style: 'font-weight:700;' }, [`+${formatCurrency(remaining)}`]);
}

/**
 * Build a styled status badge span for account transfer equilibrium variance.
 * @param {number} diff
 * @returns {HTMLSpanElement}
 */
export function createDiffBadgeNode(diff) {
  const rounded = Math.round(diff * 100) / 100;
  if (Math.abs(rounded) < 0.01) {
    return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(16,185,129,0.15); color:#34d399;' }, ['0,00 € (Équilibré)']);
  }
  if (rounded > 0) {
    return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(56,189,248,0.15); color:#38bdf8;' }, [`+${formatCurrency(rounded)} (Excédent)`]);
  }
  return createDomEl('span', { className: 'badge-tag', style: 'background:rgba(244,63,94,0.15); color:#fb7185;' }, [`-${formatCurrency(Math.abs(rounded))} (Déficit)`]);
}

/**
 * Safely parse and mount trusted SVG markup via DOMParser (image/svg+xml).
 * @param {HTMLElement|null} container
 * @param {string} svgMarkup
 */
export function renderSvgMarkupSafe(container, svgMarkup) {
  if (!container) return;
  const trimmed = String(svgMarkup || '').trim();
  if (!trimmed.startsWith('<svg')) {
    const tmp = createDomEl('div', { className: 'sankey-empty' }, [
      trimmed.replace(/<[^>]+>/g, '').trim() || 'Aucune donnée à afficher.'
    ]);
    container.replaceChildren(tmp);
    return;
  }
  const normalizedSvg = /\bxmlns\s*=/.test(trimmed)
    ? trimmed
    : trimmed.replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(normalizedSvg, 'image/svg+xml');
    if (
      doc &&
      doc.documentElement &&
      doc.documentElement.namespaceURI === 'http://www.w3.org/2000/svg' &&
      !doc.querySelector('parsererror')
    ) {
      container.replaceChildren(document.importNode(doc.documentElement, true));
      return;
    }
  }
  container.textContent = '';
}
