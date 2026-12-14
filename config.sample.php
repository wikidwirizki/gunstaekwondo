<?php
/**
 * Salin file ini menjadi config.php lalu sesuaikan.
 *
 *   cp config.sample.php config.php
 *
 * Tanpa config.php, aplikasi memakai SQLite di data/app.sqlite (cocok untuk uji lokal).
 */
return [
    // ---- Database -------------------------------------------------------
    // SQLite (default, tanpa server database):
    'db_dsn'  => 'sqlite:' . __DIR__ . '/data/app.sqlite',
    'db_user' => null,
    'db_pass' => null,

    // MySQL / MariaDB (hosting):
    // 'db_dsn'  => 'mysql:host=localhost;dbname=gunstaekwondo;charset=utf8mb4',
    // 'db_user' => 'gunstaekwondo',
    // 'db_pass' => 'ganti-password-ini',

    // ---- Aplikasi -------------------------------------------------------
    // Identitas platform: tampil di halaman login (tanpa ?a=kode), pemasangan awal,
    // dan panel Super Admin. Setelah login, setiap pengguna melihat nama & logo academy-nya.
    'app_name'    => 'Sistem Manajemen Taekwondo',
    'app_tagline' => 'Untuk academy & dojang taekwondo',
    'app_logo'    => 'assets/img/platform-logo.svg',

    // Kunci pemasangan. Saat database masih kosong, halaman pertama meminta
    // pembuatan akun Super Admin. Isi kunci ini di hosting publik agar hanya
    // Anda yang bisa melakukan pemasangan awal (kosong = tanpa kunci).
    'setup_key' => '',

    // Izinkan reset password mandiri dengan email + nomor telepon.
    // Catatan: siapa pun yang tahu email & telepon seseorang bisa me-reset password-nya.
    // Matikan (false) di produksi bila tidak dibutuhkan; Admin tetap bisa me-reset.
    'allow_self_reset' => true,

    // Pendaftaran mandiri dari halaman login. false = hanya Admin academy yang membuat akun
    // (menu Anggota → Tambah Member); calon anggota diarahkan menghubungi admin.
    'allow_register' => false,

    // Status awal akun yang mendaftar sendiri (bila allow_register true): 'Pending' atau 'Aktif'.
    'register_status' => 'Pending',

    // Upload bukti pembayaran.
    'upload_dir'      => __DIR__ . '/uploads',
    'upload_max_size' => 2 * 1024 * 1024, // 2 MB
];
