<?php
require_once __DIR__ . '/koneksi.php';

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$input = getJsonInput();

// ========================================================
// 1. GET: AMBIL KATALOG PRODUK UNTUK WEBSITE
// ========================================================
if ($method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM `produk` ORDER BY `kategori` ASC, `created_at` ASC');
    $all = $stmt->fetchAll();

    $products = [];
    $pakets = [];

    foreach ($all as $row) {
        $item = [
            'id'         => $row['id'],
            'name'       => $row['nama'],
            'tag'        => $row['tag'],
            'price'      => (int)$row['harga'],
            'desc'       => $row['deskripsi'],
            'tile'       => $row['warna_tile'] ?: 'var(--tile-k)',
            'art'        => $row['art'] ?: 'default',
            'bonus'      => $row['bonus'],
            'outOfStock' => (bool)$row['stok_habis'],
            'isPaket'    => ($row['kategori'] === 'paket')
        ];

        if ($row['kategori'] === 'paket') {
            $pakets[] = $item;
        } else {
            $products[] = $item;
        }
    }

    jsonResponse(true, [
        'products' => $products,
        'pakets'   => $pakets
    ]);
}

// ========================================================
// 2. POST: SIMPAN / TAMBAH / EDIT PRODUK (ADMIN)
// ========================================================
if ($method === 'POST' && $action === 'save') {
    requireAdminAuth();

    $idInput = $input['id'] ?? '';
    $namaInput = $input['name'] ?? '';
    $tagInput = $input['tag'] ?? '';
    $kategoriInput = $input['type'] ?? 'satuan';
    $deskripsiInput = $input['desc'] ?? '';
    $tileInput = $input['tile'] ?? 'var(--tile-k)';
    $bonusInput = $input['bonus'] ?? '';

    if (!is_string($idInput) || !is_string($namaInput) || !is_string($tagInput)
        || !is_string($kategoriInput) || !is_string($deskripsiInput)
        || !is_string($tileInput) || !is_string($bonusInput)) {
        jsonResponse(false, null, 'Format data menu tidak valid.', 400);
    }

    $id = trim($idInput);
    $nama = trim($namaInput);
    $tag = trim($tagInput);
    $harga = filter_var($input['price'] ?? null, FILTER_VALIDATE_INT);
    $kategori = trim($kategoriInput);
    $deskripsi = trim($deskripsiInput);
    $tile = trim($tileInput);
    $bonus = trim($bonusInput);

    $allowedTiles = ['var(--tile-k)', 'var(--tile-b)', 'var(--tile-s)', 'var(--tile-p)'];
    if (!in_array($tile, $allowedTiles, true)) {
        $tile = 'var(--tile-k)';
    }

    if (!$nama || strlen($nama) > 100 || !$tag || strlen($tag) > 50
        || $harga === false || $harga < 500 || $harga > 10000000
        || !in_array($kategori, ['satuan', 'paket'], true)
        || !$deskripsi || strlen($deskripsi) > 1000
        || strlen($bonus) > 100) {
        jsonResponse(false, null, 'Data menu tidak valid. Periksa nama, tag, harga, kategori, dan deskripsi.', 400);
    }

    $bonusVal = ($kategori === 'paket' && $bonus !== '') ? $bonus : null;

    // Jika ID sudah ada -> UPDATE
    if ($id !== '') {
        $stmtCheck = $pdo->prepare('SELECT `id`, `art`, `stok_habis` FROM `produk` WHERE `id` = ? LIMIT 1');
        $stmtCheck->execute([$id]);
        $existing = $stmtCheck->fetch();
        if (!$existing) {
            jsonResponse(false, null, 'Menu yang akan diperbarui tidak ditemukan.', 404);
        }

        $stmt = $pdo->prepare('UPDATE `produk` SET 
            `nama` = ?, `tag` = ?, `harga` = ?, `kategori` = ?, `deskripsi` = ?, `warna_tile` = ?, `bonus` = ?
            WHERE `id` = ?');
        $stmt->execute([$nama, $tag, $harga, $kategori, $deskripsi, $tile, $bonusVal, $id]);

        jsonResponse(true, [
            'id' => $id,
            'name' => $nama,
            'tag' => $tag,
            'price' => (int)$harga,
            'desc' => $deskripsi,
            'tile' => $tile,
            'art' => $existing['art'] ?: 'default',
            'bonus' => $bonusVal,
            'outOfStock' => (bool)$existing['stok_habis'],
            'isPaket' => ($kategori === 'paket')
        ], "Menu {$nama} berhasil diperbarui di database!");
    } else {
        // Menu Baru -> INSERT
        $newId = 'm_' . bin2hex(random_bytes(5));
        $stmt = $pdo->prepare('INSERT INTO `produk` 
            (`id`, `nama`, `tag`, `harga`, `kategori`, `deskripsi`, `warna_tile`, `art`, `bonus`, `stok_habis`) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)');
        $stmt->execute([$newId, $nama, $tag, $harga, $kategori, $deskripsi, $tile, 'default', $bonusVal]);

        jsonResponse(true, [
            'id' => $newId,
            'name' => $nama,
            'tag' => $tag,
            'price' => (int)$harga,
            'desc' => $deskripsi,
            'tile' => $tile,
            'art' => 'default',
            'bonus' => $bonusVal,
            'outOfStock' => false,
            'isPaket' => ($kategori === 'paket')
        ], "Menu baru {$nama} berhasil ditambahkan ke database!");
    }
}

// ========================================================
// 3. POST: TOGGLE STATUS STOK (TERSEDIA / HABIS)
// ========================================================
if ($method === 'POST' && $action === 'toggle_stock') {
    requireAdminAuth();

    $idInput = $input['id'] ?? '';
    $id = is_string($idInput) ? trim($idInput) : '';
    if (!$id) {
        jsonResponse(false, null, 'ID produk wajib diisi!', 400);
    }

    $stmt = $pdo->prepare('UPDATE `produk` SET `stok_habis` = NOT `stok_habis` WHERE `id` = ?');
    $stmt->execute([$id]);

    $stmtGet = $pdo->prepare('SELECT `stok_habis` FROM `produk` WHERE `id` = ?');
    $stmtGet->execute([$id]);
    $stok = $stmtGet->fetchColumn();
    if ($stok === false) {
        jsonResponse(false, null, 'Produk tidak ditemukan.', 404);
    }

    jsonResponse(true, ['id' => $id, 'outOfStock' => (bool)$stok], 'Status stok berhasil diubah!');
}

// ========================================================
// 4. POST: HAPUS PRODUK DARI KATALOG
// ========================================================
if ($method === 'POST' && $action === 'delete') {
    requireAdminAuth();

    $idInput = $input['id'] ?? '';
    $id = is_string($idInput) ? trim($idInput) : '';
    if (!$id) {
        jsonResponse(false, null, 'ID produk wajib diisi!', 400);
    }

    $stmt = $pdo->prepare('DELETE FROM `produk` WHERE `id` = ?');
    $stmt->execute([$id]);
    if ($stmt->rowCount() === 0) {
        jsonResponse(false, null, 'Menu tidak ditemukan.', 404);
    }

    jsonResponse(true, ['id' => $id], 'Menu berhasil dihapus dari database!');
}

jsonResponse(false, null, 'Aksi tidak diizinkan', 405);
