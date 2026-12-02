# NomNom - Web Pemesanan & Transaksi Online

Aplikasi web pemesanan pre-order (PO) fullstack berbasis HTML/CSS/JavaScript dengan backend PHP (PDO) dan database MySQL/MariaDB.

## Fitur Utama
- **Katalog Menu & Paket Hemat**: Tampilan kartu menu satuan dan paket hemat dengan status stok (`Tersedia` / `Habis`).
- **Checkout & Struk Digital**: Mendukung pembayaran **Transfer Bank**, **QRIS** (`asset/qris.jpeg`), dan **Tunai di Outlet**, lengkap dengan struk cetak/PDF.
- **Lacak Pesanan**: Pelanggan dapat memantau status pesanan (`Menunggu Pembayaran`, `Terverifikasi`, `Sedang Disiapkan`, `Siap Diambil`, `Selesai`, `Dibatalkan`) lewat riwayat lokal maupun pencarian manual dengan ID Pesanan + No. HP.
- **Dashboard Admin**: Kelola pesanan masuk, verifikasi pembayaran, CRUD katalog menu, pengaturan jadwal PO, kontak toko, daftar rekening bank, serta ganti password admin.

## Cara Menjalankan (XAMPP / Laragon)
1. Salin folder `Nomnom` ke direktori web server (`htdocs` pada XAMPP atau `www` pada Laragon).
2. Buat database `nomnom_db` di phpMyAdmin lalu impor file `database.sql`.
3. (Opsional) Atur konfigurasi database via environment variable jika tidak menggunakan default (`localhost`, `nomnom_db`, `root`, password kosong):
   - `NOMNOM_DB_HOST`
   - `NOMNOM_DB_NAME`
   - `NOMNOM_DB_USER`
   - `NOMNOM_DB_PASS`
4. Atur kunci setup admin pertama pada environment server (`NOMNOM_ADMIN_SETUP_KEY`, minimal 32 karakter), restart web server, lalu buka website dan klik **Masuk Login Admin** di footer untuk membuat akun admin pertama.
5. Hapus `NOMNOM_ADMIN_SETUP_KEY` setelah akun admin berhasil dibuat.

Panduan ringkas berbahasa Indonesia juga tersedia di [BACA-DULU.txt](BACA-DULU.txt).
