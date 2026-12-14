# Gun's Taekwondo Management System

Aplikasi web untuk mengelola dojang Taekwondo: atlet, membership, jadwal latihan, kehadiran,
turnamen, raport perkembangan, dan keuangan. Dibangun ulang dari hasil mempelajari
`gunstaekwondo.my.id`, dengan fitur dan alur yang sama tetapi struktur kode yang lebih rapi dan aman.

**Multi-academy.** Satu pemasangan bisa dipakai banyak academy (Gun's Taekwondo dan academy lain).
Setiap academy memiliki admin, anggota, jadwal, iuran, dan keuangan sendiri yang terpisah sepenuhnya.
Academy dan admin-nya dikelola oleh **Super Admin**.

## Super Admin & academy

| Menu Super Admin | Fungsi |
|---|---|
| Academy | Tambah academy (sekaligus admin pertamanya), edit nama/kode/kota/telepon, unggah logo, salin tautan login academy, nonaktifkan/aktifkan, hapus academy kosong |
| Admin Academy | Tambah admin ke academy mana pun, edit, nonaktifkan, reset password, hapus |

- **Pemasangan pertama:** saat database masih kosong, halaman pertama meminta pembuatan akun Super Admin.
  Isi `setup_key` di `config.php` agar hanya Anda yang bisa melakukannya di hosting publik.
- **Akun anggota dibuat Admin.** Pendaftaran mandiri ditutup secara bawaan (`allow_register => false`):
  layar login menampilkan "Hubungi admin academy" (tautan WhatsApp bila nomor telepon academy diisi), dan
  Admin membuat akun di menu **Anggota → Tambah Member**. Set `allow_register => true` di `config.php`
  untuk membuka formulir daftar lagi.
- **Tautan academy:** `https://situs-anda/app.html?a=KODE` menampilkan nama & logo academy di halaman login
  (ditambah `&daftar` untuk membuka formulir daftar bila pendaftaran dibuka).
- **Academy nonaktif:** semua akunnya tidak bisa login dan academy tidak muncul di formulir daftar (bila dibuka); data tetap tersimpan.
- **Identitas platform netral.** Halaman login (tanpa `?a=`), pemasangan awal, dan panel Super Admin memakai
  nama & logo platform: `app_name`, `app_tagline`, `app_logo` di `config.php` (bawaan: "Sistem Manajemen
  Taekwondo" dengan logo `assets/img/platform-logo.svg`). Logo tiap academy diunggah lewat menu Academy /
  Profil Academy, lalu dipakai di sidebar, halaman login `?a=kode`, dan kop raport.
- Sidebar menampilkan nama & logo academy pengguna yang login (inisial bila belum ada logo).
- **Admin academy** punya menu **Profil Academy**: ubah nama, kota, dan telepon academy; unggah/hapus
  logo; salin tautan login academy. Kode academy dan status aktif tetap diatur Super Admin.
- Super Admin hanya melihat jumlah akun per academy, tidak melihat data latihan/keuangan academy.

## Fitur per peran

| Menu | Admin | Pelatih | Atlet |
|---|---|---|---|
| Dashboard | Statistik member, dojang, turnamen, ringkasan keuangan, sebaran sabuk | Atlet binaan, jadwal minggu ini | Status membership, sabuk, latihan berikutnya, tagihan |
| Atlet | **Atlet Center**: filter, export CSV, detail & catatan perkembangan | **Atlet Binaan**: pilih/lepas atlet, detail & catatan | – |
| Raport | Penilaian 7 aspek berbobot, predikat A–E, grafik tren, cetak | Sama, untuk atlet binaan | Lihat & cetak raport sendiri |
| Membership | Tambah/edit akun, aktivasi akun, reset password, hapus | – | – |
| Dojang | Kelola dojang/kontingen | – | – |
| Profil Academy | Nama, kota, telepon, logo, tautan login academy | – | – |
| Jadwal | Semua jadwal, jadwal berulang mingguan | Jadwal sendiri + tombol absen | Jadwal untuk dojangnya |
| Kehadiran | – | Hadir/Izin/Sakit/Alpa, tersimpan otomatis | – |
| Turnamen | Kelola turnamen & peserta (kategori, hasil) | Turnamen atlet binaan | Turnamen saya |
| Keuangan | Iuran (termasuk iuran massal), verifikasi bukti bayar, transaksi, saldo | Status iuran atlet binaan, tandai lunas (tunai) | Tagihan, upload bukti bayar |
| Profile | Edit profil & ganti password | ✓ | ✓ (sabuk, tinggi, berat) |

Fitur umum: login dengan email atau username (bagian sebelum `@`, bila unik), daftar akun (opsional, `allow_register`), lupa password
(email + telepon), cari email, pencarian cepat (tekan `/`), notifikasi, cetak halaman, export tabel ke CSV,
sinkronisasi berkala, tampilan mobile.

**Bobot raport:** Teknik Dasar 20%, Kondisi Fisik 20%, Taktik & Strategi 15%, Disiplin 15%,
Kehadiran 10% (terisi dari data absensi), Mental & Sportivitas 10%, Perkembangan 10%.
Predikat: A ≥ 90 (Sangat Baik), B ≥ 80 (Baik), C ≥ 70 (Cukup), D ≥ 60 (Perlu Bimbingan), E (Perlu Pembinaan).

## Struktur

```
index.html              Halaman depan (profil Gun's Taekwondo) + tombol Masuk/Daftar
assets/css/landing.css  Tampilan halaman depan
assets/js/landing.js    Pengaturan halaman depan (slug academy, WhatsApp, Instagram, alamat)
app.html                Halaman aplikasi (SPA)
assets/css/app.css      Tema & tampilan responsif
assets/js/core.js       Utilitas, Store (state + perubahan per baris), Remote (data berhalaman), komponen UI
assets/js/app.js        Pemasangan awal, login/daftar/pemulihan, menu per peran, routing, topbar
assets/js/pages/*.js    Halaman: dashboard, athletes, membership (+dojang), schedule (+attendance),
                        tournament, finance, report, profile, academies (Super Admin)
assets/img/             Logo platform (platform-logo.svg, platform-192.png, platform-favicon.png) & logo Gun's (logo.webp, logo-192.png)
api.php                 REST API (JSON)
server/bootstrap.php    Konfigurasi, sesi, respons JSON (gzip)
server/db.php           PDO, skema tabel, migrasi otomatis, pembatasan per academy, validasi entitas
server/actions.php      Aksi data per entitas + hak akses per peran
server/platform.php     Super Admin: academy, admin academy, logo, pemasangan awal
database/schema.mysql.sql  Skema untuk dibuat manual (opsional)
config.sample.php       Contoh konfigurasi → salin menjadi config.php
```

## Halaman depan

`index.html` adalah halaman profil Gun's Taekwondo Academy; aplikasi ada di `app.html`.
Tombol **Masuk** membuka `app.html?a=gunstaekwondo` (buat academy dengan slug `gunstaekwondo` di panel
Super Admin) dan **Daftar** membuka chat WhatsApp admin dengan pesan pendaftaran; admin lalu membuatkan akun. Ubah nomor WhatsApp,
Instagram, alamat, dan slug di bagian atas `assets/js/landing.js`; teks profil, program, dan jadwal di
`index.html` (cari komentar `GANTI`). Foto (banner atlet, tentang, program) ditandai komentar `FOTO`; banner paling bagus memakai foto atlet
tanpa latar (PNG transparan), misalnya `assets/img/hero-atlet.png`. Tautan lama seperti `/?a=slug` atau `/#/...` diteruskan otomatis ke `app.html`.

## Menjalankan

### Uji lokal (tanpa database server)

Butuh PHP 8.1+ dengan ekstensi `pdo_sqlite`.

```bash
php -S localhost:8000
```

Buka <http://localhost:8000>. Database SQLite dibuat otomatis di `data/app.sqlite`, lalu halaman
**Pemasangan Awal** meminta pembuatan akun Super Admin. Setelah itu tambahkan academy beserta admin-nya
di menu **Academy**.

Aplikasi membutuhkan `api.php` yang dijalankan oleh **PHP 8.1+**. Membuka `app.html` dengan klik dua kali,
VS Code Live Server, GitHub Pages, atau hosting statis **tidak bisa** (PHP tidak berjalan). Bila server tidak
dapat dihubungi, aplikasi menampilkan penyebabnya dan tombol **Coba Lagi**:

| Pesan | Solusi |
|---|---|
| Aplikasi dibuka langsung dari file (file://) | Jalankan `php -S localhost:8000` lalu buka `http://localhost:8000` |
| PHP tidak berjalan: api.php dikirim sebagai teks biasa | Pakai server PHP (php -S, XAMPP/Laragon) atau hosting yang mendukung PHP |
| Versi PHP di server adalah 7.x / 8.0 | Ubah versi PHP di cPanel (Select PHP Version / MultiPHP Manager) ke 8.1+ |
| Ekstensi PHP "pdo_sqlite"/"pdo_mysql" belum aktif | Aktifkan ekstensinya di panel hosting |
| File database tidak dapat dibuat | Pastikan folder `data/` dapat ditulis PHP (permission 755/775) |
| Login MySQL ditolak / Database tidak ditemukan | Periksa `db_dsn`, `db_user`, `db_pass` di `config.php` |
| api.php tidak ditemukan (404) | Unggah juga `api.php` dan folder `server/` ke folder yang sama dengan `app.html` |

### Hosting (cPanel / shared hosting dengan MySQL)

1. Buat database & user MySQL di cPanel.
2. Upload semua file ke `public_html` (atau subfolder).
3. Salin `config.sample.php` menjadi `config.php`, lalu isi bagian MySQL:
   ```php
   'db_dsn'  => 'mysql:host=localhost;dbname=NAMA_DB;charset=utf8mb4',
   'db_user' => 'USER_DB',
   'db_pass' => 'PASSWORD_DB',
   ```
   Disarankan juga mengisi `'setup_key' => 'kunci-rahasia-anda'`.
4. Buka situsnya. Tabel dibuat otomatis dan halaman **Pemasangan Awal** muncul: buat akun Super Admin
   (isi kunci pemasangan bila `setup_key` diisi).
5. Login sebagai Super Admin → menu **Academy** → **+ Tambah Academy** (nama, kode, admin pertama).
   Berikan email & password admin kepada pengelola academy; mereka mengelola anggota, jadwal, dan iuran.
6. Admin academy membuat akun atlet & pelatih (menu **Anggota → Tambah Member**) lalu membagikan tautan login academy (tombol **Salin Tautan**).
7. Pastikan folder `data/` dan `uploads/` dapat ditulis oleh PHP.

### Memperbarui dari versi sebelumnya

Database lama (satu academy) diperbarui otomatis saat situs dibuka: semua akun dan data lama
dipindahkan ke academy **Gun's Taekwondo Academy** (kode `gunstaekwondo`; nama & kode bisa diatur lewat
`legacy_academy_name` / `legacy_academy_slug` di `config.php` sebelum pembaruan). Semua akun lama tetap
login seperti biasa. Untuk membuat Super Admin, isi `setup_key` di `config.php`, lalu klik
**Buat akun Super Admin** di bawah formulir login dan masukkan kunci tersebut (wajib untuk database
yang sudah berisi akun, agar pengunjung tidak bisa mengambil alih). Akun demo dari versi lama (`admin123`, `pelatih123`, `atlet123`) sebaiknya diganti
password-nya atau dihapus.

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
- Data setiap academy terpisah di server: semua kueri dibatasi `academy_id` akun yang login, sehingga
  admin academy A tidak bisa melihat atau mengubah akun, iuran, maupun bukti bayar academy B.
- Tidak ada akun bawaan/demo. Password Super Admin dan admin academy minimal 8 karakter.
- Bukti pembayaran diupload sungguhan (JPG/PNG/WEBP/PDF, maks 2 MB, dicek tipe filenya) dan hanya bisa dibuka
  oleh Admin, pemiliknya, atau pelatihnya.
- Reset password mandiri lewat email + telepon tetap tersedia seperti versi asli, tetapi bisa
  dimatikan dengan `'allow_self_reset' => false` (siapa pun yang tahu email & telepon seseorang bisa memakainya).

## Model data & performa

Data disimpan dalam tabel-tabel ternormalisasi (`academies`, `users`, `dojang`, `schedules`, `tournaments`,
`tournament_participants`, `coach_athletes`, `fees`, `transactions`, `attendance`, `assessments`,
`athlete_notes`) lengkap dengan index; setiap tabel data memiliki kolom `academy_id`. Database versi lama (satu dokumen JSON per koleksi di tabel
`collections`) **dipindahkan otomatis** saat api.php pertama kali dijalankan; tabel lama disimpan
sebagai `collections_v1` untuk cadangan.

- **State awal ringan.** Setelah login, browser hanya menerima data yang sering dipakai: akun, dojang,
  jadwal 30 hari terakhir dan seterusnya, turnamen, iuran yang belum lunas, serta ringkasan yang dihitung
  database (persentase kehadiran, raport terakhir, total keuangan). Riwayat (iuran lunas, transaksi,
  jadwal lama, absensi, raport) dimuat per halaman saat dibuka.
- **Simpan per baris.** Setiap aksi mengubah satu (atau sedikit) baris dan hanya mengembalikan perubahan
  (`changes`), bukan seluruh data. Tidak ada lagi "simpan seluruh koleksi".
- **Aman dari tumpang-tindih.** Setiap baris punya kolom `version`. Bila dua orang mengubah data yang
  sama, simpanan kedua ditolak (HTTP 409) dan aplikasi memuat data terbaru, tidak menimpa diam-diam.
- **Respons dikompres** (gzip) bila server belum melakukannya.

Uji beban (SQLite, PHP 8, 405 akun, 1.464 jadwal, 58 ribu absensi, 9.600 iuran, 9.200 transaksi):
state awal Admin ±240 KB (±17 KB terkompres) dalam ±80 ms; daftar berhalaman 1–20 ms.

## API ringkas

Semua endpoint di `api.php?action=...` (POST JSON, header `X-Requested-With: GunsTaekwondo`) dan
mengembalikan `{success, message?, ...}`. Daftar lengkap ada di komentar bagian atas `api.php`.

| Kelompok | Aksi |
|---|---|
| Umum | `ping` (status server, perlu pemasangan, daftar academy aktif), `setup` (Super Admin pertama) |
| Akun | `login`, `logout`, `register` (`academyId`, hanya bila `allow_register`), `find_account`, `reset_password`, `state`, `save_profile`, `save_member`, `delete_user`, `admin_reset_password` |
| Super Admin | `academy_save` (baru: sertakan `admin`), `academy_delete`, `academy_logo` (multipart; `remove=1` untuk menghapus), `admin_save`, `admin_reset`, `admin_delete`, `logo` (GET, publik) |
| Admin academy | `academy_profile` (`name`, `city`, `phone`, `version`), `academy_logo` (academy sendiri) |
| Dojang | `dojang_save`, `dojang_delete` |
| Jadwal & absensi | `schedule_save` (`repeatWeeks` 1–26), `schedule_delete`, `schedules_list`, `attendance_list`, `attendance_set` |
| Turnamen | `tournament_save`, `tournament_delete`, `participant_save`, `participant_delete` |
| Atlet | `coach_athletes_set`, `note_save`, `assessments_list`, `assessment_save`, `assessment_delete` |
| Keuangan | `fees_list`, `fee_save`, `fee_delete`, `fee_bulk`, `fee_pay`, `fee_verify`, `transactions_list`, `transaction_save`, `transaction_delete` |
| File | `upload_proof` (multipart), `proof` (GET) |

Aksi `*_save` membuat data baru bila `id` kosong, atau mengubahnya bila `id` diisi (sertakan
`version` dari data yang sedang diedit). Aksi `*_list` menerima `page` dan filter, lalu mengembalikan
`{items, total, page, pages, perPage}`.
