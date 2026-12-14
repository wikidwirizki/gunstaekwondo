<?php
declare(strict_types=1);

/**
 * Sistem Manajemen Dojang (multi-academy) — API
 *
 *   GET  api.php?action=ping                  {loggedIn, needsSetup, app, academies}
 *   POST api.php?action=setup                 Pemasangan pertama: buat Super Admin {name, email, phone, password, setupKey?}
 *   GET  api.php?action=state                 Data sesuai peran pengguna yang login
 *   POST api.php?action=login                 {email, password}
 *   POST api.php?action=logout
 *   POST api.php?action=register              {academyId, name, email, phone, password, role}
 *   POST api.php?action=find_account          {name, phone}
 *   POST api.php?action=reset_password        {email, phone, password}
 *   POST api.php?action=save_profile          {name, email, phone, belt, contingentId, height, weight, currentPassword?, newPassword?}
 *   POST api.php?action=save_member           (Admin) {originalEmail?, user:{...}, password?}
 *   POST api.php?action=delete_user           (Admin) {email}
 *   POST api.php?action=admin_reset_password  (Admin) {email, password}
 *
 * Aksi data (POST, JSON) — lihat server/actions.php:
 *   dojang_save/delete, schedule_save/delete, schedules_list, tournament_save/delete,
 *   participant_save/delete, coach_athletes_set, note_save, attendance_list/set,
 *   fee_save/delete/bulk/pay/verify, fees_list, transaction_save/delete, transactions_list,
 *   assessments_list, assessment_save/delete
 * Aksi ubah mengembalikan {changes: {...}}; kirim `version` saat update untuk deteksi konflik (409).
 *   POST api.php?action=upload_proof          multipart: file
 *   GET  api.php?action=proof&path=uploads/.. Menampilkan bukti pembayaran (Admin/pemilik/pelatih)
 *
 * Super Admin (server/platform.php): academy_save/delete, admin_save/reset/delete,
 *   academy_logo (multipart: id, file | remove=1), logo&f=... (publik).
 * Admin academy: academy_profile {name, city, phone, version}, academy_logo (academy sendiri).
 *
 * Semua respons JSON berbentuk {success: bool, message?: string, ...}.
 */

// Cek versi PHP sebelum memuat kode yang memakai sintaks PHP 8.1.
if (PHP_VERSION_ID < 80100) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Versi PHP di server adalah ' . PHP_VERSION
        . ', sedangkan aplikasi ini butuh PHP 8.1 atau lebih baru. Ubah versi PHP di panel hosting (cPanel: "Select PHP Version" / "MultiPHP Manager").']);
    exit;
}
foreach (['pdo', 'json', 'mbstring', 'fileinfo'] as $ext) {
    if (!extension_loaded($ext)) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => "Ekstensi PHP \"$ext\" belum aktif. Aktifkan di panel hosting (Select PHP Version → Extensions)."]);
        exit;
    }
}

require __DIR__ . '/server/bootstrap.php';
require __DIR__ . '/server/db.php';
require __DIR__ . '/server/actions.php';
require __DIR__ . '/server/platform.php';

const ROLES = ['Admin', 'Pelatih', 'Atlet'];
const BELTS = ['Putih', 'Kuning', 'Hijau', 'Biru', 'Merah', 'Merah Strip Hitam', 'Hitam', '-'];

start_session();
$action = (string)($_GET['action'] ?? '');

try {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        require_ajax_header();
    }
    route($action);
} catch (PDOException $e) {
    error_log('[gt] DB error: ' . $e->getMessage());
    fail(db_error_hint($e->getMessage()), 500);
} catch (Throwable $e) {
    error_log('[gt] ' . $e->getMessage());
    fail('Terjadi kesalahan pada server.', 500);
}

