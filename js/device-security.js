/**
 * DuoBudget • Device Authentication & Pairing Security Handlers
 * Manages Master PIN unlock modal, single-use QR/magic pairing links, PIN updates, and device revocation.
 */

/**
 * Bind all UI event listeners for device authorization, QR pairing, Master PIN update, and revocation.
 * @param {Object} handlers
 * @param {Function} [handlers.onDevicesUpdated] Callback invoked after device list changes
 */
export function bindDeviceSecurityHandlers({ onDevicesUpdated } = {}) {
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
      if (typeof onDevicesUpdated === 'function') onDevicesUpdated();
    }
  });
}
