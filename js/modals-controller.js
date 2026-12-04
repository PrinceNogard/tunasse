/**
 * DuoBudget • Modal Dialog Controllers
 * Manages Expense, Travaux, Revolut Envelope, LCL Item, and Travaux Lot modals.
 */

import { formatCurrency } from './utils.js';
import { DEFAULT_STATE } from './state.js';
import { populateSelectOptions } from './dom.js';
import { populateTravauxModal } from './travaux-view.js';

/**
 * Sets a single element's text content when present in the DOM.
 * @param {string} id DOM element identifier.
 * @param {string} text Text string to assign.
 */
function setLabelText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

/**
 * Attaches click handlers on close/cancel button IDs to hide a modal element.
 * @param {HTMLElement|null} modalEl Target modal overlay container.
 * @param {string[]} buttonIds Close and cancel button IDs.
 */
function bindModalCloseButtons(modalEl, buttonIds) {
  if (!modalEl) return;
  for (const id of buttonIds) {
    document.getElementById(id)?.addEventListener('click', () => {
      modalEl.style.display = 'none';
    });
  }
}

/**
 * Reads both partner advance fields from the Travaux modal form.
 * @returns {{ axel: number, ariane: number, total: number }} Parsed amounts.
 */
function readTravauxAdvanceInputs() {
  const axel = parseFloat(document.getElementById('modal-trv-axel')?.value) || 0;
  const ariane = parseFloat(document.getElementById('modal-trv-ariane')?.value) || 0;
  return { axel, ariane, total: axel + ariane };
}

/**
 * Creates modal openers and binds all 5 modal form/button handlers.
 * @param {{ getState: () => object, saveStateImmediate: () => void, renderAll: () => void }} ctx App state callbacks.
 * @returns {{ openExpenseModal: Function, openTravauxModal: Function, openLotModal: Function, bindModalHandlers: Function }}
 */
