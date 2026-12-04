<?php
declare(strict_types=1);

namespace Tunasse\Storage;

class JsonStore
{
    private string $filePath;
    private string $distPath;
    private string $backupDir;
    private bool $isDemo;

    public function __construct(?string $filePath = null, bool $isDemo = false)
    {
        $this->isDemo = $isDemo;
        if ($filePath !== null) {
            $this->filePath = $filePath;
        } else {
            $this->filePath = $isDemo
                ? (__DIR__ . '/../../data/app_state_demo.json')
                : (__DIR__ . '/../../data/app_state.json');
        }
        $this->distPath = __DIR__ . '/../../data/app_state.json.dist';
        $this->backupDir = dirname($this->filePath) . '/backups';
    }

    public function isDemo(): bool
    {
        return $this->isDemo;
    }

    /**
     * Fictional isolated demo dataset (strictly separated from real household data)
     */
    public static function getDemoDefaultState(): array
    {
        return [
            'profiles' => [
                [
                    'id' => 'p1',
                    'name' => 'Camille (Démo)',
                    'income' => 2450.00,
                    'color' => '#0ea5e9',
                    'initials' => 'CA',
                    'role' => 'Emprunteur (Démo)',
                ],
                [
                    'id' => 'p2',
                    'name' => 'Thomas (Démo)',
                    'income' => 2150.00,
                    'color' => '#8b5cf6',
                    'initials' => 'TH',
                    'role' => 'Co-titulaire (Démo)',
                ],
            ],
            'splitRule' => '50',
            'lclSplit' => ['mode' => '50', 'p1Percent' => 50.0, 'p2Percent' => 50.0],
            'revolutSplit' => ['mode' => '50', 'p1Percent' => 50.0, 'p2Percent' => 50.0],
            'activeProfileId' => 'p1',
            'personalExpenses' => [
                ['id' => 'demo-pers-1', 'ownerId' => 'p1', 'label' => 'Forfait Mobile 5G', 'category' => 'Télécoms & Abos', 'amount' => 19.99],
                ['id' => 'demo-pers-2', 'ownerId' => 'p1', 'label' => 'Salle d\'escalade', 'category' => 'Sport & Loisirs', 'amount' => 54.00],
                ['id' => 'demo-pers-3', 'ownerId' => 'p2', 'label' => 'Pass Transport', 'category' => 'Transport & Auto', 'amount' => 75.00],
            ],
            'actualTransfers' => ['p1Lcl' => 645.00, 'p2Lcl' => 545.00, 'p1Rev' => 420.00, 'p2Rev' => 420.00],
            'simulator' => [
                'totalGift' => 18000.00,
                'userShare' => 50,
                'durationYears' => 15,
                'interestRate' => 0.0,
                'borrowerId' => 'p1',
                'lenderId' => 'p2',
                'method' => 'offset',
                'startMonth' => '2026-01',
                'monthsPaid' => 10,
            ],
            'travauxFund' => [
                'initialBudget' => 30000.00,
                'lots' => [
                    ['id' => 'lot-1', 'name' => 'Rénovation Cuisine (Démo)', 'allocatedBudget' => 12000.00, 'icon' => '🍳', 'status' => 'ongoing', 'notes' => 'Exemple de lot travaux'],
                    ['id' => 'lot-2', 'name' => 'Peinture & Sols Salon', 'allocatedBudget' => 8000.00, 'icon' => '🎨', 'status' => 'completed', 'notes' => 'Travaux fictifs terminés'],
                    ['id' => 'lot-3', 'name' => 'Isolation & Fenêtres', 'allocatedBudget' => 10000.00, 'icon' => '🪟', 'status' => 'future', 'notes' => 'Enveloppe prévue'],
                ],
                'items' => [
                    ['id' => 'demo-trv-1', 'date' => '2026-10-05', 'reason' => 'Acompte Cuisine Démo', 'lotId' => 'lot-1', 'amountAxel' => 2400.00, 'amountAriane' => 2400.00, 'reimbursed' => false, 'notes' => 'Facture fictive de démonstration'],
                    ['id' => 'demo-trv-2', 'date' => '2026-10-12', 'reason' => 'Peintures & Rouleaux', 'lotId' => 'lot-2', 'amountAxel' => 0.00, 'amountAriane' => 980.00, 'reimbursed' => false, 'notes' => 'Avance fictive'],
                ],
            ],
            'lclItems' => [
                ['id' => 'lcl-1', 'label' => 'Mensualité Prêt Immobilier', 'amount' => 980.00, 'type' => 'monthly', 'category' => 'credit', 'notes' => 'Prêt maison démo'],
                ['id' => 'lcl-2', 'label' => 'Assurances Prêt & Habitation', 'amount' => 65.00, 'type' => 'monthly', 'category' => 'credit', 'notes' => 'Pack assurances démo'],
                ['id' => 'lcl-3', 'label' => 'Taxe Foncière (Mensualisée)', 'amount' => 95.00, 'type' => 'annualized', 'category' => 'taxe', 'notes' => 'Estimation fiscale démo'],
                ['id' => 'lcl-4', 'label' => 'Provision Entretien Maison', 'amount' => 50.00, 'type' => 'monthly', 'category' => 'maintenance', 'notes' => 'Réserve mensuelle'],
            ],
            'revolutEnvelopes' => [
                ['id' => 'rev-cat-1', 'name' => 'Courses & Alimentation', 'budget' => 420.00, 'icon' => '🛒', 'color' => '#10b981'],
                ['id' => 'rev-cat-2', 'name' => 'Énergie & Eau', 'budget' => 130.00, 'icon' => '⚡', 'color' => '#0ea5e9'],
                ['id' => 'rev-cat-3', 'name' => 'Sorties & Loisirs', 'budget' => 210.00, 'icon' => '🥂', 'color' => '#f59e0b'],
                ['id' => 'rev-cat-4', 'name' => 'Fibre & Abonnements', 'budget' => 40.00, 'icon' => '📶', 'color' => '#8b5cf6'],
                ['id' => 'rev-cat-5', 'name' => 'Animaux & Maison', 'budget' => 40.00, 'icon' => '🐾', 'color' => '#64748b'],
            ],
            'expenses' => [
                ['id' => 'demo-exp-1', 'date' => '2026-10-15', 'desc' => 'Courses Bio Démo', 'amount' => 74.20, 'account' => 'Revolut', 'category' => 'Courses & Alimentation', 'payer' => 'Carte Commune'],
                ['id' => 'demo-exp-2', 'date' => '2026-10-12', 'desc' => 'Bistro du Quartier', 'amount' => 52.00, 'account' => 'Revolut', 'category' => 'Sorties & Loisirs', 'payer' => 'Carte Commune'],
            ],
        ];
    }

