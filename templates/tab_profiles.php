<?php
/** @var array $state */
/** @var array $budgets */
/** @var array $personalSummary */
use Tunasse\Utils\Format;

$profiles = $state['profiles'] ?? [];
$p1 = $profiles[0] ?? ['id' => 'p1', 'name' => 'Axel', 'initials' => 'AX', 'color' => '#0ea5e9', 'income' => 2600];
$p2 = $profiles[1] ?? ['id' => 'p2', 'name' => 'Ariane', 'initials' => 'AR', 'color' => '#8b5cf6', 'income' => 2400];
$activeProfileId = (string)($state['activeProfileId'] ?? $p1['id']);
$activeProfile = null;
foreach ($profiles as $prof) {
    if (($prof['id'] ?? '') === $activeProfileId) {
        $activeProfile = $prof;
        break;
    }
}
$selectedPageId = $activeProfileId !== '' ? $activeProfileId : ($p1['id'] ?? 'p1');
$selectedSum = $personalSummary[$selectedPageId] ?? ['income' => 0.0, 'sharedTotal' => 0.0, 'personalTotal' => 0.0, 'personalAnnual' => 0.0, 'totalOutflow' => 0.0, 'resteAVivre' => 0.0];
?>
      <!-- ================= TAB 5: PROFILES, ACCOUNTS & PERSONAL EXPENSES ================= -->
      <section class="tab-pane" id="pane-profiles">
        <!-- Unified Account Switcher & Sub-page Toolbar (Domus-style, zero redundancy) -->
        <div class="accounts-toolbar glass-card mb-6">
          <div class="profile-subpages-nav" id="profiles-subtabs" role="tablist">
            <?php foreach ($profiles as $idx => $prof): ?>
              <?php
                $profId = (string)($prof['id'] ?? ('p' . ($idx + 1)));
                $isActive = ($activeProfileId === $profId);
                $isViewed = ($selectedPageId === $profId);
              ?>
              <button type="button" class="profile-subtab-btn <?= $isViewed ? 'active' : '' ?>" data-subpage="<?= htmlspecialchars($profId) ?>" id="subtab-btn-p<?= (int)$idx + 1 ?>">
                <span class="subtab-avatar" style="background:<?= htmlspecialchars((string)($prof['color'] ?? '#0ea5e9')) ?>;"><?= htmlspecialchars((string)($prof['initials'] ?? '')) ?></span>
                <span><?= htmlspecialchars((string)($prof['name'] ?? '')) ?></span>
                <?php if ($isActive): ?><span class="subtab-active-dot" title="Compte actif"></span><?php endif; ?>
              </button>
            <?php endforeach; ?>
            <button type="button" class="profile-subtab-btn" data-subpage="household" id="subtab-btn-household">
              <span>⚙️ Foyer &amp; Banque</span>
            </button>
          </div>

          <div class="session-status-bar" id="profile-session-bar">
            <?php if ($activeProfile): ?>
              <span class="session-label">Connecté : <strong><?= htmlspecialchars((string)($activeProfile['name'] ?? '')) ?></strong></span>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-profile-logout">Déconnexion</button>
            <?php else: ?>
              <span class="session-guest-text">Mode Invité :</span>
              <?php foreach ($profiles as $prof): ?>
                <button type="button" class="btn btn-primary btn-sm btn-quick-take-account" data-profile-id="<?= htmlspecialchars((string)($prof['id'] ?? '')) ?>">
                  Je suis <?= htmlspecialchars((string)($prof['name'] ?? '')) ?>
                </button>
              <?php endforeach; ?>
            <?php endif; ?>
          </div>
        </div>

        <!-- PERSONAL PAGE PANEL (1 CLEAN DEDICATED PAGE PER PARTNER) -->
        <div id="profile-personal-page-panel">
          <!-- Single Unified Personal Summary Card -->
          <div class="glass-card personal-summary-card mb-6">
            <div class="personal-summary-head">
              <div style="display:flex; align-items:center; gap:14px;">
                <div class="profile-avatar-large" id="personal-banner-avatar" style="background:<?= htmlspecialchars((string)($p1['color'] ?? '#0ea5e9')) ?>;">
                  <?= htmlspecialchars((string)($p1['initials'] ?? 'AX')) ?>
                </div>
                <div>
                  <h2 class="card-title" id="personal-banner-title">Espace de <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h2>
                  <p class="card-subtitle" id="personal-banner-desc">Vos charges communes, vos autres dépenses personnelles et votre reste à vivre mensuel.</p>
                </div>
              </div>
              <div id="personal-account-action-slot"></div>
            </div>

            <div class="personal-kpi-grid mt-4" id="personal-kpi-grid">
              <div class="personal-kpi-cell">
                <span class="stat-label">Revenu Net Mensuel</span>
                <span class="stat-value" id="personal-kpi-income"><?= Format::currency($selectedSum['income']) ?></span>
                <span class="stat-subtext">Base mensuelle</span>
              </div>
              <div class="personal-kpi-cell">
                <span class="stat-label">Foyer • Compte LCL</span>
                <span class="stat-value text-cyan" id="personal-kpi-shared-lcl"><?= Format::currency($selectedSum['sharedLcl'] ?? 0) ?></span>
                <span class="stat-subtext" id="personal-kpi-lcl-sub">Crédits &amp; charges fixes</span>
              </div>
              <div class="personal-kpi-cell">
                <span class="stat-label">Foyer • Compte Revolut</span>
                <span class="stat-value text-violet" id="personal-kpi-shared-revolut"><?= Format::currency($selectedSum['sharedRevolut'] ?? 0) ?></span>
                <span class="stat-subtext" id="personal-kpi-rev-sub">Vie courante &amp; enveloppes</span>
              </div>
              <div class="personal-kpi-cell">
                <span class="stat-label">Autres Dépenses Perso</span>
                <span class="stat-value text-amber" id="personal-kpi-personal"><?= Format::currency($selectedSum['personalTotal']) ?></span>
                <span class="stat-subtext" id="personal-kpi-annual"><?= Format::currency($selectedSum['personalAnnual']) ?> / an</span>
              </div>
              <div class="personal-kpi-cell">
                <span class="stat-label">Reste à Vivre Net</span>
                <span class="stat-value text-emerald" id="personal-kpi-reste"><?= Format::currency($selectedSum['resteAVivre']) ?></span>
                <span class="stat-subtext" id="personal-kpi-reste-pct">Disponible</span>
              </div>
            </div>

            <div class="travaux-progress-bar-container mt-4">
              <div class="travaux-progress-bar">
                <div class="travaux-bar-segment segment-axel" id="personal-bar-lcl" style="width: 28%;" title="Part Compte LCL"></div>
                <div class="travaux-bar-segment segment-ariane" id="personal-bar-rev" style="width: 17%;" title="Part Compte Revolut"></div>
                <div class="travaux-bar-segment segment-planned" id="personal-bar-perso" style="width: 15%;" title="Autres Dépenses Perso"></div>
                <div class="travaux-bar-segment segment-remaining" id="personal-bar-reste" style="width: 40%;" title="Reste à Vivre Net"></div>
              </div>
              <div class="travaux-progress-legend">
                <span class="legend-chip"><span class="chip-dot dot-cyan"></span> LCL : <strong id="personal-leg-lcl"><?= Format::currency($selectedSum['sharedLcl'] ?? 0) ?></strong></span>
                <span class="legend-chip"><span class="chip-dot dot-violet"></span> Revolut : <strong id="personal-leg-rev"><?= Format::currency($selectedSum['sharedRevolut'] ?? 0) ?></strong></span>
                <span class="legend-chip"><span class="chip-dot dot-amber"></span> Perso : <strong id="personal-leg-perso"><?= Format::currency($selectedSum['personalTotal']) ?></strong></span>
                <span class="legend-chip"><span class="chip-dot dot-emerald"></span> Reste à vivre : <strong id="personal-leg-reste"><?= Format::currency($selectedSum['resteAVivre']) ?></strong></span>
                <span class="legend-chip" style="margin-left:auto;">Total foyer : <strong id="personal-leg-shared"><?= Format::currency($selectedSum['sharedTotal']) ?></strong></span>
              </div>
            </div>
          </div>

          <div class="grid-2-col personal-workspace-grid">
            <!-- Left: Personal Expenses Table & 2-row Add Form -->
            <div class="glass-card">
              <div class="card-header">
                <div>
                  <h3 class="card-title" id="personal-expenses-title">Autres Dépenses de <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h3>
                  <p class="card-subtitle">Frais personnels hors compte commun (téléphone, transport, mutuelle, sport, épargne…)</p>
                </div>
              </div>

              <form id="personal-expense-add-form" class="personal-add-form mt-3 mb-4">
                <input type="text" id="input-personal-label" class="custom-input" placeholder="Intitulé (ex : Forfait mobile, Essence, Salle de sport…)" required>
                <div class="personal-add-row-2">
                  <select id="input-personal-category" class="custom-select">
                    <option value="Télécoms & Abos">📱 Télécoms &amp; Abos</option>
                    <option value="Transport & Auto">🚗 Transport &amp; Auto</option>
                    <option value="Santé & Mutuelle">🏥 Santé &amp; Mutuelle</option>
                    <option value="Sport & Loisirs">🏋️ Sport &amp; Loisirs</option>
                    <option value="Achats & Perso">🛍️ Achats &amp; Perso</option>
                    <option value="Épargne & Impôts">🏦 Épargne &amp; Impôts</option>
                    <option value="Autres">📦 Autres</option>
                  </select>
                  <div class="personal-amount-wrap">
                    <input type="number" step="0.5" min="0" id="input-personal-amount" class="custom-input font-mono" placeholder="0,00" required>
                    <span class="text-dim">€/m</span>
                  </div>
                  <button type="submit" class="btn btn-primary btn-sm" id="btn-add-personal-expense">+ Ajouter</button>
                </div>
              </form>

              <div class="table-responsive">
                <table class="custom-table personal-expenses-table">
                  <thead>
                    <tr>
                      <th>Dépense</th>
                      <th>Catégorie</th>
                      <th class="text-right" style="width: 145px;">Montant / Mois</th>
                      <th class="text-center" style="width: 56px;"></th>
                    </tr>
                  </thead>
                  <tbody id="personal-expenses-tbody">
                    <tr>
                      <td colspan="4" class="text-center text-dim" style="padding:24px;">Aucune dépense personnelle ajoutée pour le moment.</td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr class="tfoot-total-row" style="font-weight: 700;">
                      <td colspan="2"><strong>TOTAL DÉPENSES PERSO</strong></td>
                      <td class="text-right font-mono text-amber" id="personal-table-total">0,00 €</td>
                      <td class="text-right font-mono text-dim" style="font-size:0.76rem; white-space:nowrap;" id="personal-table-annual">0 €/an</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <!-- Right: Individual Account Settings Form -->
            <div class="glass-card" id="personal-profile-settings-card">
              <div class="card-header">
                <div>
                  <h3 class="card-title" id="personal-settings-title">Paramètres • <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h3>
                  <p class="card-subtitle">Les changements recalculent instantanément le budget du foyer et le reste à vivre.</p>
                </div>
              </div>
              <div id="selected-profile-editor" class="mt-3"></div>
            </div>
          </div>
        </div>

        <!-- HOUSEHOLD, BANKING & BACKUP PANEL -->
        <div id="profile-household-panel" style="display:none;">
          <div class="grid-2-col">
            <div class="glass-card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Vue Consolidée des Profils</h2>
                  <p class="card-subtitle">Édition rapide des deux membres du foyer</p>
                </div>
              </div>
              <div class="profiles-edit-list" id="profiles-container"></div>
            </div>

            <div class="glass-card mb-4">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Synchronisation Bancaire (DSP2)</h2>
                  <p class="card-subtitle">Connexion Open Banking GoCardless aux comptes LCL &amp; Revolut</p>
                </div>
                <button class="btn btn-secondary btn-sm" id="btn-open-banking-config">⚙️ Configurer</button>
              </div>

              <div class="banking-sync-dashboard mt-3">
                <div class="grid-2-col" style="gap:12px; margin-bottom:14px;">
                  <div class="metric-card" style="padding:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:1.4rem;">🏛️</span>
                        <div>
                          <strong style="display:block; font-size:0.9rem;">Compte LCL</strong>
                          <span style="font-size:0.75rem; color:var(--text-dim);" id="banking-status-lcl">Non connecté</span>
                        </div>
                      </div>
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-connect-lcl">Connecter</button>
                    </div>
                  </div>

                  <div class="metric-card" style="padding:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:1.4rem;">💳</span>
                        <div>
                          <strong style="display:block; font-size:0.9rem;">Compte Revolut</strong>
                          <span style="font-size:0.75rem; color:var(--text-dim);" id="banking-status-revolut">Non connecté</span>
                        </div>
                      </div>
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-connect-revolut">Connecter</button>
                    </div>
                  </div>
                </div>

                <div class="banking-sync-actions" style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background:rgba(255,255,255,0.02); border:1px solid var(--border-subtle); border-radius:8px;">
                  <div style="font-size:0.8rem; color:var(--text-muted);">
                    Dernière synchro : <strong class="font-mono text-cyan" id="banking-last-sync-display">Jamais</strong>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-trigger-bank-sync">⟳ Synchroniser</button>
                </div>
              </div>
            </div>
          </div>

          <div class="glass-card mt-6">
            <div class="card-header">
              <div>
                <h2 class="card-title">Sauvegarde &amp; Export PHP</h2>
                <p class="card-subtitle">Données persistées sur le serveur dans <code>data/app_state.json</code></p>
              </div>
            </div>

            <div class="data-management-zone" style="border:none; padding-top:0; margin-top:0;">
              <p class="data-desc">Exportez l'intégralité de votre configuration (profils, dépenses perso, prêt familial, LCL, Revolut et travaux).</p>
              <div class="btn-group-wrap">
                <a href="api.php?action=export_json" class="btn btn-secondary" id="btn-export-json">📥 Télécharger JSON</a>
                <label class="btn btn-secondary cursor-pointer">
                  📤 Importer JSON
                  <input type="file" id="import-json-file" accept=".json" style="display:none;">
                </label>
                <button type="button" class="btn btn-danger" id="btn-reset-all-data">⚠️ Réinitialiser</button>
              </div>
            </div>
          </div>

          <!-- Authorized Devices & Household Security (Domus Pattern) -->
          <div class="glass-card mt-6" id="household-devices-card">
            <div class="card-header">
              <div>
                <h2 class="card-title">📱 Appareils Autorisés &amp; Sécurité du Foyer</h2>
                <p class="card-subtitle">Seuls les appareils autorisés accèdent au foyer réel ; les visiteurs restent sur le site de démonstration.</p>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-open-pairing-modal">➕ Appairer un appareil</button>
            </div>

            <div id="devices-demo-locked-notice" class="demo-locked-notice mt-3" style="display: <?= !empty($isDemoMode) ? 'flex' : 'none' ?>;">
              <span>🎭 <strong>Mode Démonstration actif</strong> — Déverrouillez cet appareil avec votre Code PIN Maître pour gérer ou appairer vos appareils privés.</span>
              <button type="button" class="btn btn-primary btn-sm" id="btn-devices-unlock-trigger" onclick="if(window.openMasterUnlockModal)window.openMasterUnlockModal()">🔑 Déverrouiller</button>
            </div>

            <div id="devices-authorized-area" style="display: <?= empty($isDemoMode) ? 'block' : 'none' ?>;">
              <div class="devices-grid mt-4" id="authorized-devices-list"></div>

              <form id="master-pin-change-form" class="master-pin-form mt-6">
                <h4 class="card-title" style="font-size:0.95rem; margin-bottom:4px;">🔑 Modifier le Code PIN Maître de Secours</h4>
                <p class="card-subtitle mb-3">Permet de déverrouiller un nouvel ordinateur ou téléphone (PIN par défaut : <code>1234</code>).</p>
                <div class="pin-change-row">
                  <input type="password" id="input-old-master-pin" inputmode="numeric" autocomplete="current-password" minlength="4" required placeholder="Ancien PIN" class="custom-input font-mono">
                  <input type="password" id="input-new-master-pin" inputmode="numeric" autocomplete="new-password" minlength="4" maxlength="12" required placeholder="Nouveau PIN (4+ chiffres)" class="custom-input font-mono">
                  <button type="submit" class="btn btn-secondary btn-sm" id="btn-save-master-pin">🔒 Mettre à jour</button>
                </div>
                <div id="pin-change-feedback" class="mt-2" style="font-size:0.8rem;"></div>
              </form>
            </div>
          </div>
        </div>
      </section>
