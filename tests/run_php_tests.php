<?php
declare(strict_types=1);

require_once __DIR__ . '/../bootstrap.php';

use Tunasse\Utils\Format;
use Tunasse\Utils\CsvExporter;
use Tunasse\Finance\LoanCalculator;
use Tunasse\Finance\BudgetEngine;
use Tunasse\Finance\TravauxEngine;
use Tunasse\Storage\JsonStore;
use Tunasse\Security\DeviceAuthService;

class MiniAssert
{
    public static int $passed = 0;
    public static int $failed = 0;

    public static function same($expected, $actual, string $message = ''): void
    {
        if ($expected === $actual) {
            self::$passed++;
            echo "  ✔ $message\n";
        } else {
            self::$failed++;
            echo "  ❌ FAIL: $message (Expected: " . var_export($expected, true) . ", Got: " . var_export($actual, true) . ")\n";
        }
    }

    public static function floatNear(float $expected, float $actual, float $delta = 0.01, string $message = ''): void
    {
        if (abs($expected - $actual) <= $delta) {
            self::$passed++;
            echo "  ✔ $message\n";
        } else {
            self::$failed++;
            echo "  ❌ FAIL: $message (Expected ~$expected, Got $actual)\n";
        }
    }

    public static function true(bool $cond, string $message = ''): void
    {
        if ($cond) {
            self::$passed++;
            echo "  ✔ $message\n";
        } else {
            self::$failed++;
            echo "  ❌ FAIL: $message (Expected true)\n";
        }
    }
}

echo "=== Tunasse PHP Automated Test Suite ===\n\n";

// 1. Utils & Formatting
echo "▶ Format & Utils Tests:\n";
MiniAssert::same('0,00 €', Format::currency(0.0), 'Format::currency zero');
MiniAssert::same('1 382,00 €', Format::currency(1382.0), 'Format::currency 1382');
MiniAssert::same('-69,44 €', Format::currency(-69.44), 'Format::currency negative');
MiniAssert::same('15/10/2026', Format::dateFR('2026-10-15'), 'Format::dateFR standard ISO');
MiniAssert::same('', Format::dateFR(null), 'Format::dateFR null');
MiniAssert::same('"Hello ""World"""', Format::sanitizeCsvCell('Hello "World"'), 'Format::sanitizeCsvCell quotes escaping');
MiniAssert::true(str_starts_with(Format::hubUrl(), 'http'), 'Format::hubUrl returns valid HTTP(S) URL');

// 2. Loan Calculations
echo "\n▶ Loan Calculator Tests:\n";
$annuityZero = LoanCalculator::computeMonthlyAnnuity(12500.0, 0.0, 180);
MiniAssert::floatNear(69.4444, $annuityZero, 0.01, 'Loan annuity at 0% rate');

$annuityInt = LoanCalculator::computeMonthlyAnnuity(12500.0, 3.5, 180);
MiniAssert::floatNear(89.37, $annuityInt, 0.02, 'Loan annuity at 3.5% rate');

$simMetrics = LoanCalculator::calculate([
    'totalGift' => 25000.00,
    'userShare' => 50,
    'durationYears' => 15,
    'interestRate' => 0.0,
    'monthsPaid' => 8,
    'startMonth' => '2026-03',
    'method' => 'offset'
]);
MiniAssert::floatNear(12500.00, $simMetrics['borrowedAmount'], 0.01, 'Simulator borrowed amount');
MiniAssert::same(180, $simMetrics['totalMonths'], 'Simulator total months');
MiniAssert::floatNear(69.44, $simMetrics['monthlyPayment'], 0.01, 'Simulator monthly payment');
MiniAssert::floatNear(555.56, $simMetrics['capitalPaidSoFar'], 0.02, 'Simulator capital paid so far');
MiniAssert::floatNear(11944.44, $simMetrics['remainingCapital'], 0.02, 'Simulator remaining capital');
MiniAssert::same(8, LoanCalculator::computeElapsedMonths('2026-03', '2026-10'), 'Elapsed months 2026-03 to 2026-10');
MiniAssert::same(12, LoanCalculator::computeElapsedMonths('2025-10', '2026-09'), 'Elapsed months 2025-10 to 2026-09');
MiniAssert::same(0, LoanCalculator::computeElapsedMonths('2027-01', '2026-10'), 'Future start month yields 0 elapsed');