    public static function getDefaultState(): array
    {
        return [
            'profiles' => [
                [
                    'id' => 'p1',
                    'name' => 'Axel',
                    'income' => 2600.00,
                    'color' => '#0ea5e9',
                    'initials' => 'AX',
                    'role' => 'Emprunteur (part 50% don)'
                ],
                [
                    'id' => 'p2',
                    'name' => 'Ariane',
                    'income' => 2400.00,
                    'color' => '#8b5cf6',
                    'initials' => 'AR',
                    'role' => 'Bénéficiaire don familial'
                ]
            ],
            'splitRule' => '50',
            'lclSplit' => [
                'mode' => '50',
                'p1Percent' => 50.0,
                'p2Percent' => 50.0,
            ],
            'revolutSplit' => [
                'mode' => '50',
                'p1Percent' => 50.0,
                'p2Percent' => 50.0,
            ],
            'activeProfileId' => 'p1',
            'personalExpenses' => [],
            'simulator' => [
                'totalGift' => 25000.00,
                'userShare' => 50,
                'durationYears' => 15,
                'interestRate' => 0.0,
                'borrowerId' => 'p1',
                'lenderId' => 'p2',
                'method' => 'offset',
                'startMonth' => '2026-03',
                'monthsPaid' => 8
            ],
            'travauxFund' => [
                'initialBudget' => 50000.00,
                'lots' => [
                    [
                        'id' => 'lot-1',
                        'name' => 'Toiture & Couverture (Chantier Roman)',
                        'allocatedBudget' => 15000.00,
                        'icon' => '🏠',
                        'status' => 'ongoing',
                        'notes' => 'Rénovation toiture et étanchéité'
                    ],
                    [
                        'id' => 'lot-2',
                        'name' => 'Logistique, Repas & Frais Chantier',
                        'allocatedBudget' => 2000.00,
                        'icon' => '🥪',
                        'status' => 'completed',
                        'notes' => 'Frais de bouche et intendance ouvriers'
                    ],
                    [
                        'id' => 'lot-3',
                        'name' => "Ventilation & Qualité de l'air (VMC)",
                        'allocatedBudget' => 1500.00,
                        'icon' => '🌀',
                        'status' => 'ongoing',
                        'notes' => 'Installation VMC hygroréglable'
                    ],
                    [
                        'id' => 'lot-4',
                        'name' => 'Menuiseries, Fenêtres & Isolation',
                        'allocatedBudget' => 12500.00,
                        'icon' => '🪟',
                        'status' => 'future',
                        'notes' => 'Changement vitrages et isolation combles'
                    ],
                    [
                        'id' => 'lot-5',
                        'name' => 'Électricité, Réseau & Domotique',
                        'allocatedBudget' => 7500.00,
                        'icon' => '⚡',
                        'status' => 'future',
                        'notes' => 'Remise aux normes et tableau'
                    ],
                    [
                        'id' => 'lot-6',
                        'name' => 'Plomberie & Sanitaires (SdB)',
                        'allocatedBudget' => 6500.00,
                        'icon' => '🚿',
                        'status' => 'future',
                        'notes' => "Réseaux d'eau et salle de bain"
                    ],
                    [
                        'id' => 'lot-7',
                        'name' => 'Réserve Imprévus & Contingence',
                        'allocatedBudget' => 5000.00,
                        'icon' => '🛡️',
                        'status' => 'reserve',
                        'notes' => 'Marge de sécurité imprévus chantier'
                    ]
                ],
                'items' => [
                    [
                        'id' => 'trv-1',
                        'date' => '2026-10-10',
                        'reason' => 'Toiture Roman Avance',
                        'lotId' => 'lot-1',
                        'amountAxel' => 4302.00,
                        'amountAriane' => 4302.00,
                        'reimbursed' => false,
                        'notes' => 'Avance conjointe démarrage chantier toiture'
                    ],
                    [
                        'id' => 'trv-2',
                        'date' => '2026-10-11',
                        'reason' => 'Toiture Roman Avance (Frais de bouche)',
                        'lotId' => 'lot-2',
                        'amountAxel' => 1000.00,
                        'amountAriane' => 1000.00,
                        'reimbursed' => false,
                        'notes' => 'Avance conjointe logistique & repas chantier'
                    ],
                    [
                        'id' => 'trv-3',
                        'date' => '2026-10-14',
                        'reason' => 'Toiture Roman',
                        'lotId' => 'lot-1',
                        'amountAxel' => 0.00,
                        'amountAriane' => 1874.85,
                        'reimbursed' => false,
                        'notes' => 'Règlement direct effectué par Ariane'
                    ],
                    [
                        'id' => 'trv-4',
                        'date' => '2026-10-15',
                        'reason' => 'acompte vmc',
                        'lotId' => 'lot-3',
                        'amountAxel' => 0.00,
                        'amountAriane' => 636.00,
                        'reimbursed' => false,
                        'notes' => 'Acompte matériel VMC par Ariane'
                    ]
                ]
            ],
            'lclItems' => [
                [
                    'id' => 'lcl-1',
                    'label' => 'Mensualité Prêt Immobilier LCL',
                    'amount' => 1150.00,
                    'type' => 'monthly',
                    'category' => 'credit',
                    'notes' => 'Prélèvement principal amortissable 15 ans'
                ],
                [
                    'id' => 'lcl-2',
                    'label' => 'Assurance Emprunteur (Prêt Immo)',
                    'amount' => 38.00,
                    'type' => 'monthly',
                    'category' => 'credit',
                    'notes' => 'Assurance décès / invalidité co-emprunteurs'
                ],
                [
                    'id' => 'lcl-3',
                    'label' => 'Assurance Habitation Maison',
                    'amount' => 34.00,
                    'type' => 'monthly',
                    'category' => 'credit',
                    'notes' => 'Formule multirisque habitation complète'
                ],
                [
                    'id' => 'lcl-4',
                    'label' => 'Taxe Foncière (Mensualisée)',
                    'amount' => 110.00,
                    'type' => 'annualized',
                    'category' => 'taxe',
                    'notes' => 'Total annuel 1 320 € lissé sur 12 mois'
                ],
                [
                    'id' => 'lcl-5',
                    'label' => 'Provision Entretien Maison & Travaux',
                    'amount' => 50.00,
                    'type' => 'monthly',
                    'category' => 'maintenance',
                    'notes' => 'Réserve pour réparations ou entretiens périodiques'
                ]
            ],
            'revolutEnvelopes' => [
                [
                    'id' => 'rev-cat-1',
                    'name' => 'Courses & Alimentation',
                    'budget' => 550.00,
                    'icon' => '🛒',
                    'color' => '#10b981'
                ],
                [
                    'id' => 'rev-cat-2',
                    'name' => 'Charges & Fluides (Énergie, Eau)',
                    'budget' => 140.00,
                    'icon' => '⚡',
                    'color' => '#0ea5e9'
                ],
                [
                    'id' => 'rev-cat-3',
                    'name' => 'Sorties & Restos',
                    'budget' => 250.00,
                    'icon' => '🥂',
                    'color' => '#f59e0b'
                ],
                [
                    'id' => 'rev-cat-4',
                    'name' => 'Internet & Abonnements Foyer',
                    'budget' => 45.00,
                    'icon' => '📶',
                    'color' => '#8b5cf6'
                ],
                [
                    'id' => 'rev-cat-5',
                    'name' => 'Maison, Déco & Jardin',
                    'budget' => 80.00,
                    'icon' => '🪴',
                    'color' => '#ec4899'
                ],
                [
                    'id' => 'rev-cat-6',
                    'name' => 'Animaux & Divers Foyer',
                    'budget' => 90.00,
                    'icon' => '🐾',
                    'color' => '#64748b'
                ]
            ],
            'expenses' => [
                [
                    'id' => 'exp-1',
                    'date' => '2026-10-15',
                    'desc' => 'Courses Supermarché Carrefour',
                    'amount' => 87.40,
                    'account' => 'Revolut',
                    'category' => 'Courses & Alimentation',
                    'payer' => 'Carte Revolut Commune'
                ],
                [
                    'id' => 'exp-2',
                    'date' => '2026-10-13',
                    'desc' => 'Dîner Restaurant Italien',
                    'amount' => 64.00,
                    'account' => 'Revolut',
                    'category' => 'Sorties & Restos',
                    'payer' => 'Carte Revolut Commune'
                ],
                [
                    'id' => 'exp-3',
                    'date' => '2026-10-11',
                    'desc' => 'Facture EDF Électricité',
                    'amount' => 128.50,
                    'account' => 'Revolut',
                    'category' => 'Charges & Fluides (Énergie, Eau)',
                    'payer' => 'Carte Revolut Commune'
                ],
                [
                    'id' => 'exp-4',
                    'date' => '2026-10-09',
                    'desc' => 'Magasin Bricolage & Ampoules',
                    'amount' => 42.90,
                    'account' => 'Revolut',
                    'category' => 'Maison, Déco & Jardin',
                    'payer' => 'Axel'
                ],
                [
                    'id' => 'exp-5',
                    'date' => '2026-10-05',
                    'desc' => 'Box Fibre Internet Orange',
                    'amount' => 39.99,
                    'account' => 'Revolut',
                    'category' => 'Internet & Abonnements Foyer',
                    'payer' => 'Carte Revolut Commune'
                ],
                [
                    'id' => 'exp-6',
                    'date' => '2026-10-05',
                    'desc' => 'Prélèvement Mensualité Prêt Immo',
                    'amount' => 1150.00,
                    'account' => 'LCL',
                    'category' => 'Prêt & Patrimoine',
                    'payer' => 'Compte LCL'
                ],
                [
                    'id' => 'exp-7',
                    'date' => '2026-10-05',
                    'desc' => 'Assurance Emprunteur & Logement',
                    'amount' => 72.00,
                    'account' => 'LCL',
                    'category' => 'Prêt & Patrimoine',
                    'payer' => 'Compte LCL'
                ]
            ]
        ];
    }