function route(string $action): void
{
    $data = data_actions();
    if (isset($data[$action])) {
        require_post();
        $me = require_academy_user();
        ('act_' . $action)($me, body());
    }
    if (in_array($action, platform_actions(), true)) {
        require_post();
        ('act_' . $action)(require_login(), body());
    }

    switch ($action) {
        case 'ping':
            $cfg = app_config();
            ok([
                'time' => gmdate('c'), 'loggedIn' => !empty($_SESSION['email']),
                'needsSetup' => !super_exists(), 'setupKey' => (string)$cfg['setup_key'] !== '',
                'allowRegister' => !empty($cfg['allow_register']),
                'hasUsers' => (bool)q('SELECT 1 FROM users LIMIT 1')->fetchColumn(),
                'app' => ['name' => $cfg['app_name'], 'tagline' => $cfg['app_tagline'], 'logo' => $cfg['app_logo']],
                'academies' => academies_public(),
            ]);

        case 'setup':
            require_post();
            action_setup();

        case 'state':
            ok(session_payload(require_login()));

        case 'academy_logo':
            require_post();
            action_academy_logo();

        case 'academy_profile':
            require_post();
            act_academy_profile(require_academy_user(), body());

        case 'logo':
            action_view_logo();

        case 'login':
            require_post();
            action_login();

        case 'logout':
            require_post();
            $_SESSION = [];
            session_destroy();
            ok();

        case 'register':
            require_post();
            action_register();

        case 'find_account':
            require_post();
            action_find_account();

        case 'reset_password':
            require_post();
            action_reset_password();

        case 'save_profile':
            require_post();
            action_save_profile();

        case 'save_member':
            require_post();
            action_save_member();

        case 'delete_user':
            require_post();
            action_delete_user();

        case 'admin_reset_password':
            require_post();
            require_role('Admin');
            $b = body();
            $user = user_in_tenant((string)($b['email'] ?? '')) ?? fail('Akun tidak ditemukan.', 404);
            $pass = (string)($b['password'] ?? '');
            if (strlen($pass) < 6) {
                fail('Password minimal 6 karakter.', 422);
            }
            user_update($user['email'], ['password' => $pass]);
            ok(['message' => 'Password berhasil direset.']);

        case 'upload_proof':
            require_post();
            action_upload_proof();

        case 'proof':
            action_view_proof();
    }
    fail('Aksi tidak dikenal.', 404);
}

/* ================================================================ auth */

function action_login(): void
{
    $b = body();
    $login = (string)($b['email'] ?? '');
    $pass = (string)($b['password'] ?? '');
    $key = 'login:' . strtolower(trim($login)) . ':' . client_ip();
    throttle_check($key);

    $user = user_find_login($login);
    if (!$user || !password_verify($pass, $user['password_hash'])) {
        throttle_fail($key);
        fail('Email/username atau password salah.', 401);
    }
    if ($user['status'] === 'Tidak Aktif') {
        fail('Akun Anda dinonaktifkan. Hubungi Admin.', 403);
    }
    check_academy_active($user);
    throttle_clear($key);
    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
        user_update($user['email'], ['password' => $pass]);
    }
    session_regenerate_id(true);
    $_SESSION['email'] = $user['email'];
    ok(session_payload($user));
}

/** Respons setelah login/muat ulang: akun, academy-nya, dan data sesuai peran. */
function session_payload(array $user): array
{
    tenant($user['academy_id']);
    if (is_super($user)) {
        return ['user' => user_row_to_public($user), 'academy' => null, 'platform' => platform_state()];
    }
    return ['user' => user_row_to_public($user), 'academy' => academy_public(academy_find($user['academy_id'])), 'state' => state_for($user)];
}

/** Akun academy yang dinonaktifkan Super Admin tidak bisa dipakai. */
function check_academy_active(array $user): void
{
    if (is_super($user)) {
        return;
    }
    $a = academy_find($user['academy_id']);
    if (!$a || $a['status'] !== 'Aktif') {
        fail('Academy Anda sedang dinonaktifkan. Hubungi pengelola platform.', 403);
    }
}