// 3. Budget Engine Tests
echo "\n▶ Budget Engine Tests:\n";
$defaultState = JsonStore::getDefaultState();
$lclSubtotals = BudgetEngine::calculateLclSubtotals($defaultState['lclItems']);
MiniAssert::floatNear(1222.00, $lclSubtotals['creditSubtotal'], 0.01, 'LCL credit subtotal');
MiniAssert::floatNear(110.00, $lclSubtotals['taxeSubtotal'], 0.01, 'LCL taxe subtotal');
MiniAssert::floatNear(50.00, $lclSubtotals['maintSubtotal'], 0.01, 'LCL maintenance subtotal');
MiniAssert::floatNear(1382.00, $lclSubtotals['lclTotal'], 0.01, 'LCL total monthly');
MiniAssert::floatNear(16584.00, $lclSubtotals['lclAnnual'], 0.01, 'LCL annual total');

$split50 = BudgetEngine::calculateSplitRatios($defaultState['profiles'], '50');
MiniAssert::same(0.5, $split50['p1Ratio'], '50/50 split p1 ratio');
MiniAssert::same(0.5, $split50['p2Ratio'], '50/50 split p2 ratio');

$splitInc = BudgetEngine::calculateSplitRatios($defaultState['profiles'], 'income');
MiniAssert::floatNear(0.52, $splitInc['p1Ratio'], 0.01, 'Income split p1 ratio (2600 / 5000)');

$budgets = BudgetEngine::calculate($defaultState);
MiniAssert::floatNear(1382.00, $budgets['lclTotal'], 0.01, 'Master budget LCL total');
MiniAssert::floatNear(1155.00, $budgets['revolutBudgetTotal'], 0.01, 'Master budget Revolut total');
MiniAssert::floatNear(2537.00, $budgets['globalMonthlyBudget'], 0.01, 'Master global monthly budget');
MiniAssert::floatNear(30444.00, $budgets['globalAnnualBudget'], 0.01, 'Master global annual budget');
MiniAssert::floatNear(1337.94, $budgets['split']['p1Total'], 0.02, 'Axel net monthly total contribution');
MiniAssert::floatNear(1199.06, $budgets['split']['p2Total'], 0.02, 'Ariane net monthly total contribution');

// LCL Split Percentage Tests
$lclSplit50 = BudgetEngine::calculateLclRatios($defaultState['profiles'], ['mode' => '50', 'p1Percent' => 50, 'p2Percent' => 50]);
MiniAssert::same(0.5, $lclSplit50['p1Ratio'], 'LCL 50/50 split p1 ratio');
MiniAssert::same(0.5, $lclSplit50['p2Ratio'], 'LCL 50/50 split p2 ratio');

$lclSplitCustom = BudgetEngine::calculateLclRatios($defaultState['profiles'], ['mode' => 'custom', 'p1Percent' => 60]);
MiniAssert::floatNear(0.60, $lclSplitCustom['p1Ratio'], 0.01, 'LCL 60/40 custom split p1 ratio');
MiniAssert::floatNear(0.40, $lclSplitCustom['p2Ratio'], 0.01, 'LCL 60/40 custom split p2 ratio');

$stateCustomLcl = $defaultState;
$stateCustomLcl['lclSplit'] = ['mode' => 'custom', 'p1Percent' => 60, 'p2Percent' => 40];
$stateCustomLcl['simulator']['monthlyPayment'] = 0; // Test without loan offset
$stateCustomLcl['simulator']['totalGift'] = 0;
$budgetsCustomLcl = BudgetEngine::calculate($stateCustomLcl);
MiniAssert::floatNear(1382.00 * 0.60, $budgetsCustomLcl['split']['p1Lcl'], 0.01, 'Axel LCL base share at 60%');
MiniAssert::floatNear(1382.00 * 0.40, $budgetsCustomLcl['split']['p2Lcl'], 0.01, 'Ariane LCL base share at 40%');

