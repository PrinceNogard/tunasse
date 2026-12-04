<?php
declare(strict_types=1);

namespace Tunasse\Security;

/**
 * Device-Based Authentication & Household Isolation (Domus Pattern)
 * Authorizes trusted household devices via persistent HttpOnly token cookies,
 * Magic Pairing Links / QR Codes (?pair=TOKEN), and Master PIN fallback.
 * Unrecognized devices are isolated into an ephemeral demo environment.
 */
class DeviceAuthService
{
    public const COOKIE_NAME = 'tunasse_device_token';
    public const DEFAULT_MASTER_PIN = '1234';

    public static ?string $registryPathOverride = null;
    private static ?array $cachedCurrentDevice = null;

    public static function getRegistryPath(): string
    {
        if (self::$registryPathOverride !== null) {
            return self::$registryPathOverride;
        }
        return __DIR__ . '/../../data/devices_registry.json';
    }

    public static function resetCache(): void
    {
        self::$cachedCurrentDevice = null;
    }

    private static function loadRegistry(): array
    {
        $path = self::getRegistryPath();
        $dir = dirname($path);
        if (!is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }

        if (!file_exists($path)) {
            $init = [
                'masterPinHash' => password_hash(self::DEFAULT_MASTER_PIN, PASSWORD_DEFAULT),
                'authorizedDevices' => [],
                'pairingTokens' => [],
            ];
            self::saveRegistry($init);
            return $init;
        }

        $raw = @file_get_contents($path);
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($decoded)) {
            $decoded = [];
        }

        $changed = false;
        if (empty($decoded['masterPinHash'])) {
            $decoded['masterPinHash'] = password_hash(self::DEFAULT_MASTER_PIN, PASSWORD_DEFAULT);
            $changed = true;
        }
        if (!isset($decoded['authorizedDevices']) || !is_array($decoded['authorizedDevices'])) {
            $decoded['authorizedDevices'] = [];
            $changed = true;
        }
        if (!isset($decoded['pairingTokens']) || !is_array($decoded['pairingTokens'])) {
            $decoded['pairingTokens'] = [];
            $changed = true;
        }

        if ($changed) {
            self::saveRegistry($decoded);
        }

