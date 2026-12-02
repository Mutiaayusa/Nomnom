<?php
require_once __DIR__ . '/koneksi.php';

function getDefaultBankAccounts() {
    return [
        ['bank' => 'BCA', 'number' => '0561928374', 'holder' => 'NomNom Official'],
        ['bank' => 'Mandiri', 'number' => '1610009876543', 'holder' => 'NomNom Official']
    ];
}

function parseBankAccounts($raw) {
    if (!is_string($raw) || trim($raw) === '') {
        return getDefaultBankAccounts();
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return getDefaultBankAccounts();
    }
    $clean = [];
    foreach ($decoded as $item) {
        if (!is_array($item)) {
            continue;
        }
        $bank = is_string($item['bank'] ?? null) ? trim($item['bank']) : '';
        $number = is_string($item['number'] ?? null) ? trim($item['number']) : '';
        $holder = is_string($item['holder'] ?? null) ? trim($item['holder']) : '';
        if ($bank !== '' && $number !== '') {
            $clean[] = [
                'bank' => substr($bank, 0, 40),
                'number' => substr($number, 0, 40),
                'holder' => substr($holder ?: 'NomNom Official', 0, 80)
            ];
        }
        if (count($clean) >= 10) {
            break;
        }
    }
    return $clean ?: getDefaultBankAccounts();
}

$method = $_SERVER['REQUEST_METHOD'];
$input = getJsonInput();

// 1. GET: AMBIL PENGATURAN TOKO
if ($method === 'GET') {
    $stmt = $pdo->query('SELECT `kunci`, `nilai` FROM `pengaturan_toko`');
    $rows = $stmt->fetchAll(PDO::FETCH_KEY_PAIR);

    $settings = [
        'storeName'    => $rows['store_name'] ?? 'NomNom',
        'poOpen'       => ($rows['po_open'] ?? '1') === '1',
        'poClose'      => $rows['po_close'] ?? 'Jumat, 20.00 WITA',
        'pickup'       => $rows['pickup'] ?? 'Sabtu, 10.00 - 15.00',
        'contactPhone' => $rows['contact_phone'] ?? '+62 815-4602-1604',
        'instagram'    => $rows['instagram'] ?? 'nomnom.yummee',
        'bankAccounts' => parseBankAccounts($rows['bank_accounts'] ?? '')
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

    if (!is_string($poCloseInput) || !is_string($pickupInput) || !is_string($phoneInput) || !is_string($igInput)) {
        jsonResponse(false, null, 'Format pengaturan toko tidak valid.', 400);
    }

    $poClose = trim($poCloseInput);
    $pickup = trim($pickupInput);
    $contactPhone = trim($phoneInput);
    $instagram = ltrim(trim($igInput), '@');

    if (strlen($poClose) > 100 || strlen($pickup) > 100
        || ($contactPhone !== '' && (!preg_match('/^[0-9+()\-\s]{6,30}$/', $contactPhone)))
        || strlen($instagram) > 50) {
        jsonResponse(false, null, 'Data pengaturan melebihi batas atau format nomor telepon tidak valid.', 400);
    }

    $bankAccountsInput = $input['bankAccounts'] ?? null;
    $bankAccounts = [];
    if (is_array($bankAccountsInput)) {
        foreach ($bankAccountsInput as $row) {
            if (!is_array($row)) {
                jsonResponse(false, null, 'Format rekening bank tidak valid.', 400);
            }
            $bank = is_string($row['bank'] ?? null) ? trim($row['bank']) : '';
            $number = is_string($row['number'] ?? null) ? trim($row['number']) : '';
            $holder = is_string($row['holder'] ?? null) ? trim($row['holder']) : '';
            if ($bank === '' && $number === '' && $holder === '') {
                continue;
            }
            if ($bank === '' || $number === '' || strlen($bank) > 40 || strlen($number) > 40 || strlen($holder) > 80) {
                jsonResponse(false, null, 'Nama bank dan nomor rekening wajib diisi dengan format valid.', 400);
            }
            $bankAccounts[] = [
                'bank' => $bank,
                'number' => $number,
                'holder' => $holder ?: 'NomNom Official'
            ];
            if (count($bankAccounts) >= 10) {
                break;
            }
        }
    }
    if (!$bankAccounts) {
        $bankAccounts = getDefaultBankAccounts();
    }

    $map = [
        'po_open'       => empty($input['poOpen']) ? '0' : '1',
        'po_close'      => $poClose,
        'pickup'        => $pickup,
        'contact_phone' => $contactPhone,
        'instagram'     => $instagram,
        'bank_accounts' => json_encode($bankAccounts, JSON_UNESCAPED_UNICODE)
    ];

    $stmt = $pdo->prepare('INSERT INTO `pengaturan_toko` (`kunci`, `nilai`) 
        VALUES (?, ?) ON DUPLICATE KEY UPDATE `nilai` = VALUES(`nilai`)');

    foreach ($map as $key => $val) {
        $stmt->execute([$key, $val]);
    }

    jsonResponse(true, [
        'poOpen'       => $map['po_open'] === '1',
        'poClose'      => $poClose,
        'pickup'       => $pickup,
        'contactPhone' => $contactPhone,
        'instagram'    => $instagram,
        'bankAccounts' => $bankAccounts
    ], 'Pengaturan toko berhasil disimpan ke database!');
}

jsonResponse(false, null, 'Metode tidak diizinkan', 405);