// Revolut Split Percentage Tests
$revSplit50 = BudgetEngine::calculateRevolutRatios($defaultState['profiles'], ['mode' => '50', 'p1Percent' => 50, 'p2Percent' => 50]);
MiniAssert::same(0.5, $revSplit50['p1Ratio'], 'Revolut 50/50 split p1 ratio');
MiniAssert::same(0.5, $revSplit50['p2Ratio'], 'Revolut 50/50 split p2 ratio');

$revSplitCustom = BudgetEngine::calculateRevolutRatios($defaultState['profiles'], ['mode' => 'custom', 'p1Percent' => 60]);
MiniAssert::floatNear(0.60, $revSplitCustom['p1Ratio'], 0.01, 'Revolut 60/40 custom split p1 ratio');
MiniAssert::floatNear(0.40, $revSplitCustom['p2Ratio'], 0.01, 'Revolut 60/40 custom split p2 ratio');

$stateCustomRev = $defaultState;
$stateCustomRev['revolutSplit'] = ['mode' => 'custom', 'p1Percent' => 60, 'p2Percent' => 40];
$budgetsCustomRev = BudgetEngine::calculate($stateCustomRev);
MiniAssert::floatNear(1155.00 * 0.60, $budgetsCustomRev['split']['p1Rev'], 0.01, 'Axel Revolut share at 60%');
MiniAssert::floatNear(1155.00 * 0.40, $budgetsCustomRev['split']['p2Rev'], 0.01, 'Ariane Revolut share at 40%');

// Combined LCL 70/30 & Revolut 60/40 Split Test with Loan Compensation
$stateCombined = $defaultState;
$stateCombined['lclSplit'] = ['mode' => 'custom', 'p1Percent' => 70, 'p2Percent' => 30];
$stateCombined['revolutSplit'] = ['mode' => 'custom', 'p1Percent' => 60, 'p2Percent' => 40];
$budgetsCombined = BudgetEngine::calculate($stateCombined);

$expectedGlobal = $budgetsCombined['globalMonthlyBudget'];
$sumPartnerTotals = $budgetsCombined['p1Contrib']['total'] + $budgetsCombined['p2Contrib']['total'];
MiniAssert::floatNear($expectedGlobal, $sumPartnerTotals, 0.01, 'Combined splits: Axel + Ariane === Global Monthly Budget');
MiniAssert::floatNear(1382.00, $budgetsCombined['p1Contrib']['lcl'] + $budgetsCombined['p2Contrib']['lcl'], 0.01, 'Combined splits: Axel LCL + Ariane LCL === Total LCL');
MiniAssert::floatNear(1155.00, $budgetsCombined['p1Contrib']['rev'] + $budgetsCombined['p2Contrib']['rev'], 0.01, 'Combined splits: Axel Rev + Ariane Rev === Total Revolut');
MiniAssert::floatNear(1036.84, $budgetsCombined['p1Contrib']['lcl'], 0.01, 'Axel LCL 70% + loan offset (+69.44)');
MiniAssert::floatNear(345.16, $budgetsCombined['p2Contrib']['lcl'], 0.01, 'Ariane LCL 30% - loan offset (-69.44)');
MiniAssert::floatNear(693.00, $budgetsCombined['p1Contrib']['rev'], 0.01, 'Axel Revolut 60%');
MiniAssert::floatNear(462.00, $budgetsCombined['p2Contrib']['rev'], 0.01, 'Ariane Revolut 40%');

// 4. Travaux 50 000 € Envelope Tests
echo "\n▶ Travaux 50 000 € Envelope Tests:\n";
$travaux = TravauxEngine::calculate($defaultState);
MiniAssert::floatNear(50000.00, $travaux['initialBudget'], 0.01, 'Travaux initial budget 50 000 €');
MiniAssert::floatNear(5302.00, $travaux['totalAxel'], 0.01, 'Axel total advanced travaux');
MiniAssert::floatNear(7812.85, $travaux['totalAriane'], 0.01, 'Ariane total advanced travaux');
MiniAssert::floatNear(13114.85, $travaux['totalConsumed'], 0.01, 'Total consumed 13 114,85 €');
MiniAssert::floatNear(36885.15, $travaux['remainingBudget'], 0.01, 'Remaining envelope budget 36 885,15 €');
MiniAssert::floatNear(2510.85, $travaux['advanceDelta'], 0.01, 'Ariane advance delta (+2 510,85 €)');
MiniAssert::floatNear(6557.43, $travaux['target50Share'], 0.01, '50/50 target per partner');
MiniAssert::floatNear(1255.43, $travaux['axelOwesAriane50'], 0.01, 'Axel owes Ariane for 50/50 par');
MiniAssert::floatNear(50000.00, $travaux['totalAllocatedLots'], 0.01, 'Default allocated lots sum 50 000 €');
MiniAssert::floatNear(0.00, $travaux['unallocatedBudget'], 0.01, 'Default unallocated reserve 0 €');
MiniAssert::floatNear(36885.15, $travaux['lotsRemaining'], 0.01, 'Default remaining on lots 36 885,15 €');