        return $decoded;
    }

    private static function saveRegistry(array $registry): bool
    {
        $path = self::getRegistryPath();
        $dir = dirname($path);
        if (!is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }
        $json = json_encode($registry, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        return @file_put_contents($path, $json, LOCK_EX) !== false;
    }

    public static function getMasterPinHash(): string
    {
        $reg = self::loadRegistry();
        return (string)$reg['masterPinHash'];
    }

    public static function verifyMasterPin(string $pin): bool
    {
        $cleanPin = trim($pin);
        if ($cleanPin === '') {
            return false;
        }
        return password_verify($cleanPin, self::getMasterPinHash());
    }

    public static function setMasterPin(string $newPin): bool
    {
        $cleanPin = trim($newPin);
        if (strlen($cleanPin) < 4) {
            return false;
        }
        $reg = self::loadRegistry();
        $reg['masterPinHash'] = password_hash($cleanPin, PASSWORD_DEFAULT);
        return self::saveRegistry($reg);
    }

    public static function getCurrentDevice(): ?array
    {
        if (self::$cachedCurrentDevice !== null) {
            return self::$cachedCurrentDevice;
        }

        $token = $_COOKIE[self::COOKIE_NAME] ?? null;
        if (empty($token) || !is_string($token)) {
            return null;
        }

        $reg = self::loadRegistry();
        $now = time();
        foreach ($reg['authorizedDevices'] as $idx => $dev) {
            if (hash_equals((string)($dev['deviceToken'] ?? ''), $token)) {
                $lastSeenTs = !empty($dev['lastSeenAt']) ? strtotime((string)$dev['lastSeenAt']) : 0;
                if ($now - $lastSeenTs > 300) {
                    $reg['authorizedDevices'][$idx]['lastSeenAt'] = date('Y-m-d H:i:s');
                    $reg['authorizedDevices'][$idx]['ipAddress'] = self::getClientIp();
                    self::saveRegistry($reg);
                    $dev = $reg['authorizedDevices'][$idx];
                }
                self::$cachedCurrentDevice = $dev;
                return $dev;
            }
        }

        return null;
    }

    public static function isAuthorized(): bool
    {
        if (getenv('TUNASSE_TEST_ENV') === '1' && empty($_COOKIE[self::COOKIE_NAME]) && self::getDeviceCount() === 0) {
            return true;
        }
        return self::getCurrentDevice() !== null;
    }

    public static function authorizeDevice(string $name, ?string $profileId = null, bool $isMaster = false): array
    {
        $reg = self::loadRegistry();
        $token = bin2hex(random_bytes(32));
        $deviceId = 'dev_' . bin2hex(random_bytes(6));
        $deviceName = trim($name) !== '' ? trim($name) : self::detectDeviceName();
        $nowStr = date('Y-m-d H:i:s');

        $entry = [
            'id' => $deviceId,
            'deviceToken' => $token,
            'deviceName' => $deviceName,
            'profileId' => ($profileId !== null && trim($profileId) !== '') ? trim($profileId) : null,
            'userAgent' => $_SERVER['HTTP_USER_AGENT'] ?? null,
            'ipAddress' => self::getClientIp(),
            'isMaster' => $isMaster,
            'createdAt' => $nowStr,
            'lastSeenAt' => $nowStr,
        ];

        $reg['authorizedDevices'][] = $entry;
        self::saveRegistry($reg);

        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
            (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https');

        $cookieExpire = time() + (86400 * 365 * 5);
        if (!headers_sent()) {
            setcookie(self::COOKIE_NAME, $token, [
                'expires' => $cookieExpire,
                'path' => '/',
                'secure' => $isHttps,
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
        }
        $_COOKIE[self::COOKIE_NAME] = $token;
        self::$cachedCurrentDevice = $entry;

        return $entry;
    }

    public static function createPairingToken(?string $profileId = null, ?string $suggestedName = null, int $ttlMinutes = 30): string
    {
        $reg = self::loadRegistry();
        $token = bin2hex(random_bytes(16));
        $currentDevice = self::getCurrentDevice();

        // Purge expired tokens cleanly
        $now = time();
        $reg['pairingTokens'] = array_values(array_filter(
            $reg['pairingTokens'],
            fn($pt) => empty($pt['usedAt']) && strtotime((string)($pt['expiresAt'] ?? '1970-01-01')) > $now
        ));

        $reg['pairingTokens'][] = [
            'token' => $token,
            'profileId' => ($profileId !== null && trim($profileId) !== '') ? trim($profileId) : null,
            'suggestedName' => ($suggestedName !== null && trim($suggestedName) !== '') ? trim($suggestedName) : null,
            'createdByDeviceId' => $currentDevice['id'] ?? null,
            'createdAt' => date('Y-m-d H:i:s'),
            'expiresAt' => date('Y-m-d H:i:s', $now + ($ttlMinutes * 60)),
            'usedAt' => null,
        ];

        self::saveRegistry($reg);
        return $token;
    }

    public static function consumePairingToken(string $token, ?string $customDeviceName = null): ?array
    {
        $cleanToken = trim($token);
        if ($cleanToken === '') {
            return null;
        }

        $reg = self::loadRegistry();
        $now = time();
        $matchedIndex = null;
        $matched = null;

        foreach ($reg['pairingTokens'] as $idx => $pt) {
            if (
                hash_equals((string)($pt['token'] ?? ''), $cleanToken)
                && empty($pt['usedAt'])
                && strtotime((string)($pt['expiresAt'] ?? '1970-01-01')) > $now
            ) {
                $matchedIndex = $idx;
                $matched = $pt;
                break;
            }
        }

        if ($matched === null) {
            return null;
        }

        $reg['pairingTokens'][$matchedIndex]['usedAt'] = date('Y-m-d H:i:s');
        self::saveRegistry($reg);

        $deviceName = ($customDeviceName !== null && trim($customDeviceName) !== '')
            ? trim($customDeviceName)
            : ($matched['suggestedName'] ?: self::detectDeviceName());

        return self::authorizeDevice($deviceName, $matched['profileId'] ?? null, false);
    }

    public static function unlockWithMasterPin(string $pin, ?string $deviceName = null): ?array
    {
        if (!self::verifyMasterPin($pin)) {
            return null;
        }
        $name = ($deviceName !== null && trim($deviceName) !== '') ? trim($deviceName) : self::detectDeviceName();
        return self::authorizeDevice($name, null, true);
    }

    public static function getAllDevices(): array
    {
        $reg = self::loadRegistry();
        $devices = $reg['authorizedDevices'];
        usort($devices, function ($a, $b) {
            $mCmp = (int)($b['isMaster'] ?? false) <=> (int)($a['isMaster'] ?? false);
            if ($mCmp !== 0) return $mCmp;
            return strcmp((string)($b['lastSeenAt'] ?? ''), (string)($a['lastSeenAt'] ?? ''));
        });
        return array_map(function ($d) {
            unset($d['deviceToken']); // Never leak device token in UI lists
            return $d;
        }, $devices);
    }

    public static function getDeviceCount(): int
    {
        $reg = self::loadRegistry();
        return count($reg['authorizedDevices']);
    }

    public static function revokeDevice(string $deviceId): bool
    {
        $reg = self::loadRegistry();
        $found = false;
        $revokedToken = null;
        $remaining = [];

        foreach ($reg['authorizedDevices'] as $dev) {
            if ((string)($dev['id'] ?? '') === $deviceId) {
                $found = true;
                $revokedToken = (string)($dev['deviceToken'] ?? '');
                continue;
            }
            $remaining[] = $dev;
        }

        if (!$found) {
            return false;
        }

        $reg['authorizedDevices'] = $remaining;
        self::saveRegistry($reg);

        if ($revokedToken !== '' && isset($_COOKIE[self::COOKIE_NAME]) && hash_equals($_COOKIE[self::COOKIE_NAME], $revokedToken)) {
            if (!headers_sent()) {
                setcookie(self::COOKIE_NAME, '', time() - 3600, '/');
            }
            unset($_COOKIE[self::COOKIE_NAME]);
            self::$cachedCurrentDevice = null;
        }

        return true;
    }

    public static function getBaseUrl(): string
    {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO'])) {
            $proto = strtolower(trim(explode(',', (string)$_SERVER['HTTP_X_FORWARDED_PROTO'])[0]));
            if (in_array($proto, ['https', 'http'], true)) {
                $scheme = $proto;
            }
        }
        $rawHost = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? ($_SERVER['HTTP_HOST'] ?? 'localhost:8085');
        $host = trim(explode(',', (string)$rawHost)[0]);
        $basePath = '';
        if (!empty($_SERVER['SCRIPT_NAME']) && basename($_SERVER['SCRIPT_NAME']) === 'index.php') {
            $dir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME']));
            if ($dir !== '/' && $dir !== '.' && !empty($dir)) {
                $basePath = '/' . trim($dir, '/');
            }
        } elseif (!empty($_SERVER['REQUEST_URI'])) {
            $path = parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '';
            if (preg_match('#^/(duobudget|tunasse)\b#i', $path, $m)) {
                $basePath = '/' . $m[1];
            }
        }
        return "{$scheme}://{$host}{$basePath}";
    }

    public static function getPairingUrl(string $token): string
    {
        return rtrim(self::getBaseUrl(), '/') . '/index.php?pair=' . urlencode($token);
    }

    public static function getQrImageUrl(string $data, int $size = 220): string
    {
        return 'https://api.qrserver.com/v1/create-qr-code/?size=' . $size . 'x' . $size . '&margin=10&format=png&data=' . urlencode($data);
    }

    public static function detectDeviceName(?string $userAgent = null): string
    {
        $ua = $userAgent ?: ($_SERVER['HTTP_USER_AGENT'] ?? '');
        if ($ua === '') {
            return 'Appareil Inconnu';
        }

        $device = 'Appareil';
        if (stripos($ua, 'iPhone') !== false) {
            $device = 'iPhone';
        } elseif (stripos($ua, 'iPad') !== false) {
            $device = 'iPad';
        } elseif (stripos($ua, 'Pixel') !== false) {
            $device = 'Google Pixel';
        } elseif (stripos($ua, 'Samsung') !== false || stripos($ua, 'SM-') !== false) {
            $device = 'Samsung Galaxy';
        } elseif (stripos($ua, 'Android') !== false) {
            $device = 'Smartphone Android';
        } elseif (stripos($ua, 'Macintosh') !== false || stripos($ua, 'Mac OS') !== false) {
            $device = 'Mac';
        } elseif (stripos($ua, 'Windows') !== false) {
            $device = 'PC Windows';
        } elseif (stripos($ua, 'Linux') !== false) {
            $device = 'PC Linux';
        }

        $browser = '';
        if (stripos($ua, 'Edg') !== false) {
            $browser = 'Edge';
        } elseif (stripos($ua, 'Chrome') !== false && stripos($ua, 'Android') !== false) {
            $browser = 'Chrome Mobile';
        } elseif (stripos($ua, 'Chrome') !== false) {
            $browser = 'Chrome';
        } elseif (stripos($ua, 'Safari') !== false && stripos($ua, 'Chrome') === false) {
            $browser = 'Safari';
        } elseif (stripos($ua, 'Firefox') !== false) {
            $browser = 'Firefox';
        }

        return $browser !== '' ? "{$device} ({$browser})" : $device;
    }

    private static function getClientIp(): string
    {
        foreach (['HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'HTTP_CLIENT_IP', 'REMOTE_ADDR'] as $header) {
            if (!empty($_SERVER[$header])) {
                $ips = explode(',', (string)$_SERVER[$header]);
                $cleanIp = trim($ips[0]);
                if (filter_var($cleanIp, FILTER_VALIDATE_IP)) {
                    return $cleanIp;
                }
            }
        }
        return '127.0.0.1';
    }
}