    public function load(): array
    {
        $fallback = $this->isDemo ? self::getDemoDefaultState() : self::getDefaultState();

        if (!file_exists($this->filePath)) {
            if (!$this->isDemo && file_exists($this->distPath)) {
                $distContent = @file_get_contents($this->distPath);
                $decoded = json_decode((string)$distContent, true);
                if (is_array($decoded)) {
                    $this->save($decoded, false);
                    return $this->migrate($decoded);
                }
            }
            $this->save($fallback, false);
            return $fallback;
        }

        $content = @file_get_contents($this->filePath);
        if ($content === false || trim($content) === '') {
            $this->save($fallback, false);
            return $fallback;
        }

        $decoded = json_decode($content, true);
        if (!is_array($decoded)) {
            $this->save($fallback, false);
            return $fallback;
        }

        return $this->migrate($decoded);
    }

    public function save(array $state, bool $createBackup = true): bool
    {
        $dir = dirname($this->filePath);
        if (!is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }

        if (!$this->isDemo && $createBackup && file_exists($this->filePath) && filesize($this->filePath) > 0) {
            $this->createBackup();
        }

        $json = json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        return @file_put_contents($this->filePath, $json, LOCK_EX) !== false;
    }

    private function createBackup(): void
    {
        try {
            if (!is_dir($this->backupDir)) {
                @mkdir($this->backupDir, 0777, true);
            }
            $timestamp = date('Y-m-d_His');
            $backupFile = $this->backupDir . "/app_state_{$timestamp}.json";
            @copy($this->filePath, $backupFile);

            $backups = glob($this->backupDir . '/app_state_*.json');
            if (is_array($backups) && count($backups) > 20) {
                usort($backups, fn($a, $b) => filemtime($a) <=> filemtime($b));
                while (count($backups) > 20) {
                    $oldest = array_shift($backups);
                    @unlink($oldest);
                }
            }
        } catch (\Throwable $e) {
            error_log('JsonStore backup error: ' . $e->getMessage());
        }
    }

