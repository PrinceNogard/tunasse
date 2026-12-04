<?php
/** @var array $state */
/** @var bool $isDemoMode */
/** @var array $authorizedDevices */
/** @var array|null $currentDevice */
?>
    </main>

    <?php require __DIR__ . '/modals.php'; ?>

  </div>

  <!-- Hydration data from PHP backend -->
  <script>
    window.__IS_DEMO_MODE__ = <?= !empty($isDemoMode) ? 'true' : 'false' ?>;
    window.__CURRENT_DEVICE_ID__ = <?= json_encode($currentDevice['id'] ?? null) ?>;
    window.__AUTHORIZED_DEVICES__ = <?= json_encode($authorizedDevices ?? [], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?>;
    window.__INITIAL_STATE__ = <?= json_encode($state, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?>;
  </script>
  <script type="module" src="app.js?v=<?= filemtime(__DIR__ . '/../app.js') ?>"></script>
</body>
</html>
