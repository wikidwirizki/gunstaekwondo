# Gun's Taekwondo Management System

Aplikasi web untuk mengelola dojang Taekwondo: atlet, membership, jadwal latihan, kehadiran,
turnamen, raport perkembangan, dan keuangan. Dibangun ulang dari hasil mempelajari
`gunstaekwondo.my.id`, dengan fitur dan alur yang sama tetapi struktur kode yang lebih rapi dan aman.

## Fitur per peran

| Menu | Admin | Pelatih | Atlet |
|---|---|---|---|
| Dashboard | Statistik member, dojang, turnamen, ringkasan keuangan, sebaran sabuk | Atlet binaan, jadwal minggu ini | Status membership, sabuk, latihan berikutnya, tagihan |
| Atlet | **Atlet Center**: filter, export CSV, detail & catatan perkembangan | **Atlet Binaan**: pilih/lepas atlet, detail & catatan | – |
| Raport | Penilaian 7 aspek berbobot, predikat A–E, grafik tren, cetak | Sama, untuk atlet binaan | Lihat & cetak raport sendiri |
| Membership | Tambah/edit akun, aktivasi pendaftar baru, reset password, hapus | – | – |
| Dojang | Kelola dojang/kontingen | – | – |
| Jadwal | Semua jadwal, jadwal berulang mingguan | Jadwal sendiri + tombol absen | Jadwal untuk dojangnya |
| Kehadiran | – | Hadir/Izin/Sakit/Alpa, tersimpan otomatis | – |
| Turnamen | Kelola turnamen & peserta (kategori, hasil) | Turnamen atlet binaan | Turnamen saya |
| Keuangan | Iuran (termasuk iuran massal), verifikasi bukti bayar, transaksi, saldo | Status iuran atlet binaan, tandai lunas (tunai) | Tagihan, upload bukti bayar |
| Profile | Edit profil & ganti password | ✓ | ✓ (sabuk, tinggi, berat) |

Fitur umum: login dengan email atau username (`admin`, `pelatih`, `atlet`), daftar akun, lupa password
(email + telepon), cari email, pencarian cepat (tekan `/`), notifikasi, cetak halaman, export tabel ke CSV,
sinkronisasi berkala, tampilan mobile.

**Bobot raport:** Teknik Dasar 20%, Kondisi Fisik 20%, Taktik & Strategi 15%, Disiplin 15%,
Kehadiran 10% (terisi dari data absensi), Mental & Sportivitas 10%, Perkembangan 10%.
Predikat: A ≥ 90 (Sangat Baik), B ≥ 80 (Baik), C ≥ 70 (Cukup), D ≥ 60 (Perlu Bimbingan), E (Perlu Pembinaan).

## Struktur

```
index.html              Halaman aplikasi (SPA)
assets/css/app.css      Tema & tampilan responsif
assets/js/core.js       Utilitas, Store (server/demo), komponen UI (toast, modal, konfirmasi)
assets/js/app.js        Login/daftar/pemulihan, menu per peran, routing, topbar
assets/js/pages/*.js    Halaman: dashboard, athletes, membership (+dojang), schedule (+attendance),
                        tournament, finance, report, profile
assets/img/logo.svg     Logo pengganti — ganti dengan logo dojang Anda
api.php                 REST API (JSON)
server/                 bootstrap (sesi, respons), db (PDO, migrasi, seed), rules (hak akses)
database/schema.mysql.sql  Skema untuk dibuat manual (opsional)
config.sample.php       Contoh konfigurasi → salin menjadi config.php
```

## Menjalankan

### Uji lokal (tanpa database server)

Butuh PHP 8.1+ dengan ekstensi `pdo_sqlite`.

```bash
php -S localhost:8000
```

Buka <http://localhost:8000>. Database SQLite dibuat otomatis di `data/app.sqlite`.

### Mode demo (tanpa PHP sama sekali)

Bila `index.html` dibuka di hosting statis (atau `api.php` tidak menjawab), aplikasi otomatis
berjalan dalam **mode demo**: semua data disimpan di `localStorage` browser. Cocok untuk mencoba
tampilan, **bukan** untuk produksi (tidak ada keamanan server).

### Hosting (cPanel / shared hosting dengan MySQL)

1. Buat database & user MySQL di cPanel.
2. Upload semua file ke `public_html` (atau subfolder).
3. Salin `config.sample.php` menjadi `config.php`, lalu isi bagian MySQL:
   ```php
   'db_dsn'  => 'mysql:host=localhost;dbname=NAMA_DB;charset=utf8mb4',
   'db_user' => 'USER_DB',
   'db_pass' => 'PASSWORD_DB',
   ```
4. Buka situsnya. Tabel & akun awal dibuat otomatis.
5. **Segera login sebagai admin dan ganti password** (menu Profile), juga untuk akun demo
   pelatih/atlet, atau hapus akun demo lewat Membership. Untuk instalasi baru tanpa akun demo,
   set `'seed_demo_accounts' => false` sebelum membuka situs pertama kali (hanya akun admin yang dibuat).
6. Pastikan folder `data/` dan `uploads/` dapat ditulis oleh PHP.

File `.htaccess` sudah memblokir akses langsung ke `config.php`, `server/`, `data/`, dan `uploads/`
(Apache). Untuk Nginx, tambahkan aturan serupa:

```nginx
location ~ ^/(server|data|database|uploads)/ { deny all; }
location = /config.php { deny all; }
```

## Keamanan (perbaikan dibanding versi asli)

- Password disimpan sebagai hash (`password_hash`), tidak lagi teks biasa di `localStorage`.
- Sesi login memakai cookie `HttpOnly` + `SameSite=Lax`; permintaan POST wajib header khusus (anti-CSRF).
- Hak akses dicek di **server**: Atlet hanya bisa mengirim bukti bayar untuk tagihannya sendiri,
  Pelatih hanya bisa mengubah jadwal miliknya dan data atlet binaannya, dan seterusnya.
  Data yang dikirim ke Atlet juga disaring (tidak melihat iuran/raport atlet lain).
- Iuran yang menjadi Lunas otomatis dicatat sebagai pemasukan di server (tidak dobel).
- Pembatasan percobaan login/reset (5 kali gagal → kunci 5 menit).
- Bukti pembayaran diupload sungguhan (JPG/PNG/WEBP/PDF, maks 2 MB, dicek tipe filenya) dan hanya bisa dibuka
  oleh Admin, pemiliknya, atau pelatihnya.
- Reset password mandiri lewat email + telepon tetap tersedia seperti versi asli, tetapi bisa
  dimatikan dengan `'allow_self_reset' => false` (siapa pun yang tahu email & telepon seseorang bisa memakainya).

## API ringkas

Semua endpoint di `api.php?action=...` dan mengembalikan `{success, message?, ...}`.
Lihat komentar di bagian atas `api.php` untuk daftar lengkap. Simpan data memakai
`save_<koleksi>` dengan body `{"data": ...}`; server menggabungkan kiriman sesuai hak akses
lalu mengembalikan `state` terbaru.
