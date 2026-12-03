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
        'poOpenSchedule' => $rows['po_open_schedule'] ?? '',
        'poClose'       => $rows['po_close'] ?? 'Jumat, 20.00 WITA',
        'pickup'        => $rows['pickup'] ?? 'Sabtu, 10.00 - 15.00',
        'poOpenDate'    => $rows['po_open_date'] ?? '',
        'poCloseDate'   => $rows['po_close_date'] ?? '',
        'pickupDate'    => $rows['pickup_date'] ?? '',
        'contactPhone'  => $rows['contact_phone'] ?? '+62 815-4602-1604',
        'instagram'     => $rows['instagram'] ?? 'nomnom.yummee',
        'outletAddress' => $rows['outlet_address'] ?? 'Kota Mataram (konfirmasi titik ambil via WA toko)'
    ];

    jsonResponse(true, $settings);
}

// 2. POST: SIMPAN PENGATURAN TOKO (ADMIN)
if ($method === 'POST') {
    requireAdminAuth();

    $poOpenScheduleInput = $input['poOpenSchedule'] ?? '';
    $poCloseInput = $input['poClose'] ?? '';
    $pickupInput = $input['pickup'] ?? '';
    $poOpenDateInput = $input['poOpenDate'] ?? '';
    $poCloseDateInput = $input['poCloseDate'] ?? '';
    $pickupDateInput = $input['pickupDate'] ?? '';
    $phoneInput = $input['contactPhone'] ?? '';
    $igInput = $input['instagram'] ?? '';
    $outletInput = $input['outletAddress'] ?? '';

    if (!is_string($poOpenScheduleInput) || !is_string($poCloseInput) || !is_string($pickupInput) || !is_string($phoneInput)
        || !is_string($poOpenDateInput) || !is_string($poCloseDateInput) || !is_string($pickupDateInput)
        || !is_string($igInput) || !is_string($outletInput)) {
        jsonResponse(false, null, 'Format pengaturan toko tidak valid.', 400);
    }

    $poOpenSchedule = trim($poOpenScheduleInput);
    $poClose = trim($poCloseInput);
    $pickup = trim($pickupInput);
    $contactPhone = trim($phoneInput);
    $instagram = ltrim(trim($igInput), '@');
    $outletAddress = trim($outletInput);
    $poOpenDate = trim($poOpenDateInput);
    $poCloseDate = trim($poCloseDateInput);
    $pickupDate = trim($pickupDateInput);

    // Tanggal opsional: kosong, atau format YYYY-MM-DD yang valid
    foreach ([$poOpenDate, $poCloseDate, $pickupDate] as $tgl) {
        if ($tgl === '') continue;
        $ok = preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $tgl, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
        if (!$ok) {
            jsonResponse(false, null, 'Format tanggal tidak valid. Gunakan pemilih tanggal.', 400);
        }
    }

    // Urutan logis (format YYYY-MM-DD bisa dibandingkan sebagai string): buka <= tutup <= pengambilan
    if ($poOpenDate !== '' && $poCloseDate !== '' && $poOpenDate > $poCloseDate) {
        jsonResponse(false, null, 'Tanggal buka PO tidak boleh setelah tanggal tutup PO.', 400);
    }
    if ($poCloseDate !== '' && $pickupDate !== '' && $poCloseDate > $pickupDate) {
        jsonResponse(false, null, 'Tanggal pengambilan tidak boleh sebelum tanggal tutup PO.', 400);
    }

    if (strlen($poOpenSchedule) > 100 || strlen($poClose) > 100 || strlen($pickup) > 100
        || ($contactPhone !== '' && (!preg_match('/^[0-9+()\-\s]{6,30}$/', $contactPhone)))
        || strlen($instagram) > 50 || strlen($outletAddress) > 200) {
        jsonResponse(false, null, 'Data pengaturan melebihi batas atau format nomor telepon tidak valid.', 400);
    }

    $map = [
        'po_open'        => empty($input['poOpen']) ? '0' : '1',
        'po_open_schedule' => $poOpenSchedule,
        'po_close'       => $poClose,
        'pickup'         => $pickup,
        'po_open_date'   => $poOpenDate,
        'po_close_date'  => $poCloseDate,
        'pickup_date'    => $pickupDate,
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
        'poOpenSchedule' => $poOpenSchedule,
        'poClose'       => $poClose,
        'pickup'        => $pickup,
        'poOpenDate'    => $poOpenDate,
        'poCloseDate'   => $poCloseDate,
        'pickupDate'    => $pickupDate,
        'contactPhone'  => $contactPhone,
        'instagram'     => $instagram,
        'outletAddress' => $outletAddress
    ], 'Pengaturan toko berhasil disimpan ke database!');
}

jsonResponse(false, null, 'Metode tidak diizinkan', 405);
