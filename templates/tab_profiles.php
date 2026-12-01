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
?>
      <!-- ================= TAB 5: PROFILES, ACCOUNTS & PERSONAL EXPENSES (DOMUS-STYLE) ================= -->
      <section class="tab-pane" id="pane-profiles">
        <!-- Domus-Style Account Center Banner -->
        <div class="glass-card mb-6">
          <div class="card-header profiles-center-header">
            <div style="display:flex; align-items:center; gap:14px;">
              <div class="profile-avatar-large" id="center-active-avatar" style="background:<?= htmlspecialchars($activeProfile['color'] ?? '#64748b') ?>;">
                <?= htmlspecialchars($activeProfile['initials'] ?? '👤') ?>
              </div>
              <div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <h2 class="card-title">Centre des Comptes &amp; Espaces Personnels</h2>
                  <span class="badge-tag rev-tag" id="profiles-count-badge"><?= (int)count($profiles) ?> profils configurés</span>
                </div>
                <p class="card-subtitle">Basculez d'un compte à l'autre comme sur Domus et gérez vos autres dépenses personnelles sur votre propre page.</p>
              </div>
            </div>

            <div class="session-status-bar" id="profile-session-bar">
              <?php if ($activeProfile): ?>
                <div class="session-active-badge">
                  <span class="session-dot"></span>
                  <span>Compte actif : <strong><?= htmlspecialchars($activeProfile['name'] ?? '') ?></strong></span>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-profile-logout">🚪 Se déconnecter</button>
              <?php else: ?>
                <div class="session-guest-badge">⚠️ Mode Invité (Non connecté)</div>
              <?php endif; ?>
            </div>
          </div>

          <!-- Guest Quick Login Banner -->
          <div class="guest-login-banner mt-4" id="profile-guest-banner" style="display: <?= $activeProfile ? 'none' : 'flex' ?>;">
            <div style="display:flex; align-items:center; gap:12px;">
              <span style="font-size:1.7rem;">🔑</span>
              <div>
                <strong style="font-size:0.9rem; color:#fde68a;">Vous êtes actuellement en Mode Invité</strong>
                <div style="font-size:0.78rem; color:rgba(253,230,138,0.8);">Prenez votre compte en un clic pour accéder directement à votre espace de dépenses.</div>
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <?php foreach ($profiles as $prof): ?>
                <button type="button" class="btn btn-primary btn-sm btn-quick-take-account" data-profile-id="<?= htmlspecialchars((string)($prof['id'] ?? '')) ?>">
                  Je suis <?= htmlspecialchars((string)($prof['name'] ?? '')) ?>
                </button>
              <?php endforeach; ?>
            </div>
          </div>

          <!-- Hub Cards for Quick Switch & Dedicated Page Open -->
          <div class="profiles-hub-grid mt-4" id="profiles-hub-grid">
            <?php foreach ($profiles as $idx => $prof): ?>
              <?php
                $profId = (string)($prof['id'] ?? ('p' . ($idx + 1)));
                $isActive = ($activeProfileId === $profId);
                $sum = $personalSummary[$profId] ?? ['income' => (float)($prof['income'] ?? 0), 'sharedTotal' => 0.0, 'personalTotal' => 0.0, 'resteAVivre' => 0.0];
              ?>
              <div class="profile-hub-card <?= $isActive ? 'is-active-account' : '' ?>" data-profile-id="<?= htmlspecialchars($profId) ?>">
                <div class="profile-hub-top">
                  <div style="display:flex; align-items:center; gap:12px;">
                    <div class="profile-avatar-large" style="background:<?= htmlspecialchars((string)($prof['color'] ?? '#0ea5e9')) ?>; width:44px; height:44px; font-size:0.95rem;">
                      <?= htmlspecialchars((string)($prof['initials'] ?? '')) ?>
                    </div>
                    <div>
                      <h3 style="font-size:1rem; font-weight:700; color:var(--text-main);"><?= htmlspecialchars((string)($prof['name'] ?? '')) ?></h3>
                      <span class="profile-role-badge"><?= htmlspecialchars((string)($prof['role'] ?? 'Membre')) ?></span>
                    </div>
                  </div>
                  <?php if ($isActive): ?>
                    <span class="badge-tag" style="background:rgba(16,185,129,0.16); color:#34d399;">● En cours</span>
                  <?php endif; ?>
                </div>

                <div class="profile-hub-metrics">
                  <div>
                    <span class="hub-metric-label">Revenu net</span>
                    <strong class="font-mono"><?= Format::currency($sum['income']) ?></strong>
                  </div>
                  <div>
                    <span class="hub-metric-label">Foyer commun</span>
                    <strong class="font-mono text-cyan"><?= Format::currency($sum['sharedTotal']) ?></strong>
                  </div>
                  <div>
                    <span class="hub-metric-label">Autres dépenses</span>
                    <strong class="font-mono text-amber"><?= Format::currency($sum['personalTotal']) ?></strong>
                  </div>
                  <div>
                    <span class="hub-metric-label">Reste à vivre</span>
                    <strong class="font-mono <?= $sum['resteAVivre'] >= 0 ? 'text-emerald' : 'text-rose' ?>"><?= Format::currency($sum['resteAVivre']) ?></strong>
                  </div>
                </div>

                <div class="profile-hub-actions">
                  <button type="button" class="btn btn-primary btn-sm btn-open-personal-page" data-profile-id="<?= htmlspecialchars($profId) ?>">
                    📄 Ouvrir ma page
                  </button>
                  <?php if (!$isActive): ?>
                    <button type="button" class="btn btn-secondary btn-sm btn-take-account" data-profile-id="<?= htmlspecialchars($profId) ?>">
                      Prendre ce compte
                    </button>
                  <?php endif; ?>
                </div>
              </div>
            <?php endforeach; ?>
          </div>
        </div>

        <!-- Dedicated Sub-Pages Switcher: Axel / Ariane / Household Settings -->
        <div class="profile-subpages-nav mb-6" id="profiles-subtabs" role="tablist">
          <button type="button" class="profile-subtab-btn <?= $selectedPageId === ($p1['id'] ?? 'p1') ? 'active' : '' ?>" data-subpage="<?= htmlspecialchars((string)($p1['id'] ?? 'p1')) ?>" id="subtab-btn-p1">
            👤 Page de <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?>
          </button>
          <button type="button" class="profile-subtab-btn <?= $selectedPageId === ($p2['id'] ?? 'p2') ? 'active' : '' ?>" data-subpage="<?= htmlspecialchars((string)($p2['id'] ?? 'p2')) ?>" id="subtab-btn-p2">
            👤 Page d'<?= htmlspecialchars((string)($p2['name'] ?? 'Ariane')) ?>
          </button>
          <button type="button" class="profile-subtab-btn" data-subpage="household" id="subtab-btn-household">
            ⚙️ Foyer, Banque DSP2 &amp; Sauvegardes
          </button>
        </div>

        <!-- PERSONAL PAGE PANEL (1 DEDICATED PAGE PER PARTNER) -->
        <div id="profile-personal-page-panel">
          <!-- Partner Personal Banner + Reste à vivre -->
          <div class="section-banner personal-banner mb-6" id="personal-page-banner">
            <div class="banner-icon" id="personal-banner-avatar">AX</div>
            <div>
              <h2 class="banner-title" id="personal-banner-title">Espace Personnel • <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h2>
              <p class="banner-desc" id="personal-banner-desc">Suivez vos dépenses personnelles mensuelles (téléphone, transport, abonnements, épargne…) et calculez votre reste à vivre exact après votre part foyer.</p>
            </div>
            <div class="banner-total">
              <span class="banner-total-label">Reste à Vivre Mensuel</span>
              <span class="banner-total-val text-emerald" id="personal-banner-reste"><?= Format::currency($personalSummary[$selectedPageId]['resteAVivre'] ?? 0) ?></span>
              <span class="banner-total-annual" id="personal-banner-total-outflow">Total engagé : <?= Format::currency($personalSummary[$selectedPageId]['totalOutflow'] ?? 0) ?> / mois</span>
            </div>
          </div>

          <!-- Personal KPI & Allocation Bar -->
          <div class="glass-card mb-6">
            <div class="personal-kpi-grid" id="personal-kpi-grid">
              <div class="travaux-dash-stat">
                <span class="stat-label">Revenu Net Mensuel</span>
                <span class="stat-value" id="personal-kpi-income"><?= Format::currency($personalSummary[$selectedPageId]['income'] ?? 0) ?></span>
                <span class="stat-subtext">Base mensuelle nette</span>
              </div>
              <div class="travaux-dash-stat">
                <span class="stat-label">Part Foyer Commun</span>
                <span class="stat-value text-cyan" id="personal-kpi-shared"><?= Format::currency($personalSummary[$selectedPageId]['sharedTotal'] ?? 0) ?></span>
                <span class="stat-subtext">LCL + Revolut + Prêt</span>
              </div>
              <div class="travaux-dash-stat">
                <span class="stat-label">Autres Dépenses Perso</span>
                <span class="stat-value text-amber" id="personal-kpi-personal"><?= Format::currency($personalSummary[$selectedPageId]['personalTotal'] ?? 0) ?></span>
                <span class="stat-subtext" id="personal-kpi-annual"><?= Format::currency($personalSummary[$selectedPageId]['personalAnnual'] ?? 0) ?> / an</span>
              </div>
              <div class="travaux-dash-stat">
                <span class="stat-label">Reste à Vivre Net</span>
                <span class="stat-value text-emerald" id="personal-kpi-reste"><?= Format::currency($personalSummary[$selectedPageId]['resteAVivre'] ?? 0) ?></span>
                <span class="stat-subtext" id="personal-kpi-reste-pct">Disponible après charges</span>
              </div>
            </div>

            <div class="travaux-progress-bar-container mt-4">
              <div class="travaux-progress-bar">
                <div class="travaux-bar-segment segment-axel" id="personal-bar-shared" style="width: 45%;"></div>
                <div class="travaux-bar-segment segment-planned" id="personal-bar-perso" style="width: 15%;"></div>
                <div class="travaux-bar-segment segment-remaining" id="personal-bar-reste" style="width: 40%;"></div>
              </div>
              <div class="travaux-progress-legend">
                <span class="legend-chip"><span class="chip-dot dot-cyan"></span> Foyer commun : <strong id="personal-leg-shared">0,00 €</strong></span>
                <span class="legend-chip"><span class="chip-dot dot-amber"></span> Autres dépenses perso : <strong id="personal-leg-perso">0,00 €</strong></span>
                <span class="legend-chip"><span class="chip-dot dot-emerald"></span> Reste à vivre : <strong id="personal-leg-reste">0,00 €</strong></span>
              </div>
            </div>
          </div>

          <div class="grid-2-col personal-workspace-grid">
            <!-- Left: Personal Expenses Table & Inline Add -->
            <div class="glass-card">
              <div class="card-header">
                <div>
                  <div class="badge-amber mb-2">Dépenses Hors Compte Commun</div>
                  <h3 class="card-title" id="personal-expenses-title">Autres Dépenses de <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h3>
                  <p class="card-subtitle">Ajoutez vos frais personnels récurrents. Les montants sont modifiables en direct.</p>
                </div>
              </div>

              <!-- Quick Inline Add Form -->
              <form id="personal-expense-add-form" class="personal-add-form mt-3 mb-4">
                <div class="personal-add-row">
                  <input type="text" id="input-personal-label" class="custom-input" placeholder="Ex : Forfait mobile, Essence, Salle de sport..." required>
                  <select id="input-personal-category" class="custom-select">
                    <option value="Télécoms & Abos">📱 Télécoms &amp; Abos</option>
                    <option value="Transport & Auto">🚗 Transport &amp; Auto</option>
                    <option value="Santé & Mutuelle">🏥 Santé &amp; Mutuelle</option>
                    <option value="Sport & Loisirs">🏋️ Sport &amp; Loisirs</option>
                    <option value="Achats & Perso">🛍️ Achats &amp; Perso</option>
                    <option value="Épargne & Impôts">🏦 Épargne &amp; Impôts</option>
                    <option value="Autres">📦 Autres</option>
                  </select>
                  <div style="display:flex; align-items:center; gap:4px;">
                    <input type="number" step="0.5" min="0" id="input-personal-amount" class="custom-input font-mono" placeholder="0,00" style="width:105px; text-align:right;" required>
                    <span class="text-dim" style="font-size:0.8rem;">€/m</span>
                  </div>
                  <button type="submit" class="btn btn-primary btn-sm" id="btn-add-personal-expense">+ Ajouter</button>
                </div>
              </form>

              <div class="table-responsive">
                <table class="custom-table personal-expenses-table">
                  <thead>
                    <tr>
                      <th>Dépense Personnelle</th>
                      <th>Catégorie</th>
                      <th class="text-right" style="width: 150px;">Montant / Mois</th>
                      <th class="text-center" style="width: 70px;">Action</th>
                    </tr>
                  </thead>
                  <tbody id="personal-expenses-tbody">
                    <tr>
                      <td colspan="4" class="text-center text-dim" style="padding:24px;">Aucune dépense personnelle ajoutée pour le moment.</td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr class="tfoot-total-row" style="font-weight: 800;">
                      <td colspan="2"><strong>TOTAL AUTRES DÉPENSES PERSO</strong></td>
                      <td class="text-right font-mono text-amber" id="personal-table-total">0,00 €</td>
                      <td class="text-center text-dim" style="font-size:0.75rem;" id="personal-table-annual">0 €/an</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <!-- Right: Individual Account Settings Form -->
            <div class="glass-card" id="personal-profile-settings-card">
              <div class="card-header">
                <div>
                  <div class="badge-tag lcl-tag mb-2">⚙️ Paramètres du Compte</div>
                  <h3 class="card-title" id="personal-settings-title">Identité &amp; Revenus • <?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?></h3>
                  <p class="card-subtitle">Personnalisez ce compte : les changements recalculent immédiatement le foyer.</p>
                </div>
              </div>
              <div id="selected-profile-editor" class="mt-3"></div>
            </div>
          </div>
        </div>

        <!-- HOUSEHOLD, BANKING & BACKUP PANEL -->
        <div id="profile-household-panel" style="display:none;">
          <div class="grid-2-col">
            <!-- Profiles Generic Quick List -->
            <div class="glass-card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Vue Consolidée des Profils</h2>
                  <p class="card-subtitle">Édition rapide des deux membres du foyer (<?= htmlspecialchars((string)($p1['name'] ?? 'Axel')) ?> &amp; <?= htmlspecialchars((string)($p2['name'] ?? 'Ariane')) ?>)</p>
                </div>
              </div>
              <div class="profiles-edit-list" id="profiles-container"></div>
            </div>

            <!-- Automated Banking Integration (DSP2) -->
            <div class="glass-card mb-4">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Synchronisation Bancaire Automatique (DSP2)</h2>
                  <p class="card-subtitle">Connexion en temps réel aux comptes LCL &amp; Revolut via l'API Open Banking GoCardless</p>
                </div>
                <button class="btn btn-secondary btn-sm" id="btn-open-banking-config">
                  ⚙️ Configurer l'API
                </button>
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
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-connect-lcl">
                        Connecter LCL
                      </button>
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
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-connect-revolut">
                        Connecter Revolut
                      </button>
                    </div>
                  </div>
                </div>

                <div class="banking-sync-actions" style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background:rgba(255,255,255,0.02); border:1px solid var(--border-subtle); border-radius:8px;">
                  <div style="font-size:0.8rem; color:var(--text-muted);">
                    Dernière synchronisation automatique : <strong class="font-mono text-cyan" id="banking-last-sync-display">Jamais</strong>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-trigger-bank-sync">
                    ⟳ Synchroniser maintenant
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Data Management & Backups -->
          <div class="glass-card mt-6">
            <div class="card-header">
              <div>
                <h2 class="card-title">Sauvegarde &amp; Export PHP</h2>
                <p class="card-subtitle">Données sécurisées et persistées sur le serveur dans <code>data/app_state.json</code></p>
              </div>
            </div>

            <div class="data-management-zone" style="border:none; padding-top:0; margin-top:0;">
              <p class="data-desc">
                Vous pouvez exporter l'intégralité de votre configuration (profils, dépenses personnelles, simulateur de prêt familial, package LCL, enveloppes Revolut et tableau des travaux 50 000 €) sous forme de fichier JSON sécurisé.
              </p>

              <div class="btn-group-wrap">
                <a href="api.php?action=export_json" class="btn btn-secondary" id="btn-export-json">
                  📥 Télécharger sauvegarde JSON
                </a>
                <label class="btn btn-secondary cursor-pointer">
                  📤 Importer un fichier JSON
                  <input type="file" id="import-json-file" accept=".json" style="display:none;">
                </label>
                <button type="button" class="btn btn-danger" id="btn-reset-all-data">
                  ⚠️ Réinitialiser aux données par défaut
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
