<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DuoBudget • Gestion Financière de Couple & Prêt Familial</title>
  <meta name="description" content="Application complète de gestion financière pour couple : comptes joints LCL et Revolut, égaliseur de prêt familial et enveloppe travaux 50 000 €.">

  <!-- Google Fonts: Inter & Outfit -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Outfit:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">

  <script type="importmap">
  <?= json_encode(['imports' => [
    './js/utils.js' => './js/utils.js?v=' . (int)@filemtime(__DIR__ . '/../js/utils.js'),
    './js/finance.js' => './js/finance.js?v=' . (int)@filemtime(__DIR__ . '/../js/finance.js'),
    './js/state.js' => './js/state.js?v=' . (int)@filemtime(__DIR__ . '/../js/state.js'),
    './js/travaux-ui.js' => './js/travaux-ui.js?v=' . (int)@filemtime(__DIR__ . '/../js/travaux-ui.js'),
    './js/sankey.js' => './js/sankey.js?v=' . (int)@filemtime(__DIR__ . '/../js/sankey.js'),
    './js/dom.js' => './js/dom.js?v=' . (int)@filemtime(__DIR__ . '/../js/dom.js'),
    './js/simulator-ui.js' => './js/simulator-ui.js?v=' . (int)@filemtime(__DIR__ . '/../js/simulator-ui.js'),
    './js/travaux-view.js' => './js/travaux-view.js?v=' . (int)@filemtime(__DIR__ . '/../js/travaux-view.js'),
    './js/accounts-view.js' => './js/accounts-view.js?v=' . (int)@filemtime(__DIR__ . '/../js/accounts-view.js'),
    './js/sankey-view.js' => './js/sankey-view.js?v=' . (int)@filemtime(__DIR__ . '/../js/sankey-view.js'),
    './js/profiles-view.js' => './js/profiles-view.js?v=' . (int)@filemtime(__DIR__ . '/../js/profiles-view.js'),
    './js/device-security.js' => './js/device-security.js?v=' . (int)@filemtime(__DIR__ . '/../js/device-security.js'),
    './js/modals-controller.js' => './js/modals-controller.js?v=' . (int)@filemtime(__DIR__ . '/../js/modals-controller.js'),
    './js/banking-sync.js' => './js/banking-sync.js?v=' . (int)@filemtime(__DIR__ . '/../js/banking-sync.js'),
  ]], JSON_UNESCAPED_SLASHES) ?>
  </script>
  <link rel="stylesheet" href="styles.css?v=<?= (int)@filemtime(__DIR__ . '/../styles.css') ?>">
  <link rel="stylesheet" href="css/dashboard.css?v=<?= (int)@filemtime(__DIR__ . '/../css/dashboard.css') ?>">
  <link rel="stylesheet" href="css/simulator.css?v=<?= (int)@filemtime(__DIR__ . '/../css/simulator.css') ?>">
  <link rel="stylesheet" href="css/accounts.css?v=<?= (int)@filemtime(__DIR__ . '/../css/accounts.css') ?>">
  <link rel="stylesheet" href="css/travaux.css?v=<?= (int)@filemtime(__DIR__ . '/../css/travaux.css') ?>">
  <link rel="stylesheet" href="css/sankey-profiles.css?v=<?= (int)@filemtime(__DIR__ . '/../css/sankey-profiles.css') ?>">
</head>
<body>
  <div class="app-container">