function action_register(): void
{
    if (empty(app_config()['allow_register'])) {
        fail('Pendaftaran online ditutup. Hubungi admin academy untuk dibuatkan akun.', 403);
    }
    $b = body();
    $name = clean_text($b['name'] ?? '', 120);
    $email = strtolower(trim((string)($b['email'] ?? '')));
    $phone = clean_text($b['phone'] ?? '', 30);
    $pass = (string)($b['password'] ?? '');
    $role = (string)($b['role'] ?? 'Atlet');
    $academy = academy_find((string)($b['academyId'] ?? ''));
    if (!$academy || $academy['status'] !== 'Aktif') {
        fail('Pilih academy tempat Anda berlatih.', 422);
    }

    if ($name === '' || $phone === '') {
        fail('Nama dan nomor telepon wajib diisi.', 422);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('Format email tidak valid.', 422);
    }
    if (strlen($pass) < 6) {
        fail('Password minimal 6 karakter.', 422);
    }
    if (!in_array($role, ['Atlet', 'Pelatih'], true)) {
        fail('Peran tidak valid.', 422);
    }
    if (user_find($email)) {
        fail('Email sudah terdaftar.', 409);
    }
    $status = app_config()['register_status'] === 'Aktif' ? 'Aktif' : 'Pending';
    user_insert(['email' => $email, 'name' => $name, 'phone' => $phone, 'role' => $role, 'status' => $status,
                 'belt' => $role === 'Atlet' ? 'Putih' : '-', 'academyId' => $academy['id']], $pass);
    ok(['message' => 'Pendaftaran berhasil. Silakan login.']);
}

function action_find_account(): void
{
    $b = body();
    $key = 'find:' . client_ip();
    throttle_check($key);
    $name = strtolower(clean_text($b['name'] ?? '', 120));
    $phone = preg_replace('/\D/', '', (string)($b['phone'] ?? ''));
    foreach (db()->query('SELECT email, name, phone FROM users')->fetchAll() as $u) {
        if (strtolower(trim($u['name'])) === $name && $phone !== '' && preg_replace('/\D/', '', $u['phone']) === $phone) {
            ok(['user' => ['email' => mask_email($u['email'])]]);
        }
    }
    throttle_fail($key);
    fail('Data nama dan nomor telepon tidak cocok dengan akun mana pun.', 404);
}

function action_reset_password(): void
{
    if (empty(app_config()['allow_self_reset'])) {
        fail('Reset password mandiri dinonaktifkan. Hubungi Admin.', 403);
    }
    $b = body();
    $key = 'reset:' . client_ip();
    throttle_check($key);
    $user = user_find((string)($b['email'] ?? ''));
    $phone = preg_replace('/\D/', '', (string)($b['phone'] ?? ''));
    if (!$user || $phone === '' || preg_replace('/\D/', '', $user['phone']) !== $phone) {
        throttle_fail($key);
        fail('Email dan nomor telepon tidak cocok.', 404);
    }
    $pass = (string)($b['password'] ?? '');
    if (strlen($pass) < 6) {
        fail('Password minimal 6 karakter.', 422);
    }
    throttle_clear($key);
    user_update($user['email'], ['password' => $pass]);
    ok(['message' => 'Password berhasil diubah. Silakan login.']);
}

/* ============================================================== users */

function validate_profile_fields(array $b, bool $isAthlete): array
{
    $out = [];
    if (array_key_exists('name', $b)) {
        $out['name'] = clean_text($b['name'], 120);
        if ($out['name'] === '') {
            fail('Nama wajib diisi.', 422);
        }
    }
    if (array_key_exists('phone', $b)) {
        $out['phone'] = clean_text($b['phone'], 30);
    }
    if (array_key_exists('contingentId', $b)) {
        $cid = (string)$b['contingentId'];
        $out['contingentId'] = $cid !== '' && q('SELECT 1 FROM dojang WHERE id = ? AND academy_id = ?', [$cid, tenant()])->fetchColumn() ? $cid : '';
    }
    if ($isAthlete && array_key_exists('belt', $b)) {
        $out['belt'] = in_array($b['belt'], BELTS, true) ? $b['belt'] : 'Putih';
    }
    foreach (['height' => [50, 250], 'weight' => [10, 250]] as $k => [$min, $max]) {
        if (array_key_exists($k, $b)) {
            $v = trim((string)$b[$k]);
            $out[$k] = ($v !== '' && is_numeric($v) && $v >= $min && $v <= $max) ? (string)(0 + $v) : '';
        }
    }
    return $out;
}

