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
    // Buat akun demo (admin/pelatih/atlet) saat database masih kosong.
    'seed_demo_accounts' => true,

    // Izinkan reset password mandiri dengan email + nomor telepon.
    // Catatan: siapa pun yang tahu email & telepon seseorang bisa me-reset password-nya.
    // Matikan (false) di produksi bila tidak dibutuhkan; Admin tetap bisa me-reset.
    'allow_self_reset' => true,

    // Status awal akun yang mendaftar sendiri: 'Pending' atau 'Aktif'.
    'register_status' => 'Pending',

    // Upload bukti pembayaran.
    'upload_dir'      => __DIR__ . '/uploads',
    'upload_max_size' => 2 * 1024 * 1024, // 2 MB
];