    public function listBackups(): array
    {
        if (!is_dir($this->backupDir)) {
            return [];
        }
        $files = glob($this->backupDir . '/app_state_*.json') ?: [];
        rsort($files);
        return array_map(function ($f) {
            return [
                'filename' => basename($f),
                'path' => $f,
                'size' => filesize($f),
                'date' => date('Y-m-d H:i:s', filemtime($f))
            ];
        }, $files);
    }

    public function reset(): array
    {
        $default = $this->isDemo ? self::getDemoDefaultState() : self::getDefaultState();
        $this->save($default, !$this->isDemo);
        return $default;
    }

    public static function resetDemo(): array
    {
        $demoStore = new self(null, true);
        return $demoStore->reset();
    }

    private function migrate(array $state): array
    {
        $default = $this->isDemo ? self::getDemoDefaultState() : self::getDefaultState();

        if (empty($state['profiles'])) {
            $state['profiles'] = $default['profiles'];
        }
        if (!isset($state['splitRule'])) {
            $state['splitRule'] = '50';
        }
        if (!isset($state['lclSplit']) || !is_array($state['lclSplit'])) {
            $state['lclSplit'] = $default['lclSplit'];
        }
        if (!isset($state['revolutSplit']) || !is_array($state['revolutSplit'])) {
            $state['revolutSplit'] = $default['revolutSplit'];
        }
        if (!array_key_exists('activeProfileId', $state)) {
            $state['activeProfileId'] = $state['profiles'][0]['id'] ?? 'p1';
        }
        if (!isset($state['personalExpenses']) || !is_array($state['personalExpenses'])) {
            $state['personalExpenses'] = [];
        }
        if (empty($state['simulator'])) {
            $state['simulator'] = $default['simulator'];
        }
        if (empty($state['lclItems'])) {
            $state['lclItems'] = $default['lclItems'];
        }
        if (empty($state['revolutEnvelopes'])) {
            $state['revolutEnvelopes'] = $default['revolutEnvelopes'];
        }
        if (!isset($state['expenses'])) {
            $state['expenses'] = $default['expenses'];
        }

        if (empty($state['travauxFund'])) {
            $state['travauxFund'] = $default['travauxFund'];
        } else {
            if (empty($state['travauxFund']['lots'])) {
                $state['travauxFund']['lots'] = $default['travauxFund']['lots'];
            }
            if (!isset($state['travauxFund']['items'])) {
                $state['travauxFund']['items'] = $default['travauxFund']['items'];
            }
            if (!isset($state['travauxFund']['initialBudget'])) {
                $state['travauxFund']['initialBudget'] = 50000.00;
            }
        }

        return $state;
    }
}