function action_save_profile(): void
{
    $me = require_login();
    $b = body();
    $fields = validate_profile_fields($b, $me['role'] === 'Atlet');

    $newPass = (string)($b['newPassword'] ?? '');
    $newEmail = strtolower(trim((string)($b['email'] ?? $me['email'])));
    $sensitive = $newPass !== '' || $newEmail !== strtolower($me['email']);
    if ($sensitive && !password_verify((string)($b['currentPassword'] ?? ''), $me['password_hash'])) {
        fail('Password saat ini salah.', 403);
    }
    if ($newPass !== '') {
        if (strlen($newPass) < 6) {
            fail('Password baru minimal 6 karakter.', 422);
        }
        $fields['password'] = $newPass;
    }
    $renaming = $newEmail !== strtolower($me['email']);
    if ($renaming && !filter_var($newEmail, FILTER_VALIDATE_EMAIL)) {
        fail('Format email tidak valid.', 422);
    }
    if ($renaming && user_find($newEmail)) {
        fail('Email sudah dipakai akun lain.', 409);
    }
    user_update($me['email'], $fields);

    if ($renaming) {
        user_rename_email($me['email'], $newEmail);
        $_SESSION['email'] = $newEmail;
    }
    $fresh = user_find($_SESSION['email']);
    ok(session_payload($fresh) + ['message' => 'Profil berhasil diperbarui.']);
}

