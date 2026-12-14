<?php
declare(strict_types=1);

/**
 * Aksi Super Admin: mengelola academy (tenant) dan akun Admin tiap academy.
 * Super Admin tidak terikat academy (academy_id kosong) dan tidak melihat
 * data latihan/keuangan academy mana pun, hanya ringkasan jumlah akun.
 */

const SUPER_ROLE = 'Super Admin';

function is_super(array $u): bool
{
    return $u['role'] === SUPER_ROLE;
}

function super_exists(): bool
{
    return (bool)q('SELECT 1 FROM users WHERE role = ? LIMIT 1', [SUPER_ROLE])->fetchColumn();
}

/** URL logo academy untuk klien. Logo unggahan disajikan lewat api.php?action=logo. */
function logo_url(string $logo): string
{
    if ($logo === '') {
        return '';
    }
    return preg_match('/^logo-[a-z0-9-]+\.(png|jpg|webp)$/', $logo) ? 'api.php?action=logo&f=' . rawurlencode($logo) : $logo;
}

function academy_public(?array $a): ?array
{
    if (!$a) {
        return null;
    }
    $out = academy_out($a);
    $out['logo'] = logo_url($a['logo']);
    return $out;
}

/** Academy aktif untuk formulir pendaftaran (data publik). */
function academies_public(): array
{
    return array_map(fn($a) => ['id' => $a['id'], 'name' => $a['name'], 'slug' => $a['slug'], 'city' => $a['city'], 'phone' => $a['phone'], 'logo' => logo_url($a['logo'])],
        q("SELECT * FROM academies WHERE status = 'Aktif' ORDER BY name")->fetchAll());
}

function platform_state(): array
{
    $academies = array_map(fn($a) => ['logo' => logo_url($a['logo'])] + $a, academies_with_stats());
    $admins = array_map(fn($r) => user_row_to_public($r),
        q("SELECT * FROM users WHERE role = 'Admin' ORDER BY name")->fetchAll());
    return ['academies' => $academies, 'admins' => $admins];
}

function require_super(array $me): void
{
    if (!is_super($me)) {
        fail('Hanya Super Admin yang dapat melakukan ini.', 403);
    }
}

/** Validasi data akun baru (Admin academy / Super Admin pertama). */
function new_account_fields(array $a): array
{
    $name = clean_text($a['name'] ?? '', 120);
    $email = strtolower(trim((string)($a['email'] ?? '')));
    $phone = clean_text($a['phone'] ?? '', 30);
    $pass = (string)($a['password'] ?? '');
    if ($name === '') {
        fail('Nama admin wajib diisi.', 422);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('Format email admin tidak valid.', 422);
    }
    if (strlen($pass) < 8) {
        fail('Password admin minimal 8 karakter.', 422);
    }
    if (user_find($email)) {
        fail("Email $email sudah terdaftar.", 409);
    }
    return ['name' => $name, 'email' => $email, 'phone' => $phone, 'password' => $pass];
}

function platform_out(string $message, array $extra = []): never
{
    ok(['platform' => platform_state(), 'message' => $message] + $extra);
}

/* ============================================================ academies */

function act_academy_save(array $me, array $b): never
{
    require_super($me);
    $id = mb_substr(trim((string)($b['id'] ?? '')), 0, 64);
    $name = clean_text($b['name'] ?? '', 160);
    $slug = strtolower(trim((string)($b['slug'] ?? '')));
    $city = clean_text($b['city'] ?? '', 120);
    $phone = clean_text($b['phone'] ?? '', 40);
    $status = in_array($b['status'] ?? '', ACADEMY_STATUS, true) ? $b['status'] : 'Aktif';
    if ($name === '') {
        fail('Nama academy wajib diisi.', 422);
    }
    if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/', $slug)) {
        fail('Kode academy 3–40 karakter: huruf kecil, angka, dan tanda hubung.', 422);
    }
    $dup = q('SELECT id FROM academies WHERE slug = ? AND id <> ?', [$slug, $id])->fetchColumn();
    if ($dup) {
        fail('Kode academy sudah dipakai.', 409);
    }
    $cols = ['name' => $name, 'slug' => $slug, 'city' => $city, 'phone' => $phone, 'status' => $status];

    if ($id) {
        $old = academy_find($id) ?? fail('Academy tidak ditemukan.', 404);
        $version = isset($b['version']) && is_numeric($b['version']) ? (int)$b['version'] : null;
        if ($version !== null && (int)$old['version'] !== $version) {
            conflict();
        }
        $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($cols)));
        q("UPDATE academies SET $sets, version = version + 1, updated_at = ? WHERE id = ?", array_merge(array_values($cols), [now(), $id]));
        platform_out('Data academy tersimpan.');
    }

    // Academy baru wajib langsung punya Admin agar bisa dipakai.
    $admin = new_account_fields(is_array($b['admin'] ?? null) ? $b['admin'] : []);
    $id = new_id('academy-');
    tx(function () use ($id, $cols, $admin) {
        q('INSERT INTO academies (id,name,slug,city,phone,logo,status,created_at,version,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
            [$id, $cols['name'], $cols['slug'], $cols['city'], $cols['phone'], '', $cols['status'], now(), now()]);
        user_insert(['email' => $admin['email'], 'name' => $admin['name'], 'phone' => $admin['phone'], 'role' => 'Admin',
                     'belt' => '-', 'status' => 'Aktif', 'academyId' => $id], $admin['password']);
    });
    platform_out('Academy dan akun admin berhasil dibuat.', ['id' => $id]);
}

