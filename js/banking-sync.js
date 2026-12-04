/**
 * DuoBudget • JSON Data Portability & Open Banking (DSP2) Handlers
 * Handles state backup import/export/reset and banking API sync bindings.
 */

import { DEFAULT_STATE } from './state.js';

/**
 * Binds JSON export, import, and factory reset button handlers.
 * @param {{ getState: () => object, setState: (next: object) => void, saveStateImmediate: () => void, renderAll: () => void }} ctx
 */
export function bindDataTransferHandlers(ctx) {
  const { getState, setState, saveStateImmediate, renderAll } = ctx;

  const exportJsonHandler = () => {
    const appState = getState();
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(appState, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute(
      'download',
      `DuoBudget_${appState.profiles[0].name}_${appState.profiles[1].name}_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
  };

  document.getElementById('btn-export-data')?.addEventListener('click', exportJsonHandler);
  document.getElementById('btn-export-json')?.addEventListener('click', exportJsonHandler);

  document.getElementById('import-json-file')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (imported.profiles && imported.simulator && imported.lclItems && imported.revolutEnvelopes) {
          setState(imported);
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

  document.getElementById('btn-reset-all-data')?.addEventListener('click', () => {
    if (confirm('Attention : réinitialiser toutes les données aux valeurs par défaut pour Axel et Ariane ?')) {
      setState(JSON.parse(JSON.stringify(DEFAULT_STATE)));
      saveStateImmediate();
      renderAll();
      alert('Application réinitialisée avec succès !');
    }
  });
}

/**
 * Initiates OAuth link flow for a given Open Banking institution.
 * @param {'lcl'|'revolut'} institution Institution identifier.
 */
async function connectBankInstitution(institution) {
  try {
    const res = await fetch('api.php?action=banking_connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ institution })
    });
    const data = await res.json();
    if (data.success && data.link) {
      window.location.href = data.link;
    } else {
      alert('Erreur connexion ' + institution.toUpperCase() + ' : ' + (data.error || 'Lien indisponible'));
    }
  } catch (err) {
    alert('Erreur réseau: ' + err.message);
  }
}

/**
 * Binds DSP2 Open Banking configuration, OAuth links, manual sync, and demo banking mode.
 * @param {{ getState: () => object, saveStateImmediate: () => void, renderAll: () => void }} ctx
 */
export function bindBankingHandlers(ctx) {
  const { getState, saveStateImmediate, renderAll } = ctx;
  const modalBanking = document.getElementById('banking-modal');

  document.getElementById('btn-open-banking-config')?.addEventListener('click', () => {
    const appState = getState();
    const secretIdInput = document.getElementById('banking-secret-id');
    const secretKeyInput = document.getElementById('banking-secret-key');
    if (secretIdInput) secretIdInput.value = appState.banking?.secret_id || '';
    if (secretKeyInput) secretKeyInput.value = appState.banking?.secret_key || '';
    if (modalBanking) modalBanking.style.display = 'flex';
  });

  ['btn-close-banking-modal', 'btn-cancel-banking-modal'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', () => {
      if (modalBanking) modalBanking.style.display = 'none';
    });
  });

  document.getElementById('banking-config-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const appState = getState();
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

  document.getElementById('btn-connect-lcl')?.addEventListener('click', () => connectBankInstitution('lcl'));
  document.getElementById('btn-connect-revolut')?.addEventListener('click', () => connectBankInstitution('revolut'));

  const btnTriggerSync = document.getElementById('btn-trigger-bank-sync');
  if (btnTriggerSync) {
    btnTriggerSync.addEventListener('click', async () => {
      btnTriggerSync.disabled = true;
      btnTriggerSync.textContent = '⟳ Synchronisation en cours...';
      try {
        const res = await fetch('api.php?action=banking_sync', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          const appState = getState();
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

  document.getElementById('btn-banking-demo-mode')?.addEventListener('click', () => {
    const appState = getState();
    const nowStamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    if (!appState.banking) appState.banking = {};
    appState.banking.accounts = [
      { id: 'sim_acc_lcl_01', name: 'Compte Courant LCL', institution: 'lcl', institution_id: 'LCL_FR_CL42', status: 'connected', last_balance: 1450.20, last_sync: nowStamp },
      { id: 'sim_acc_rev_02', name: 'Carte Commune Revolut', institution: 'revolut', institution_id: 'REVOLUT_REVOFR22', status: 'connected', last_balance: 620.40, last_sync: nowStamp }
    ];
    appState.banking.last_global_sync = nowStamp;
    saveStateImmediate();
    if (modalBanking) modalBanking.style.display = 'none';
    renderAll();
    alert('Mode Démo activé : Les comptes LCL (1 450,20 €) et Revolut (620,40 €) sont maintenant connectés et synchronisés !');
  });
}
