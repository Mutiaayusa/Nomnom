<?php
require_once __DIR__ . '/koneksi.php';

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$input = getJsonInput();
$allowedStatus = ['menunggu_bayar', 'terverifikasi', 'dimasak', 'siap', 'selesai', 'batal'];
$deliveryFee = 10000;

/**
 * Hitung ongkos kirim pesanan berdasarkan metode pengiriman dan selisih total.
 */
function computeOrderDeliveryFee(array $order, array $items): int {
    if (($order['metode_pengiriman'] ?? '') !== 'Antar') {
        return 0;
    }
    $itemsTotal = 0;
    foreach ($items as $item) {
        $itemsTotal += (int)($item['subtotal'] ?? 0);
    }
    $diff = (int)($order['total_tagihan'] ?? 0) - $itemsTotal;
    return $diff > 0 ? $diff : 10000;
}

// ========================================================
// 1. GET: MENGAMBIL DATA PESANAN
// ========================================================
if ($method === 'GET') {
    // Ambil 1 pesanan berdasarkan ID + telepon (untuk Struk & Tracking)
    if (!empty($_GET['id'])) {
        if (!is_string($_GET['id'])) {
            jsonResponse(false, null, 'ID pesanan tidak valid.', 400);
        }
        $id = ltrim(trim($_GET['id']), '#');
        $telp = $_GET['telp'] ?? '';
        if (!is_string($telp) || trim($telp) === '') {
            jsonResponse(false, null, 'Nomor telepon dan ID pesanan wajib diisi.', 400);
        }

        $inputDigits = preg_replace('/\D+/', '', $telp);
        if (strlen($inputDigits) < 8) {
            jsonResponse(false, null, 'Nomor telepon tidak valid.', 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM `pesanan` WHERE `id` = ? LIMIT 1');
        $stmt->execute([$id]);
        $order = $stmt->fetch();

        if (!$order) {
            jsonResponse(false, null, 'Pesanan tidak ditemukan', 404);
        }

        $storedDigits = preg_replace('/\D+/', '', (string)$order['telepon']);
        if ($storedDigits === '' || !hash_equals($storedDigits, $inputDigits)) {
            jsonResponse(false, null, 'Pesanan tidak ditemukan', 404);
        }

        // Ambil item detail pesanan
        $stmtItems = $pdo->prepare('SELECT * FROM `detail_pesanan` WHERE `pesanan_id` = ?');
        $stmtItems->execute([$id]);
        $order['items'] = $stmtItems->fetchAll();
        $order['ongkir'] = computeOrderDeliveryFee($order, $order['items']);

        jsonResponse(true, $order);
    }

    // Ambil semua pesanan untuk Dashboard Admin
    if ($action === 'admin_all') {
        if (empty($_SESSION['admin_logged'])) {
            jsonResponse(false, null, 'Akses ditolak, silakan login admin.', 403);
        }

        $statusFilter = $_GET['status'] ?? '';
        $sql = 'SELECT * FROM `pesanan`';
        $params = [];

        if ($statusFilter && $statusFilter !== 'all') {
            if (!in_array($statusFilter, $allowedStatus, true)) {
                jsonResponse(false, null, 'Filter status tidak valid.', 400);
            }
            $sql .= ' WHERE `status` = ?';
            $params[] = $statusFilter;
        }
        $sql .= ' ORDER BY `created_at` DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $orders = $stmt->fetchAll();

        if ($orders) {
            $orderIds = array_column($orders, 'id');
            $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
            $stmtItems = $pdo->prepare("SELECT * FROM `detail_pesanan` WHERE `pesanan_id` IN ({$placeholders})");
            $stmtItems->execute($orderIds);
            $itemsByOrder = [];
            foreach ($stmtItems->fetchAll() as $itemRow) {
                $itemsByOrder[$itemRow['pesanan_id']][] = $itemRow;
            }
            foreach ($orders as &$ord) {
                $ord['items'] = $itemsByOrder[$ord['id']] ?? [];
                $ord['ongkir'] = computeOrderDeliveryFee($ord, $ord['items']);
            }
            unset($ord);
        }

        jsonResponse(true, $orders);
    }

    jsonResponse(false, null, 'Parameter tidak lengkap', 400);
}

// ========================================================
// 2. POST: MEMBUAT PESANAN BARU DARI WEB
// ========================================================
if ($method === 'POST' && empty($action)) {
    $namaInput = $input['nama'] ?? '';
    $telpInput = $input['telp'] ?? '';
    $caraInput = $input['cara'] ?? '';
    $alamatInput = $input['alamat'] ?? '';
    $jadwalInput = $input['jadwal'] ?? '';
    $bayarInput = $input['bayar'] ?? '';
    $pengirimNamaInput = $input['pengirimNama'] ?? '';
    $catatanInput = $input['cat'] ?? '';
    $items = $input['items'] ?? null;

    if (!is_string($namaInput) || !is_string($telpInput) || !is_string($caraInput)
        || !is_string($alamatInput) || !is_string($jadwalInput) || !is_string($bayarInput)
        || !is_string($pengirimNamaInput) || !is_string($catatanInput)) {
        jsonResponse(false, null, 'Data pesanan tidak valid.', 400);
    }

    $nama = trim($namaInput);
    $telp = trim($telpInput);
    $cara = trim($caraInput);
    $alamat = trim($alamatInput);
    $jadwal = trim($jadwalInput);
    $bayar = trim($bayarInput);
    $pengirimNama = trim($pengirimNamaInput);
    $catatan = trim($catatanInput);
    $displayedTotal = filter_var($input['displayedTotal'] ?? null, FILTER_VALIDATE_INT);
    $phoneDigits = preg_replace('/\D+/', '', $telp);

    if (!$nama || strlen($nama) > 100 || !preg_match('/^[0-9+()\-\s]{8,30}$/', $telp)
        || strlen($phoneDigits) < 8 || strlen($phoneDigits) > 15
        || !in_array($cara, ['Ambil di tempat', 'Antar'], true)
        || ($cara === 'Antar' && !$alamat) || strlen($alamat) > 500
        || !in_array($bayar, ['transfer', 'qris', 'tunai'], true)
        || strlen($jadwal) > 100 || strlen($pengirimNama) > 100 || strlen($catatan) > 1000
        || $displayedTotal === false || $displayedTotal <= 0
        || !is_array($items) || !$items || count($items) > 50) {
        jsonResponse(false, null, 'Data formulir pesanan tidak lengkap!', 400);
    }

    $ongkir = ($cara === 'Antar') ? $deliveryFee : 0;

    $quantities = [];
    foreach ($items as $item) {
        if (!is_array($item) || !is_string($item['id'] ?? null)) {
            jsonResponse(false, null, 'Rincian menu tidak valid.', 400);
        }
        $quantity = filter_var($item['qty'] ?? null, FILTER_VALIDATE_INT);
        if ($quantity === false || $quantity < 1 || $quantity > 99) {
            jsonResponse(false, null, 'Jumlah menu tidak valid.', 400);
        }
        $quantities[$item['id']] = ($quantities[$item['id']] ?? 0) + $quantity;
        if ($quantities[$item['id']] > 99) {
            jsonResponse(false, null, 'Jumlah menu maksimal 99 per jenis.', 400);
        }
    }

    try {
        $pdo->beginTransaction();
        $poStmt = $pdo->prepare('SELECT `nilai` FROM `pengaturan_toko` WHERE `kunci` = ? LIMIT 1 FOR UPDATE');
        $poStmt->execute(['po_open']);
        if ((string)$poStmt->fetchColumn() !== '1') {
            $pdo->rollBack();
            jsonResponse(false, null, 'Pemesanan sedang ditutup. Silakan coba lagi nanti.', 409);
        }

        $normalizedItems = [];
        $total = 0;
        $productStmt = $pdo->prepare('SELECT `id`, `nama`, `harga`, `stok_habis` FROM `produk` WHERE `id` = ? LIMIT 1 FOR UPDATE');

        foreach ($quantities as $productId => $quantity) {
            $productStmt->execute([$productId]);
            $product = $productStmt->fetch();
            if (!$product || (bool)$product['stok_habis']) {
                $pdo->rollBack();
                jsonResponse(false, null, 'Salah satu menu sudah habis atau tidak tersedia. Perbarui keranjang Anda.', 409);
            }

            $price = (int)$product['harga'];
            $subtotal = $price * $quantity;
            $total += $subtotal;
            $normalizedItems[] = [
                'id' => $product['id'],
                'name' => $product['nama'],
                'price' => $price,
                'qty' => $quantity,
                'subtotal' => $subtotal,
            ];
        }

        $total += $ongkir;

        if ($displayedTotal !== $total) {
            $pdo->rollBack();
            jsonResponse(false, null, 'Total tagihan berubah. Perbarui halaman dan periksa kembali keranjang Anda.', 409);
        }

        $id = 'NOM-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(12)));
        $status = $bayar === 'tunai' ? 'dimasak' : 'menunggu_bayar';

        $stmt = $pdo->prepare('INSERT INTO `pesanan` 
            (`id`, `nama_pemesan`, `telepon`, `metode_pengiriman`, `alamat_antar`, `jadwal`, `metode_pembayaran`, `nama_pengirim`, `catatan`, `status`, `total_tagihan`)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');

        $stmt->execute([
            $id, $nama, $telp, $cara, $alamat, $jadwal, $bayar, $pengirimNama, $catatan, $status, $total
        ]);

        $stmtDetail = $pdo->prepare('INSERT INTO `detail_pesanan` 
            (`pesanan_id`, `produk_id`, `nama_produk`, `harga_satuan`, `jumlah`, `subtotal`) 
            VALUES (?, ?, ?, ?, ?, ?)');

        foreach ($normalizedItems as $item) {
            $stmtDetail->execute([
                $id,
                $item['id'],
                $item['name'],
                $item['price'],
                $item['qty'],
                $item['subtotal']
            ]);
        }

        $createdAtStmt = $pdo->prepare('SELECT `created_at` FROM `pesanan` WHERE `id` = ?');
        $createdAtStmt->execute([$id]);
        $createdAt = $createdAtStmt->fetchColumn();
        $pdo->commit();

        jsonResponse(true, [
            'id' => $id,
            'dateTime' => $createdAt,
            'nama' => $nama,
            'telp' => $telp,
            'cara' => $cara,
            'alamat' => $alamat,
            'jadwal' => $jadwal ?: 'Segera diproses',
            'bayar' => $bayar,
            'pengirimNama' => $pengirimNama,
            'cat' => $catatan,
            'status' => $status,
            'items' => $normalizedItems,
            'ongkir' => $ongkir,
            'total' => $total,
        ], 'Pesanan berhasil disimpan di database!');
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('Order creation failed: ' . $e->getMessage());
        jsonResponse(false, null, 'Pesanan tidak dapat disimpan. Silakan coba lagi.', 500);
    }
}

// Status pembayaran dan pemrosesan hanya dapat diubah admin.
if ($method === 'POST' && $action === 'update_status') {
    requireAdminAuth();

    $orderIdInput = $input['order_id'] ?? '';
    $statusInput = $input['status'] ?? '';
    if (!is_string($orderIdInput) || !is_string($statusInput)) {
        jsonResponse(false, null, 'ID pesanan atau status tidak valid!', 400);
    }

    $orderId = trim($orderIdInput);
    $newStatus = trim($statusInput);

    if (!$orderId || !in_array($newStatus, $allowedStatus, true)) {
        jsonResponse(false, null, 'ID pesanan atau status tidak valid!', 400);
    }

    $stmtCheck = $pdo->prepare('SELECT 1 FROM `pesanan` WHERE `id` = ? LIMIT 1');
    $stmtCheck->execute([$orderId]);
    if (!$stmtCheck->fetchColumn()) {
        jsonResponse(false, null, 'Pesanan tidak ditemukan.', 404);
    }

    $stmt = $pdo->prepare('UPDATE `pesanan` SET `status` = ? WHERE `id` = ?');
    $stmt->execute([$newStatus, $orderId]);

    jsonResponse(true, ['order_id' => $orderId, 'status' => $newStatus], 'Status pesanan berhasil diperbarui!');
}

jsonResponse(false, null, 'Metode atau aksi tidak diizinkan', 405);
