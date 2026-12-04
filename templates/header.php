<?php
/** @var array $state */
/** @var array $budgets */
/** @var bool $isDemoMode */
use Tunasse\Utils\Format;
$p1 = $state['profiles'][0] ?? ['id' => 'p1', 'name' => 'Axel', 'initials' => 'AX', 'color' => '#0ea5e9'];
$p2 = $state['profiles'][1] ?? ['id' => 'p2', 'name' => 'Ariane', 'initials' => 'AR', 'color' => '#8b5cf6'];
$activeProfileId = (string)($state['activeProfileId'] ?? $p1['id']);
$activeProfile = null;
foreach ($state['profiles'] ?? [$p1, $p2] as $prof) {
    if (($prof['id'] ?? '') === $activeProfileId) {
        $activeProfile = $prof;
        break;
    }
}
$hubUrl = Format::hubUrl();
$isDemo = !empty($isDemoMode);
$authMsgCode = (string)($_GET['auth_msg'] ?? '');
$authFlashMap = [
    'unlocked' => ['ok', 'Appareil autorisé et déverrouillé pour votre Foyer Privé !'],
    'paired' => ['ok', 'Appareil appairé avec succès ! Bienvenue sur votre Foyer Privé.'],
    'demo_reset' => ['info', 'Les données de démonstration ont été réinitialisées.'],
    'pin_error' => ['err', 'Code PIN maître incorrect. Veuillez réessayer.'],
    'pair_invalid' => ['err', "Ce QR Code ou lien d'appairage est invalide ou a expiré."],
];
$authFlash = $authFlashMap[$authMsgCode] ?? null;
?>
    <?php if ($isDemo): ?>
      <!-- DEMO MODE BANNER (Isolated from real household data, Domus pattern) -->
      <div class="demo-mode-banner" id="demo-mode-banner">
        <div class="demo-banner-info">
          <span class="demo-banner-icon" aria-hidden="true">🎭</span>
          <span><strong>Mode Démonstration</strong> — Environnement fictif isolé (aucune donnée privée exposée).</span>
        </div>
        <div class="demo-banner-actions">
          <a href="index.php?action=reset_demo" class="btn btn-secondary btn-sm" id="btn-reset-demo" title="Réinitialiser les données de démo">↺ Réinitialiser la démo</a>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-master-unlock" onclick="if(window.openMasterUnlockModal)window.openMasterUnlockModal()">🔑 Déverrouiller mon foyer</button>
        </div>
      </div>
    <?php endif; ?>

    <?php if ($authFlash !== null): ?>
      <div class="auth-flash-banner auth-flash-<?= htmlspecialchars($authFlash[0]) ?>" id="auth-flash-banner">
        <span><?= htmlspecialchars($authFlash[1]) ?></span>
        <a href="index.php" class="auth-flash-close" aria-label="Fermer">&times;</a>
      </div>
    <?php endif; ?>

    <!-- APP HEADER -->
    <header class="app-header">
      <div class="brand-area">
        <div class="brand-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
          </svg>
        </div>
        <div>
          <h1 class="brand-title">DuoBudget</h1>
          <div class="header-profiles-strip" id="header-profiles-display">
            <span class="header-couple-names"><?= htmlspecialchars($p1['name']) ?> & <?= htmlspecialchars($p2['name']) ?></span>
          </div>
        </div>
      </div>

      <nav class="nav-tabs" role="tablist">
        <button class="nav-tab active" data-tab="dashboard" id="tab-btn-dashboard" role="tab" aria-selected="true">
          <span class="tab-text">Vue d'ensemble</span>
        </button>
        <button class="nav-tab" data-tab="simulator" id="tab-btn-simulator" role="tab" aria-selected="false">
          <span class="tab-text">Simulateur Prêt</span>
        </button>
        <button class="nav-tab" data-tab="lcl" id="tab-btn-lcl" role="tab" aria-selected="false">
          <span class="tab-text">Compte LCL</span>
        </button>
        <button class="nav-tab" data-tab="revolut" id="tab-btn-revolut" role="tab" aria-selected="false">
          <span class="tab-text">Compte Revolut</span>
        </button>
        <button class="nav-tab" data-tab="travaux" id="tab-btn-travaux" role="tab" aria-selected="false">
          <span class="tab-text">Enveloppe Travaux</span>
        </button>
        <button class="nav-tab" data-tab="profiles" id="tab-btn-profiles" role="tab" aria-selected="false">
          <span class="tab-text">Profils</span>
        </button>
      </nav>

      <div class="header-actions">
        <!-- Compact Domus-style Account Switcher -->
        <div class="header-account-pill" id="header-account-switcher" title="Compte actif (cliquer pour changer)">
          <span class="account-pill-avatar" id="header-account-avatar" style="background:<?= htmlspecialchars($activeProfile['color'] ?? '#64748b') ?>;">
            <?= htmlspecialchars($activeProfile['initials'] ?? '👤') ?>
          </span>
          <select id="header-active-profile-select" class="account-pill-select" aria-label="Compte actif">
            <option value="<?= htmlspecialchars($p1['id'] ?? 'p1') ?>" <?= $activeProfileId === ($p1['id'] ?? 'p1') ? 'selected' : '' ?>><?= htmlspecialchars($p1['name'] ?? 'Axel') ?></option>
            <option value="<?= htmlspecialchars($p2['id'] ?? 'p2') ?>" <?= $activeProfileId === ($p2['id'] ?? 'p2') ? 'selected' : '' ?>><?= htmlspecialchars($p2['name'] ?? 'Ariane') ?></option>
            <option value="" <?= $activeProfileId === '' ? 'selected' : '' ?>>Invité</option>
          </select>
          <svg class="account-pill-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>

        <a href="<?= htmlspecialchars($hubUrl) ?>" class="btn btn-secondary btn-sm btn-hub" id="btn-hub-link" title="Rejoindre le Hub central des services" target="_blank" rel="noopener noreferrer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="7" height="7"></rect>
            <rect x="14" y="3" width="7" height="7"></rect>
            <rect x="14" y="14" width="7" height="7"></rect>
            <rect x="3" y="14" width="7" height="7"></rect>
          </svg>
          <span>Hub</span>
        </a>
        <a href="api.php?action=export_json" class="btn btn-secondary btn-sm" id="btn-export-data" title="Sauvegarder les données en JSON">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Export
        </a>
      </div>
    </header>