/** Hapus academy hanya bila belum ada akun di dalamnya (mencegah kehilangan data). */
function act_academy_delete(array $me, array $b): never
{
    require_super($me);
    $a = academy_find((string)($b['id'] ?? '')) ?? fail('Academy tidak ditemukan.', 404);
    if ((int)q('SELECT COUNT(*) FROM users WHERE academy_id = ?', [$a['id']])->fetchColumn() > 0) {
        fail('Academy masih memiliki akun. Nonaktifkan academy, atau hapus semua akunnya lebih dulu.', 409);
    }
    tx(function () use ($a) {
        foreach (TENANT_TABLES as $t) {
            q("DELETE FROM $t WHERE academy_id = ?", [$a['id']]);
        }
        q('DELETE FROM academies WHERE id = ?', [$a['id']]);
    });
    remove_logo_file($a['logo']);
    platform_out('Academy dihapus.');
}

function remove_logo_file(string $logo): void
{
    if (preg_match('/^logo-[a-z0-9-]+\.(png|jpg|webp)$/', $logo)) {
        @unlink(app_config()['upload_dir'] . '/' . $logo);
    }
}

/** Admin academy: ubah nama, kota, dan telepon academy-nya sendiri (kode & status diatur Super Admin). */
function act_academy_profile(array $me, array $b): never
{
    if ($me['role'] !== 'Admin') {
        fail('Hanya Admin academy yang dapat mengubah profil academy.', 403);
    }
    $a = academy_find(require_tenant()) ?? fail('Academy tidak ditemukan.', 404);
    $name = clean_text($b['name'] ?? '', 160);
    if ($name === '') {
        fail('Nama academy wajib diisi.', 422);
    }
    $version = isset($b['version']) && is_numeric($b['version']) ? (int)$b['version'] : null;
    if ($version !== null && (int)$a['version'] !== $version) {
        conflict();
    }
    q('UPDATE academies SET name = ?, city = ?, phone = ?, version = version + 1, updated_at = ? WHERE id = ?',
        [$name, clean_text($b['city'] ?? '', 120), clean_text($b['phone'] ?? '', 40), now(), $a['id']]);
    ok(['academy' => academy_public(academy_find($a['id'])), 'message' => 'Profil academy tersimpan.']);
}

/**
 * Unggah atau hapus logo academy (multipart: id, file | remove=1).
 * Super Admin: academy mana pun. Admin: hanya academy-nya sendiri.
 */
function action_academy_logo(): void
{
    $me = require_login();
    if (is_super($me)) {
        $a = academy_find((string)($_POST['id'] ?? '')) ?? fail('Academy tidak ditemukan.', 404);
    } elseif ($me['role'] === 'Admin') {
        $a = academy_find(require_tenant()) ?? fail('Academy tidak ditemukan.', 404);
    } else {
        fail('Akses ditolak.', 403);
    }
    $done = function (string $message) use ($me, $a): never {
        if (is_super($me)) {
            platform_out($message);
        }
        ok(['academy' => academy_public(academy_find($a['id'])), 'message' => $message]);
    };
    if (!empty($_POST['remove'])) {
        q("UPDATE academies SET logo = '', version = version + 1, updated_at = ? WHERE id = ?", [now(), $a['id']]);
        remove_logo_file($a['logo']);
        $done('Logo academy dihapus.');
    }
    $file = $_FILES['file'] ?? null;
    if (!$file || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        fail('File logo tidak terkirim.', 422);
    }
    if ($file['size'] > 1024 * 1024) {
        fail('Ukuran logo maksimal 1 MB.', 413);
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime] ?? null;
    if ($ext === null) {
        fail('Format logo harus PNG, JPG, atau WEBP.', 415);
    }
    $dir = app_config()['upload_dir'];
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    $name = 'logo-' . substr(sha1($a['id']), 0, 10) . '-' . bin2hex(random_bytes(6)) . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) {
        fail('Gagal menyimpan logo.', 500);
    }
    q('UPDATE academies SET logo = ?, version = version + 1, updated_at = ? WHERE id = ?', [$name, now(), $a['id']]);
    remove_logo_file($a['logo']);
    $done('Logo academy diperbarui.');
}

