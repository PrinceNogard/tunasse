<?php
declare(strict_types=1);

/**
 * DuoBudget • Entry Point (PHP 8.4 Native MVC Controller)
 * 
 * Server-side renders the full financial management application, pre-computes
 * all financial algorithms, and hydrates the client with atomic persistent state.
 */

require_once __DIR__ . '/bootstrap.php';

if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
    @session_start();
}

use Tunasse\Storage\JsonStore;
use Tunasse\Finance\BudgetEngine;
use Tunasse\Finance\TravauxEngine;
use Tunasse\Finance\LoanCalculator;

// 1. Load persistent application state from JSON store
$store = new JsonStore();
$state = $store->load();

// Resolve active profile (Domus-style session/cookie + state fallback)
$isLoggedOut = !empty($_SESSION['is_logged_out']);
if ($isLoggedOut) {
    $activeProfileId = '';
} else {
    $cookieId = isset($_COOKIE['current_profile_id']) ? (string)$_COOKIE['current_profile_id'] : '';
    $sessionId = isset($_SESSION['current_profile_id']) ? (string)$_SESSION['current_profile_id'] : '';
    $activeProfileId = $sessionId !== '' ? $sessionId : ($cookieId !== '' ? $cookieId : (string)($state['activeProfileId'] ?? ($state['profiles'][0]['id'] ?? 'p1')));
}
$state['activeProfileId'] = $activeProfileId;

// 2. Compute domain financial logic via PHP engines
$budgets = BudgetEngine::calculate($state);
$travaux = TravauxEngine::calculate($state);
$personalSummary = BudgetEngine::calculatePersonalSummary($state['profiles'] ?? [], $budgets, $state['personalExpenses'] ?? []);

$simulator = LoanCalculator::calculate($state['simulator'] ?? []);

// 3. Render HTML views via modular PHP templates
require __DIR__ . '/templates/head.php';
require __DIR__ . '/templates/header.php';

echo "\n    <!-- MAIN VIEW CONTAINER -->\n    <main class=\"main-content\">\n";

require __DIR__ . '/templates/tab_dashboard.php';
require __DIR__ . '/templates/tab_simulator.php';
require __DIR__ . '/templates/tab_lcl.php';
require __DIR__ . '/templates/tab_revolut.php';
require __DIR__ . '/templates/tab_travaux.php';
require __DIR__ . '/templates/tab_profiles.php';

require __DIR__ . '/templates/footer.php';