// Test with partial lot allocation (e.g., lots planned for 45 000 € out of 50 000 €)
$partialState = $defaultState;
$partialState['travauxFund']['lots'][6]['allocatedBudget'] = 0.0; // remove 5000 reserve -> 45 000
$partialTravaux = TravauxEngine::calculate($partialState);
MiniAssert::floatNear(45000.00, $partialTravaux['totalAllocatedLots'], 0.01, 'Partial allocated lots sum 45 000 €');
MiniAssert::floatNear(5000.00, $partialTravaux['unallocatedBudget'], 0.01, 'Unallocated envelope reserve 5 000 €');
MiniAssert::floatNear(31885.15, $partialTravaux['lotsRemaining'], 0.01, 'Remaining on allocated lots 31 885,15 €');

// 5. CSV Export Tests
echo "\n▶ CSV Export Tests:\n";
$csv = CsvExporter::generateTravauxCsv($defaultState);
MiniAssert::true(str_starts_with($csv, "\xEF\xBB\xBF"), 'CSV has UTF-8 BOM');
MiniAssert::true(str_contains($csv, 'Toiture Roman Avance'), 'CSV contains item reason');
MiniAssert::true(str_contains($csv, '13114,85'), 'CSV contains total consumed row');

// 6. JsonStore Tests
echo "\n▶ JsonStore Tests:\n";
$testStorePath = sys_get_temp_dir() . '/tunasse_test_store.json';
@unlink($testStorePath);
$store = new JsonStore($testStorePath);
$loaded = $store->load();
MiniAssert::same(2, count($loaded['profiles']), 'JsonStore loaded default profiles');
$loaded['splitRule'] = 'income';
$store->save($loaded);
$reloaded = $store->load();
MiniAssert::same('income', $reloaded['splitRule'], 'JsonStore persistence verified');

// Test automatic rolling backup on overwrite
$loaded['splitRule'] = '50';
$store->save($loaded);
$backups = $store->listBackups();
MiniAssert::true(count($backups) >= 1, 'JsonStore creates automated rolling backup on save');
@unlink($testStorePath);
foreach ($backups as $b) { @unlink($b['path']); }

// 7. Automated Banking (GoCardless Client) Tests
echo "\n▶ Automated Banking (GoCardless DSP2) Tests:\n";
$bankClient = new \Tunasse\Banking\GoCardlessClient();
MiniAssert::true(!$bankClient->isConfigured(), 'Client correctly unconfigured by default');
$req = $bankClient->createRequisition(\Tunasse\Banking\GoCardlessClient::INSTITUTION_LCL, 'http://127.0.0.1/callback', 'test_ref');
MiniAssert::true(!empty($req['link']), 'Requisition generates valid authorization link');
MiniAssert::same(\Tunasse\Banking\GoCardlessClient::INSTITUTION_LCL, $req['institution_id'], 'Requisition targets LCL');
$balances = $bankClient->getAccountBalances('sim_acc_lcl_01');
MiniAssert::same('1450.20', $balances['balances'][0]['balanceAmount']['amount'], 'Balances correctly retrieved');
$testState = [
    'banking' => [
        'accounts' => [
            ['id' => 'sim_acc_lcl_01', 'name' => 'Compte LCL', 'institution_id' => 'LCL_FR_CL42']
        ]
    ]
];
$syncRes = $bankClient->syncAll($testState);
MiniAssert::same(1, $syncRes['synced_accounts'], 'SyncAll updates registered accounts');
MiniAssert::floatNear(1450.20, (float)$testState['banking']['accounts'][0]['last_balance'], 0.01, 'Account live balance updated');

