<?php
require_once __DIR__ . '/koneksi.php';

$method = $_SERVER['REQUEST_METHOD'];
$input = getJsonInput();

// 1. GET: AMBIL PENGATURAN TOKO
if ($method === 'GET') {
    $stmt = $pdo->query('SELECT `kunci`, `nilai` FROM `pengaturan_toko`');
    $rows = $stmt->fetchAll(PDO::FETCH_KEY_PAIR);

    $settings = [
        'storeName'     => $rows['store_name'] ?? 'NomNom',
        'poOpen'        => ($rows['po_open'] ?? '1') === '1',
        'poClose'       => $rows['po_close'] ?? 'Jumat, 20.00 WITA',
        'pickup'        => $rows['pickup'] ?? 'Sabtu, 10.00 - 15.00',
        'contactPhone'  => $rows['contact_phone'] ?? '+62 815-4602-1604',
        'instagram'     => $rows['instagram'] ?? 'nomnom.yummee',
        'outletAddress' => $rows['outlet_address'] ?? 'Kota Mataram (konfirmasi titik ambil via WA toko)'
    ];

    jsonResponse(true, $settings);
}

// 2. POST: SIMPAN PENGATURAN TOKO (ADMIN)
if ($method === 'POST') {
    requireAdminAuth();

    $poCloseInput = $input['poClose'] ?? '';
    $pickupInput = $input['pickup'] ?? '';
    $phoneInput = $input['contactPhone'] ?? '';
    $igInput = $input['instagram'] ?? '';
    $outletInput = $input['outletAddress'] ?? '';

    if (!is_string($poCloseInput) || !is_string($pickupInput) || !is_string($phoneInput)
        || !is_string($igInput) || !is_string($outletInput)) {
        jsonResponse(false, null, 'Format pengaturan toko tidak valid.', 400);
    }

    $poClose = trim($poCloseInput);
    $pickup = trim($pickupInput);
    $contactPhone = trim($phoneInput);
    $instagram = ltrim(trim($igInput), '@');
    $outletAddress = trim($outletInput);

    if (strlen($poClose) > 100 || strlen($pickup) > 100
        || ($contactPhone !== '' && (!preg_match('/^[0-9+()\-\s]{6,30}$/', $contactPhone)))
        || strlen($instagram) > 50 || strlen($outletAddress) > 200) {
        jsonResponse(false, null, 'Data pengaturan melebihi batas atau format nomor telepon tidak valid.', 400);
    }

    $map = [
        'po_open'        => empty($input['poOpen']) ? '0' : '1',
        'po_close'       => $poClose,
        'pickup'         => $pickup,
        'contact_phone'  => $contactPhone,
        'instagram'      => $instagram,
        'outlet_address' => $outletAddress
    ];

    $stmt = $pdo->prepare('INSERT INTO `pengaturan_toko` (`kunci`, `nilai`) 
        VALUES (?, ?) ON DUPLICATE KEY UPDATE `nilai` = VALUES(`nilai`)');

    foreach ($map as $key => $val) {
        $stmt->execute([$key, $val]);
    }

    jsonResponse(true, [
        'poOpen'        => $map['po_open'] === '1',
        'poClose'       => $poClose,
        'pickup'        => $pickup,
        'contactPhone'  => $contactPhone,
        'instagram'     => $instagram,
        'outletAddress' => $outletAddress
    ], 'Pengaturan toko berhasil disimpan ke database!');
}

jsonResponse(false, null, 'Metode tidak diizinkan', 405);