function action_save_member(): void
{
    $me = require_role('Admin');
    $b = body();
    $u = is_array($b['user'] ?? null) ? $b['user'] : fail('Data member tidak valid.', 422);
    $original = strtolower(trim((string)($b['originalEmail'] ?? '')));
    $role = in_array($u['role'] ?? '', ROLES, true) ? $u['role'] : 'Atlet';
    $fields = validate_profile_fields($u, $role === 'Atlet');
    $fields['role'] = $role;
    $fields['status'] = in_array($u['status'] ?? '', ['Aktif', 'Pending', 'Tidak Aktif'], true) ? $u['status'] : 'Aktif';

    if ($original === '') {
        $email = strtolower(trim((string)($u['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            fail('Format email tidak valid.', 422);
        }
        if (user_find($email)) {
            fail('Email sudah terdaftar.', 409);
        }
        $pass = (string)($b['password'] ?? '');
        if (strlen($pass) < 6) {
            fail('Password minimal 6 karakter.', 422);
        }
        user_insert(['email' => $email] + $fields + ['belt' => $role === 'Atlet' ? 'Putih' : '-'], $pass);
    } else {
        $existing = user_in_tenant($original) ?? fail('Member tidak ditemukan.', 404);
        if (strtolower($existing['email']) === strtolower($me['email']) && $fields['role'] !== 'Admin') {
            fail('Anda tidak dapat mengubah peran akun Anda sendiri.', 422);
        }
        user_update($existing['email'], $fields);
    }
    ok(['changes' => ['users' => users_all()], 'message' => 'Data member tersimpan.']);
}

function action_delete_user(): void
{
    $me = require_role('Admin');
    $email = strtolower(trim((string)(body()['email'] ?? '')));
    if ($email === strtolower($me['email'])) {
        fail('Anda tidak dapat menghapus akun sendiri.', 422);
    }
    $user = user_in_tenant($email) ?? fail('Akun tidak ditemukan.', 404);
    user_delete($user['email']);
    $map = new stdClass();
    foreach (q('SELECT * FROM coach_athletes WHERE academy_id = ?', [tenant()])->fetchAll() as $r) {
        $map->{$r['coach_email']}[] = $r['athlete_email'];
    }
    ok(['changes' => ['users' => users_all(), 'coach_athletes' => $map], 'message' => 'Akun berhasil dihapus.']);
}

/* ============================================================= upload */

function action_upload_proof(): void
{
    $me = require_academy_user();
    $cfg = app_config();
    $file = $_FILES['file'] ?? null;
    if (!$file || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        fail('File bukti pembayaran tidak terkirim.', 422);
    }
    if ($file['size'] > $cfg['upload_max_size']) {
        fail('Ukuran file maksimal ' . round($cfg['upload_max_size'] / 1048576, 1) . ' MB.', 413);
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'][$mime] ?? null;
    if ($ext === null) {
        fail('Format file harus JPG, PNG, WEBP, atau PDF.', 415);
    }
    $dir = $cfg['upload_dir'];
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    $name = 'proof-' . substr(sha1(lower($me['email'])), 0, 10) . '-' . bin2hex(random_bytes(8)) . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) {
        fail('Gagal menyimpan file.', 500);
    }
    ok(['path' => 'uploads/' . $name]);
}

function action_view_proof(): void
{
    $me = require_academy_user();
    $path = (string)($_GET['path'] ?? '');
    if (!preg_match('#^uploads/(proof-[a-f0-9]{10}-[a-f0-9]{16}\.(jpg|png|webp|pdf))$#', $path, $m)) {
        fail('File tidak valid.', 400);
    }
    $owner = q('SELECT member_email FROM fees WHERE proof = ? AND academy_id = ?', [$path, tenant()])->fetchColumn();
    $allowed = $owner !== false && can_view_member($me, (string)$owner);
    $full = app_config()['upload_dir'] . '/' . $m[1];
    if (!$allowed || !is_file($full)) {
        fail('File tidak ditemukan.', 404);
    }
    $types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'pdf' => 'application/pdf'];
    header_remove('Content-Type');
    header('Content-Type: ' . $types[$m[2]]);
    header('Content-Length: ' . filesize($full));
    header('Content-Disposition: inline; filename="' . $m[1] . '"');
    readfile($full);
    exit;
}

/* ============================================================ helpers */

function can_view_member(array $me, string $email): bool
{
    $scope = athlete_scope($me);
    return $scope === null || in_array(lower($email), $scope, true);
}

function require_login(): array
{
    $email = $_SESSION['email'] ?? null;
    $user = $email ? user_find($email) : null;
    if (!$user) {
        fail('Sesi berakhir. Silakan login kembali.', 401);
    }
    if ($user['status'] === 'Tidak Aktif') {
        $_SESSION = [];
        fail('Akun Anda dinonaktifkan. Hubungi Admin.', 403);
    }
    check_academy_active($user);
    tenant($user['academy_id']);
    return $user;
}

/** Pengguna yang terikat academy (bukan Super Admin). */
function require_academy_user(): array
{
    $me = require_login();
    if (is_super($me) || tenant() === '') {
        fail('Aksi ini hanya untuk pengguna academy.', 403);
    }
    return $me;
}

function require_role(string $role): array
{
    $me = require_login();
    if ($me['role'] !== $role) {
        fail('Akses ditolak.', 403);
    }
    return $me;
}

function clean_text($v, int $max): string
{
    $s = trim(preg_replace('/\s+/u', ' ', strip_tags((string)$v)));
    return mb_substr($s, 0, $max);
}

function mask_email(string $email): string
{
    [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');
    $keep = max(1, min(3, (int)floor(strlen($local) / 3)));
    return substr($local, 0, $keep) . str_repeat('*', max(3, strlen($local) - $keep)) . '@' . $domain;
}
