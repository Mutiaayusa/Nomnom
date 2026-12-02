<?php
require_once __DIR__ . '/koneksi.php';

function isValidAdminPassword($password) {
    if (!is_string($password) || strlen($password) > 72) {
        return false;
    }

    $characters = [];
    $characterCount = preg_match_all('/./us', $password, $characters);
    return $characterCount !== false && $characterCount >= 12;
}

/**
 * Rate limiter berbasis file temp untuk mencegah brute-force login admin
 */
function getLoginRateLimitPath() {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return rtrim(sys_get_temp_dir(), '\\/') . DIRECTORY_SEPARATOR . 'nomnom_login_' . hash('sha256', $ip) . '.json';
}

function checkLoginRateLimit($maxAttempts = 5, $windowSeconds = 600) {
    $path = getLoginRateLimitPath();
    if (!is_file($path)) {
        return 0;
    }
    $fp = @fopen($path, 'c+');
    if (!$fp) {
        return 0;
    }
    try {
        if (!flock($fp, LOCK_SH)) {
            return 0;
        }
        $raw = stream_get_contents($fp);
        $data = json_decode($raw ?: '[]', true);
        if (!is_array($data)) {
            return 0;
        }
        $cutoff = time() - $windowSeconds;
        $recent = array_values(array_filter($data, static function ($ts) use ($cutoff) {
            return is_int($ts) && $ts >= $cutoff;
        }));
        if (count($recent) >= $maxAttempts) {
            $retryAfter = ($recent[0] + $windowSeconds) - time();
            return max(1, $retryAfter);
        }
        return 0;
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function recordLoginFailure($windowSeconds = 600) {
    $path = getLoginRateLimitPath();
    $fp = @fopen($path, 'c+');
    if (!$fp) {
        return;
    }
    try {
        if (!flock($fp, LOCK_EX)) {
            return;
        }
        $raw = stream_get_contents($fp);
        $data = json_decode($raw ?: '[]', true);
        if (!is_array($data)) {
            $data = [];
        }
        $cutoff = time() - $windowSeconds;
        $recent = array_values(array_filter($data, static function ($ts) use ($cutoff) {
            return is_int($ts) && $ts >= $cutoff;
        }));
        $recent[] = time();
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($recent));
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function clearLoginFailures() {
    $path = getLoginRateLimitPath();
    if (is_file($path)) {
        @unlink($path);
    }
}

$action = $_GET['action'] ?? '';
$input = getJsonInput();

if (in_array($action, ['setup', 'login', 'logout', 'change_password'], true)
    && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(false, null, 'Metode tidak diizinkan.', 405);
}

// 1. CEK STATUS LOGIN
if ($action === 'check') {
    try {
        $isLogged = !empty($_SESSION['admin_logged']);
        $hasAdmin = (bool) $pdo->query('SELECT EXISTS(SELECT 1 FROM `admin`)')->fetchColumn();
        jsonResponse(true, [
            'isLoggedIn' => $isLogged,
            'hasAdmin' => $hasAdmin,
            'username' => $_SESSION['admin_username'] ?? '',
            'csrfToken' => getCsrfToken()
        ]);
    } catch (PDOException $e) {
        error_log('Admin status check failed: ' . $e->getMessage());
        jsonResponse(false, null, 'Tabel database admin belum siap. Pastikan database.sql sudah diimpor.', 500);
    }
}

// 2. SETUP ADMIN PERTAMA, HANYA SAAT BELUM ADA AKUN
if ($action === 'setup') {
    requireCsrfToken();

    $usernameInput = $input['username'] ?? '';
    $username = is_string($usernameInput) ? trim($usernameInput) : '';
    $password = $input['password'] ?? '';
    $confirmPassword = $input['confirm_password'] ?? '';
    $setupKey = $input['setup_key'] ?? '';
    $expectedSetupKey = getenv('RahasiKecilMenujuNomNom2026Gemilang');

    if (!$username || strlen($username) > 50) {
        jsonResponse(false, null, 'Username wajib diisi dan maksimal 50 karakter.', 400);
    }
    if (!is_string($expectedSetupKey) || strlen($expectedSetupKey) < 32) {
        jsonResponse(false, null, 'Setup admin belum dikonfigurasi di server.', 503);
    }
    if (!is_string($setupKey) || !hash_equals($expectedSetupKey, $setupKey)) {
        jsonResponse(false, null, 'Kunci setup admin tidak valid.', 403);
    }
    if (!isValidAdminPassword($password)) {
        jsonResponse(false, null, 'Password harus 12 karakter atau lebih dan maksimal 72 byte.', 400);
    }
    if (!is_string($confirmPassword) || !hash_equals($password, $confirmPassword)) {
        jsonResponse(false, null, 'Konfirmasi password tidak cocok.', 400);
    }

    $setupLock = (int) $pdo->query("SELECT GET_LOCK('nomnom_admin_setup', 5)")->fetchColumn();
    if ($setupLock !== 1) {
        jsonResponse(false, null, 'Setup admin sedang diproses. Coba lagi.', 503);
    }

    $hasAdmin = false;
    try {
        $hasAdmin = (bool) $pdo->query('SELECT EXISTS(SELECT 1 FROM `admin`)')->fetchColumn();
        if (!$hasAdmin) {
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare('INSERT INTO `admin` (`username`, `password`) VALUES (?, ?)');
            $stmt->execute([$username, $hash]);
        }
    } finally {
        $pdo->query("SELECT RELEASE_LOCK('nomnom_admin_setup')");
    }

    if ($hasAdmin) {
        jsonResponse(false, null, 'Akun admin sudah dibuat. Silakan login.', 409);
    }

    session_regenerate_id(true);
    $_SESSION['admin_logged'] = true;
    $_SESSION['admin_id'] = $pdo->lastInsertId();
    $_SESSION['admin_username'] = $username;
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

    jsonResponse(true, [
        'username' => $username,
        'csrfToken' => $_SESSION['csrf_token']
    ], 'Akun admin berhasil dibuat.');
}

// 3. LOGIN ADMIN
if ($action === 'login') {
    requireCsrfToken();

    $retryAfter = checkLoginRateLimit();
    if ($retryAfter > 0) {
        $minutes = (int) ceil($retryAfter / 60);
        jsonResponse(false, null, "Terlalu banyak percobaan login gagal. Coba lagi dalam {$minutes} menit.", 429);
    }

    $usernameInput = $input['username'] ?? '';
    $username = is_string($usernameInput) ? trim($usernameInput) : '';
    $password = $input['password'] ?? '';

    if (!$username || !is_string($password) || $password === '') {
        jsonResponse(false, null, 'Username dan password wajib diisi!', 400);
    }

    $stmt = $pdo->prepare('SELECT * FROM `admin` WHERE `username` = ? LIMIT 1');
    $stmt->execute([$username]);
    $admin = $stmt->fetch();

    if ($admin && password_verify($password, $admin['password'])) {
        clearLoginFailures();
        session_regenerate_id(true);
        $_SESSION['admin_logged'] = true;
        $_SESSION['admin_id'] = $admin['id'];
        $_SESSION['admin_username'] = $admin['username'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        jsonResponse(true, [
            'username' => $admin['username'],
            'csrfToken' => $_SESSION['csrf_token']
        ], 'Login admin berhasil!');
    }

    recordLoginFailure();
    jsonResponse(false, null, 'Username atau password salah!', 401);
}

// 4. LOGOUT ADMIN
if ($action === 'logout') {
    requireCsrfToken();

    unset($_SESSION['admin_logged'], $_SESSION['admin_id'], $_SESSION['admin_username'], $_SESSION['csrf_token']);
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'] ?? 'Lax',
        ]);
    }
    session_destroy();
    jsonResponse(true, null, 'Berhasil keluar dari sesi admin.');
}

// 5. GANTI PASSWORD ADMIN
if ($action === 'change_password') {
    requireAdminAuth();

    $currentPass = $input['current_password'] ?? '';
    $newPass = $input['new_password'] ?? '';
    $confirmPass = $input['confirm_password'] ?? '';

    if (!is_string($currentPass) || $currentPass === '') {
        jsonResponse(false, null, 'Password admin saat ini wajib diisi.', 400);
    }
    if (!isValidAdminPassword($newPass)) {
        jsonResponse(false, null, 'Password baru harus 12 karakter atau lebih dan maksimal 72 byte.', 400);
    }
    if (!is_string($confirmPass) || !hash_equals($newPass, $confirmPass)) {
        jsonResponse(false, null, 'Konfirmasi password baru tidak cocok.', 400);
    }

    $stmtCheck = $pdo->prepare('SELECT `id`, `password` FROM `admin` WHERE `username` = ? LIMIT 1');
    $stmtCheck->execute([$_SESSION['admin_username']]);
    $admin = $stmtCheck->fetch();
    if (!$admin || !password_verify($currentPass, $admin['password'])) {
        jsonResponse(false, null, 'Password saat ini tidak sesuai.', 403);
    }

    $hash = password_hash($newPass, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('UPDATE `admin` SET `password` = ? WHERE `id` = ?');
    $stmt->execute([$hash, $admin['id']]);

    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

    jsonResponse(true, ['csrfToken' => $_SESSION['csrf_token']], 'Password admin berhasil diperbarui!');
}

jsonResponse(false, null, 'Aksi tidak dikenali', 400);