// 8. Personal Expenses & Account Summary Tests
echo "\n▶ Personal Expenses & Accounts Tests:\n";
$personalItems = [
    ['id' => 'pers-1', 'ownerId' => 'p1', 'label' => 'Forfait Mobile', 'category' => 'Télécoms & Abos', 'amount' => 19.99],
    ['id' => 'pers-2', 'ownerId' => 'p1', 'label' => 'Salle de sport', 'category' => 'Sport & Loisirs', 'amount' => 40.00],
    ['id' => 'pers-3', 'ownerId' => 'p2', 'label' => 'Pass Navigo', 'category' => 'Transport & Auto', 'amount' => 86.40],
];
$masterBudgetsForPers = BudgetEngine::calculate($defaultState);
$persSummary = BudgetEngine::calculatePersonalSummary($defaultState['profiles'], $masterBudgetsForPers, $personalItems);
$expectedP1Lcl = round($masterBudgetsForPers['lclTotal'] * $masterBudgetsForPers['lclRatios']['p1Ratio'], 2);
$expectedP2Lcl = round($masterBudgetsForPers['lclTotal'] - $expectedP1Lcl, 2);
MiniAssert::floatNear(59.99, $persSummary['p1']['personalTotal'], 0.01, 'Axel personal expenses total is 59.99');
MiniAssert::floatNear(86.40, $persSummary['p2']['personalTotal'], 0.01, 'Ariane personal expenses total is 86.40');
MiniAssert::floatNear($expectedP1Lcl, $persSummary['p1']['sharedLcl'], 0.01, 'Axel sharedLcl matches exact LCL package ratio');
MiniAssert::floatNear($expectedP2Lcl, $persSummary['p2']['sharedLcl'], 0.01, 'Ariane sharedLcl matches exact LCL package ratio');
MiniAssert::floatNear($masterBudgetsForPers['p1Contrib']['rev'], $persSummary['p1']['sharedRevolut'], 0.01, 'Axel sharedRevolut matches Revolut contrib');
MiniAssert::floatNear($persSummary['p1']['sharedTotal'], $persSummary['p1']['sharedLcl'] + $persSummary['p1']['sharedRevolut'] + $persSummary['p1']['sharedDirectLoan'], 0.01, 'Axel shared components sum exactly to sharedTotal');
MiniAssert::floatNear($persSummary['p1']['income'] - $persSummary['p1']['sharedTotal'] - 59.99, $persSummary['p1']['resteAVivre'], 0.01, 'Axel reste a vivre matches exact deduction');
MiniAssert::floatNear($persSummary['p2']['income'] - $persSummary['p2']['sharedTotal'] - 86.40, $persSummary['p2']['resteAVivre'], 0.01, 'Ariane reste a vivre matches exact deduction');
MiniAssert::same(2, $persSummary['p1']['itemsCount'], 'Axel has 2 personal expenses');
MiniAssert::same(1, $persSummary['p2']['itemsCount'], 'Ariane has 1 personal expense');

// 6. Test DeviceAuthService (PIN, Pairing Tokens, Revocation, Detection)
echo "\n▶ Testing DeviceAuthService...\n";
$tmpDevicesFile = sys_get_temp_dir() . '/tunasse_test_devices_' . uniqid() . '.json';
DeviceAuthService::$registryPathOverride = $tmpDevicesFile;
DeviceAuthService::resetCache();
unset($_COOKIE[DeviceAuthService::COOKIE_NAME]);
$prevTestEnv = getenv('TUNASSE_TEST_ENV');
putenv('TUNASSE_TEST_ENV=0');

MiniAssert::same(true, DeviceAuthService::verifyMasterPin('1234'), 'Default master PIN 1234 verifies');
MiniAssert::same(false, DeviceAuthService::verifyMasterPin('9999'), 'Wrong master PIN fails');
MiniAssert::same(false, DeviceAuthService::isAuthorized(), 'Visitor without cookie is not authorized (demo mode)');
MiniAssert::same(null, DeviceAuthService::unlockWithMasterPin('0000', 'Intruder'), 'Unlock fails with bad PIN');
$masterDev = DeviceAuthService::unlockWithMasterPin('1234', 'PC Test');
MiniAssert::same(true, is_array($masterDev) && !empty($masterDev['isMaster']), 'Unlock succeeds with default PIN');
MiniAssert::same(true, DeviceAuthService::isAuthorized(), 'Device becomes authorized immediately via cookie');