/** Logo academy bersifat publik (tampil di halaman login & daftar). */
function action_view_logo(): void
{
    $f = (string)($_GET['f'] ?? '');
    if (!preg_match('/^logo-[a-z0-9-]+\.(png|jpg|webp)$/', $f, $m)) {
        fail('File tidak valid.', 400);
    }
    $full = app_config()['upload_dir'] . '/' . $f;
    if (!is_file($full)) {
        fail('File tidak ditemukan.', 404);
    }
    $types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
    header_remove('Content-Type');
    header_remove('Cache-Control');
    header('Content-Type: ' . $types[$m[1]]);
    header('Cache-Control: public, max-age=86400');
    header('Content-Length: ' . filesize($full));
    readfile($full);
    exit;
}

/* =============================================================== admins */

function require_admin_account(string $email): array
{
    $u = user_find($email);
    if (!$u || $u['role'] !== 'Admin') {
        fail('Akun admin tidak ditemukan.', 404);
    }
    return $u;
}

/** Tambah admin baru ke academy, atau ubah nama/telepon/status admin. */
function act_admin_save(array $me, array $b): never
{
    require_super($me);
    $original = strtolower(trim((string)($b['originalEmail'] ?? '')));
    if ($original === '') {
        $a = academy_find((string)($b['academyId'] ?? '')) ?? fail('Pilih academy untuk admin ini.', 422);
        $acc = new_account_fields($b);
        user_insert(['email' => $acc['email'], 'name' => $acc['name'], 'phone' => $acc['phone'], 'role' => 'Admin',
                     'belt' => '-', 'status' => 'Aktif', 'academyId' => $a['id']], $acc['password']);
        platform_out('Admin baru berhasil ditambahkan.');
    }
    $u = require_admin_account($original);
    $fields = [];
    if (array_key_exists('name', $b)) {
        $fields['name'] = clean_text($b['name'], 120);
        if ($fields['name'] === '') {
            fail('Nama admin wajib diisi.', 422);
        }
    }
    if (array_key_exists('phone', $b)) {
        $fields['phone'] = clean_text($b['phone'], 30);
    }
    if (array_key_exists('status', $b)) {
        $fields['status'] = $b['status'] === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif';
    }
    user_update($u['email'], $fields);
    platform_out('Data admin tersimpan.');
}

function act_admin_reset(array $me, array $b): never
{
    require_super($me);
    $u = require_admin_account((string)($b['email'] ?? ''));
    $pass = (string)($b['password'] ?? '');
    if (strlen($pass) < 8) {
        fail('Password minimal 8 karakter.', 422);
    }
    user_update($u['email'], ['password' => $pass]);
    platform_out('Password admin berhasil direset.');
}

function act_admin_delete(array $me, array $b): never
{
    require_super($me);
    $u = require_admin_account((string)($b['email'] ?? ''));
    $left = (int)q("SELECT COUNT(*) FROM users WHERE academy_id = ? AND role = 'Admin' AND email <> ?", [$u['academy_id'], $u['email']])->fetchColumn();
    if ($left === 0 && academy_find($u['academy_id'])) {
        fail('Admin terakhir sebuah academy tidak dapat dihapus. Tambahkan admin lain lebih dulu.', 409);
    }
    user_delete($u['email']);
    platform_out('Akun admin dihapus.');
}

function platform_actions(): array
{
    return ['academy_save', 'academy_delete', 'admin_save', 'admin_reset', 'admin_delete'];
}

/* ================================================================ setup */

/** Pemasangan pertama: buat akun Super Admin bila belum ada. */
function action_setup(): void
{
    $key = 'setup:' . client_ip();
    throttle_check($key);
    $b = body();
    $result = tx(function () use ($b, $key) {
        if (super_exists()) {
            fail('Pemasangan sudah selesai. Silakan login.', 409);
        }
        $need = (string)app_config()['setup_key'];
        // Database yang sudah berisi akun (pembaruan dari versi lama) wajib memakai kunci,
        // agar pengunjung situs tidak bisa mengambil alih peran Super Admin.
        if ($need === '' && q('SELECT 1 FROM users LIMIT 1')->fetchColumn()) {
            fail('Database sudah berisi akun. Isi setup_key di config.php untuk membuat Super Admin.', 403);
        }
        if ($need !== '' && !hash_equals($need, (string)($b['setupKey'] ?? ''))) {
            throttle_fail($key);
            fail('Kunci pemasangan salah.', 403);
        }
        $acc = new_account_fields($b);
        user_insert(['email' => $acc['email'], 'name' => $acc['name'], 'phone' => $acc['phone'], 'role' => SUPER_ROLE,
                     'belt' => '-', 'status' => 'Aktif', 'academyId' => ''], $acc['password']);
        return user_find($acc['email']);
    });
    throttle_clear($key);
    session_regenerate_id(true);
    $_SESSION['email'] = $result['email'];
    ok(session_payload($result) + ['message' => 'Akun Super Admin berhasil dibuat.']);
}
