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
            'username' => $_SESSION['admin_username'] ?? ''
        ]);
    } catch (PDOException $e) {
        error_log('Admin status check failed: ' . $e->getMessage());
        jsonResponse(false, null, 'Tabel database admin belum siap. Pastikan database.sql sudah diimpor.', 500);
    }
}

// 2. SETUP ADMIN PERTAMA, HANYA SAAT BELUM ADA AKUN
if ($action === 'setup') {
    $usernameInput = $input['username'] ?? '';
    $username = is_string($usernameInput) ? trim($usernameInput) : '';
    $password = $input['password'] ?? '';
    $confirmPassword = $input['confirm_password'] ?? '';
    $setupKey = $input['setup_key'] ?? '';
    $expectedSetupKey = getenv('NOMNOM_ADMIN_SETUP_KEY');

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

    jsonResponse(true, ['username' => $username], 'Akun admin berhasil dibuat.');
}

// 3. LOGIN ADMIN
if ($action === 'login') {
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
        session_regenerate_id(true);
        $_SESSION['admin_logged'] = true;
        $_SESSION['admin_id'] = $admin['id'];
        $_SESSION['admin_username'] = $admin['username'];

        jsonResponse(true, [
            'username' => $admin['username']
        ], 'Login admin berhasil!');
    }

    jsonResponse(false, null, 'Username atau password salah!', 401);
}

// 4. LOGOUT ADMIN
if ($action === 'logout') {
    unset($_SESSION['admin_logged'], $_SESSION['admin_id'], $_SESSION['admin_username']);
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
    if (empty($_SESSION['admin_logged'])) {
        jsonResponse(false, null, 'Akses ditolak, silakan login admin.', 403);
    }

    $newPass = $input['new_password'] ?? '';
    if (!isValidAdminPassword($newPass)) {
        jsonResponse(false, null, 'Password harus 12 karakter atau lebih dan maksimal 72 byte.', 400);
    }

    $hash = password_hash($newPass, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('UPDATE `admin` SET `password` = ? WHERE `username` = ?');
    $stmt->execute([$hash, $_SESSION['admin_username']]);

    jsonResponse(true, null, 'Password admin berhasil diperbarui!');
}

jsonResponse(false, null, 'Aksi tidak dikenali', 400);
