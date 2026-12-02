<?php
/**
 * Koneksi Database MySQL & Helper API JSON
 * Digunakan oleh seluruh file API NomNom
 */

// Cookie sesi hanya dikirim melalui HTTPS saat tersedia dan tidak dapat dibaca JavaScript.
if (session_status() === PHP_SESSION_NONE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    $isHttps = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

// API menggunakan URL relatif dan hanya diakses dari origin yang sama.
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit();
}

// Konfigurasi Database (Utamakan environment variable, fallback ke default XAMPP/Laragon)
$db_host = getenv('NOMNOM_DB_HOST') ?: 'sql110.infinityfree.com';
$db_name = getenv('NOMNOM_DB_NAME') ?: 'if0_43597211_nomnom_db';
$db_user = getenv('NOMNOM_DB_USER') ?: 'if0_43597211';
$db_pass = getenv('NOMNOM_DB_PASS') ?: '3TOTNyoeeJdx';
if ($db_pass === false) {
    $db_pass = '';
}

try {
    $pdo = new PDO("mysql:host={$db_host};dbname={$db_name};charset=utf8mb4", $db_user, $db_pass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
} catch (PDOException $e) {
    error_log('Database connection failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Layanan database sedang tidak tersedia.'
    ]);
    exit();
}

/**
 * Helper untuk mengembalikan respon JSON terstandar
 */
function jsonResponse($success, $data = null, $message = '', $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode([
        'success' => $success,
        'message' => $message,
        'data'    => $data
    ]);
    exit();
}

/**
 * Helper untuk membaca input JSON dari fetch()
 */
function getJsonInput() {
    $raw = file_get_contents('php://input');
    $input = json_decode($raw, true);
    return is_array($input) ? $input : [];
}

/**
 * Ambil atau buat token CSRF untuk sesi saat ini
 */
function getCsrfToken() {
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/**
 * Validasi header X-CSRF-Token untuk aksi sensitif
 */
function requireCsrfToken() {
    $expected = $_SESSION['csrf_token'] ?? '';
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

    if (!is_string($expected) || $expected === '' || !is_string($provided) || !hash_equals($expected, $provided)) {
        jsonResponse(false, null, 'Token keamanan sesi tidak valid. Muat ulang halaman dan coba lagi.', 403);
    }
}

/**
 * Pastikan request berasal dari admin terautentikasi dengan token CSRF valid
 */
function requireAdminAuth() {
    if (empty($_SESSION['admin_logged'])) {
        jsonResponse(false, null, 'Akses ditolak, silakan login admin.', 403);
    }
    requireCsrfToken();
}