export function createModalControllers(ctx) {
  const { getState, saveStateImmediate, renderAll } = ctx;

  const expenseModal = document.getElementById('expense-modal');
  const expenseForm = document.getElementById('expense-form');
  const travauxModal = document.getElementById('travaux-modal');
  const travauxForm = document.getElementById('travaux-form');
  const revCatModal = document.getElementById('revolut-cat-modal');
  const revCatForm = document.getElementById('revolut-cat-form');
  const lclModal = document.getElementById('lcl-item-modal');
  const lclForm = document.getElementById('lcl-item-form');
  const lotModal = document.getElementById('travaux-lot-modal');
  const lotForm = document.getElementById('travaux-lot-form');

  /** Opens the quick expense modal pre-selected for a given account. */
  function openExpenseModal(defaultAccount = 'Revolut') {
    if (!expenseModal || !expenseForm) return;
    expenseForm.reset();
    document.getElementById('modal-expense-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('modal-expense-account').value = defaultAccount;

    const appState = getState();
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

  /** Opens the Travaux item modal for creation, editing, or adding a subtask. */
  function openTravauxModal(item = null, parentId = null) {
    if (!travauxModal || !travauxForm) return;
    travauxForm.reset();
    const appState = getState();
    const p1 = appState.profiles[0];
    const p2 = appState.profiles[1];

    setLabelText('modal-trv-axel-label', `Avance ${p1.name} (€)`);
    setLabelText('modal-trv-ariane-label', `Avance ${p2.name} (€)`);
    setLabelText('btn-split-100-axel', `100% ${p1.name}`);
    setLabelText('btn-split-100-ariane', `100% ${p2.name}`);

    const lotSelect = document.getElementById('modal-trv-lot');
    if (lotSelect) {
      const lots = appState.travauxFund?.lots || DEFAULT_STATE.travauxFund.lots;
      populateSelectOptions(
        lotSelect,
        lots.map(l => ({ value: l.id, label: `${l.icon || '🔨'} ${l.name} (${formatCurrency(l.allocatedBudget)})` }))
      );
    }

    populateTravauxModal(
      appState,
      item,
      parentId,
      document.getElementById('travaux-modal-title'),
      lotSelect,
      document.getElementById('modal-trv-parent')
    );
    travauxModal.style.display = 'flex';
  }

  /** Opens the Travaux Lot modal for creation or editing. */
  function openLotModal(lot = null) {
    if (!lotModal || !lotForm) return;
    lotForm.reset();
    setLabelText('travaux-lot-modal-title', lot ? 'Modifier le lot de travaux' : 'Nouveau lot de travaux');
    document.getElementById('modal-lot-id').value = lot ? lot.id : '';
    document.getElementById('modal-lot-name').value = lot ? (lot.name || '') : '';
    document.getElementById('modal-lot-budget').value = lot ? (lot.allocatedBudget || 0) : '2000';
    document.getElementById('modal-lot-status').value = lot ? (lot.status || 'ongoing') : 'ongoing';
    document.getElementById('modal-lot-icon').value = lot ? (lot.icon || '🔨') : '🔨';
    document.getElementById('modal-lot-notes').value = lot ? (lot.notes || '') : '';
    lotModal.style.display = 'flex';
  }

  /** Binds open/close/submit handlers across all modals. */
  function bindModalHandlers() {
    document.getElementById('btn-quick-expense-banner')?.addEventListener('click', () => openExpenseModal());
    document.getElementById('btn-quick-expense')?.addEventListener('click', () => openExpenseModal());
    document.getElementById('btn-add-revolut-expense')?.addEventListener('click', () => openExpenseModal('Revolut'));
    bindModalCloseButtons(expenseModal, ['btn-close-modal', 'btn-cancel-modal']);

    expenseForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      getState().expenses.unshift({
        id: 'exp-' + Date.now(),
        desc: document.getElementById('modal-expense-desc').value.trim(),
        amount: parseFloat(document.getElementById('modal-expense-amount').value) || 0,
        date: document.getElementById('modal-expense-date').value,
        account: document.getElementById('modal-expense-account').value,
        category: document.getElementById('modal-expense-cat').value,
        payer: document.getElementById('modal-expense-payer').value
      });
      saveStateImmediate();
      if (expenseModal) expenseModal.style.display = 'none';
      renderAll();
    });

    document.getElementById('btn-open-travaux-modal')?.addEventListener('click', () => openTravauxModal());
    document.getElementById('btn-add-travaux-row')?.addEventListener('click', () => openTravauxModal());
    bindModalCloseButtons(travauxModal, ['btn-close-travaux-modal', 'btn-cancel-travaux-modal']);

    document.getElementById('btn-split-50-trv')?.addEventListener('click', () => {
      let { total } = readTravauxAdvanceInputs();
      if (total === 0) {
        total = parseFloat(prompt('Montant total de la dépense travaux à diviser 50/50 (€) :', '1000')) || 0;
      }
      const half = (total / 2).toFixed(2);
      document.getElementById('modal-trv-axel').value = half;
      document.getElementById('modal-trv-ariane').value = half;
    });

    const assign100PercentTo = (partner) => {
      const { total } = readTravauxAdvanceInputs();
      document.getElementById('modal-trv-axel').value = partner === 'axel' ? total.toFixed(2) : '0.00';
      document.getElementById('modal-trv-ariane').value = partner === 'ariane' ? total.toFixed(2) : '0.00';
    };
    document.getElementById('btn-split-100-axel')?.addEventListener('click', () => assign100PercentTo('axel'));
    document.getElementById('btn-split-100-ariane')?.addEventListener('click', () => assign100PercentTo('ariane'));

    travauxForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const appState = getState();
      if (!appState.travauxFund) {
        appState.travauxFund = JSON.parse(JSON.stringify(DEFAULT_STATE.travauxFund));
      }
      const trvId = document.getElementById('modal-trv-id').value;
      const payload = {
        reason: document.getElementById('modal-trv-reason').value.trim(),
        lotId: document.getElementById('modal-trv-lot')?.value || '',
        parentId: document.getElementById('modal-trv-parent')?.value || null,
        date: document.getElementById('modal-trv-date').value,
        reimbursed: document.getElementById('modal-trv-reimbursed').value === 'true',
        amountAxel: parseFloat(document.getElementById('modal-trv-axel').value) || 0,
        amountAriane: parseFloat(document.getElementById('modal-trv-ariane').value) || 0,
        notes: document.getElementById('modal-trv-notes').value.trim()
      };
      if (trvId) {
        const target = appState.travauxFund.items.find(x => x.id === trvId);
        if (target) Object.assign(target, payload);
      } else {
        appState.travauxFund.items.push({ id: 'trv-' + Date.now(), ...payload });
      }
      saveStateImmediate();
      if (travauxModal) travauxModal.style.display = 'none';
      renderAll();
    });

    document.getElementById('btn-add-revolut-cat')?.addEventListener('click', () => {
      if (!revCatModal || !revCatForm) return;
      revCatForm.reset();
      document.getElementById('modal-rev-cat-id').value = '';
      document.getElementById('modal-rev-cat-icon').value = '🛒';
      document.getElementById('modal-rev-cat-budget').value = '100';
      revCatModal.style.display = 'flex';
    });
    bindModalCloseButtons(revCatModal, ['btn-close-revolut-cat-modal', 'btn-cancel-revolut-cat-modal']);

    revCatForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('modal-rev-cat-name').value.trim();
      if (!name) return;
      const appState = getState();
      if (!appState.revolutEnvelopes) appState.revolutEnvelopes = [];
      appState.revolutEnvelopes.push({
        id: 'rev-cat-' + Date.now(),
        name,
        budget: parseFloat(document.getElementById('modal-rev-cat-budget').value) || 0,
        icon: document.getElementById('modal-rev-cat-icon').value.trim() || '📁',
        color: '#8b5cf6'
      });
      saveStateImmediate();
      if (revCatModal) revCatModal.style.display = 'none';
      renderAll();
    });

    document.getElementById('btn-add-lcl-item')?.addEventListener('click', () => {
      if (!lclModal || !lclForm) return;
      lclForm.reset();
      setLabelText('lcl-item-modal-title', 'Ajouter un poste LCL');
      document.getElementById('modal-lcl-id').value = '';
      document.getElementById('modal-lcl-amount').value = '50';
      document.getElementById('modal-lcl-category').value = 'credit';
      lclModal.style.display = 'flex';
    });
    bindModalCloseButtons(lclModal, ['btn-close-lcl-modal', 'btn-cancel-lcl-modal']);

    lclForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = document.getElementById('modal-lcl-label').value.trim();
      if (!label) return;
      const appState = getState();
      if (!appState.lclItems) appState.lclItems = [];
      const id = document.getElementById('modal-lcl-id').value;
      const payload = {
        label,
        amount: parseFloat(document.getElementById('modal-lcl-amount').value) || 0,
        category: document.getElementById('modal-lcl-category').value,
        notes: document.getElementById('modal-lcl-notes').value.trim()
      };
      if (id) {
        const existing = appState.lclItems.find(it => it.id === id);
        if (existing) Object.assign(existing, payload);
      } else {
        appState.lclItems.push({ id: 'lcl-' + Date.now(), ...payload, type: 'monthly' });
      }
      saveStateImmediate();
      if (lclModal) lclModal.style.display = 'none';
      renderAll();
    });

    document.getElementById('btn-add-travaux-lot')?.addEventListener('click', () => openLotModal());
    bindModalCloseButtons(lotModal, ['btn-close-lot-modal', 'btn-cancel-lot-modal']);

    lotForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const appState = getState();
      if (!appState.travauxFund.lots) {
        appState.travauxFund.lots = JSON.parse(JSON.stringify(DEFAULT_STATE.travauxFund.lots));
      }
      const lotId = document.getElementById('modal-lot-id').value;
      const payload = {
        name: document.getElementById('modal-lot-name').value.trim(),
        allocatedBudget: parseFloat(document.getElementById('modal-lot-budget').value) || 0,
        status: document.getElementById('modal-lot-status').value,
        icon: document.getElementById('modal-lot-icon').value.trim() || '🔨',
        notes: document.getElementById('modal-lot-notes').value.trim()
      };
      if (lotId) {
        const target = appState.travauxFund.lots.find(l => l.id === lotId);
        if (target) Object.assign(target, payload);
      } else {
        appState.travauxFund.lots.push({ id: 'lot-' + Date.now(), ...payload });
      }
      saveStateImmediate();
      if (lotModal) lotModal.style.display = 'none';
      renderAll();
    });
  }

  return { openExpenseModal, openTravauxModal, openLotModal, bindModalHandlers };
}