MiniAssert::same(false, DeviceAuthService::setMasterPin('12'), 'Master PIN shorter than 4 chars is rejected');
MiniAssert::same(true, DeviceAuthService::setMasterPin('5678'), 'Master PIN can be updated');
MiniAssert::same(true, DeviceAuthService::verifyMasterPin('5678'), 'New master PIN verifies');
MiniAssert::same(false, DeviceAuthService::verifyMasterPin('1234'), 'Old master PIN no longer verifies');

$pairingToken = DeviceAuthService::createPairingToken('p2', 'iPhone Test', 30);
MiniAssert::same(true, is_string($pairingToken) && strlen($pairingToken) >= 16, 'Pairing token generated');
unset($_COOKIE[DeviceAuthService::COOKIE_NAME]);
DeviceAuthService::resetCache();
$pairedDev = DeviceAuthService::consumePairingToken($pairingToken);
MiniAssert::same(true, is_array($pairedDev) && $pairedDev['profileId'] === 'p2', 'Single-use pairing token authorizes device with linked profile');
MiniAssert::same(null, DeviceAuthService::consumePairingToken($pairingToken), 'Consumed pairing token cannot be reused');

$allDevs = DeviceAuthService::getAllDevices();
MiniAssert::same(2, count($allDevs), 'Registry lists 2 authorized devices');
MiniAssert::same(false, array_key_exists('deviceToken', $allDevs[0]), 'Device list masks secret deviceToken');
MiniAssert::same(true, DeviceAuthService::revokeDevice($pairedDev['id']), 'Revoking paired device succeeds');
MiniAssert::same(false, DeviceAuthService::isAuthorized(), 'Revoked device loses authorization');

MiniAssert::same('iPhone', DeviceAuthService::detectDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'Detects iPhone user agent');
MiniAssert::same('PC Windows', DeviceAuthService::detectDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Detects Windows PC user agent');

unset($_COOKIE[DeviceAuthService::COOKIE_NAME]);
if ($prevTestEnv !== false) {
    putenv('TUNASSE_TEST_ENV=' . $prevTestEnv);
} else {
    putenv('TUNASSE_TEST_ENV');
}
DeviceAuthService::$registryPathOverride = null;
DeviceAuthService::resetCache();
@unlink($tmpDevicesFile);

// 7. Test JsonStore Demo Mode Isolation
echo "\n▶ Testing JsonStore Demo Isolation...\n";
$tmpRealFile = sys_get_temp_dir() . '/tunasse_real_' . uniqid() . '.json';
$tmpDemoFile = sys_get_temp_dir() . '/tunasse_demo_' . uniqid() . '.json';
$realStore = new JsonStore($tmpRealFile, false);
$realState = $realStore->load();
$realState['profiles'][0]['name'] = 'Axel Réel';
$realStore->save($realState);

$demoStore = new JsonStore($tmpDemoFile, true);
$demoState = $demoStore->load();
MiniAssert::same(true, $demoStore->isDemo(), 'Demo JsonStore reports isDemo = true');
MiniAssert::same('Camille (Démo)', $demoState['profiles'][0]['name'], 'Demo store uses isolated demo persona Camille');
$demoState['profiles'][0]['name'] = 'Visiteur Éphémère';
$demoStore->save($demoState);

$realReloaded = $realStore->load();
MiniAssert::same('Axel Réel', $realReloaded['profiles'][0]['name'], 'Real store remains completely untouched by demo edits');

$demoReset = $demoStore->resetDemo();
MiniAssert::same('Camille (Démo)', $demoReset['profiles'][0]['name'], 'resetDemo restores pristine demo state');
@unlink($tmpRealFile);
@unlink($tmpDemoFile);

echo "\n" . str_repeat('=', 40) . "\n";
echo "Tests Passed: " . MiniAssert::$passed . "\n";
echo "Tests Failed: " . MiniAssert::$failed . "\n";
echo str_repeat('=', 40) . "\n";

exit(MiniAssert::$failed > 0 ? 1 : 0);
