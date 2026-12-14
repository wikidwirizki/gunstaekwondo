<?php
declare(strict_types=1);

/**
 * Lapisan database: koneksi PDO, migrasi otomatis, dan akses koleksi.
 *
 * Akun pengguna disimpan di tabel `users` (password di-hash).
 * Data lain (dojang, jadwal, turnamen, iuran, ...) disimpan sebagai dokumen JSON
 * per koleksi di tabel `collections`. Ini mengikuti pola aplikasi asli yang
 * menyimpan seluruh larik per jenis data (save_schedules, save_fees, ...).
 */

const COLLECTIONS = [
    'dojang'         => 'array',
    'schedules'      => 'array',
    'tournaments'    => 'array',
    'coach_athletes' => 'object',
    'fees'           => 'array',
    'transactions'   => 'array',
    'attendance'     => 'array',
    'assessments'    => 'array',
    'athlete_notes'  => 'object',
];

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $cfg = app_config();
    $dsn = $cfg['db_dsn'];
    if (str_starts_with($dsn, 'sqlite:')) {
        $dir = dirname(substr($dsn, 7));
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
    }
    $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
    if (db_driver($pdo) === 'sqlite') {
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA foreign_keys = ON');
    }
    migrate($pdo);
    return $pdo;
}

function db_driver(PDO $pdo): string
{
    return (string)$pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
}

function migrate(PDO $pdo): void
{
    $mysql = db_driver($pdo) === 'mysql';
    $text  = $mysql ? 'LONGTEXT' : 'TEXT';
    $tail  = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';

    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        email         VARCHAR(190) NOT NULL PRIMARY KEY,
        password_hash VARCHAR(255) NOT NULL,
        name          VARCHAR(190) NOT NULL,
        role          VARCHAR(20)  NOT NULL,
        phone         VARCHAR(40)  NOT NULL DEFAULT '',
        belt          VARCHAR(40)  NOT NULL DEFAULT 'Putih',
        contingent_id VARCHAR(64)  NOT NULL DEFAULT '',
        status        VARCHAR(20)  NOT NULL DEFAULT 'Aktif',
        height        VARCHAR(10)  NOT NULL DEFAULT '',
        weight        VARCHAR(10)  NOT NULL DEFAULT '',
        created_at    VARCHAR(32)  NOT NULL DEFAULT '',
        updated_at    VARCHAR(32)  NOT NULL DEFAULT ''
    )$tail");

    $pdo->exec("CREATE TABLE IF NOT EXISTS collections (
        name       VARCHAR(64) NOT NULL PRIMARY KEY,
        data       $text       NOT NULL,
        updated_at VARCHAR(32) NOT NULL DEFAULT ''
    )$tail");

    $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (
        id         VARCHAR(190) NOT NULL PRIMARY KEY,
        attempts   INTEGER      NOT NULL DEFAULT 0,
        locked_til INTEGER      NOT NULL DEFAULT 0
    )$tail");

    seed($pdo);
}

function seed(PDO $pdo): void
{
    $count = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    if ($count > 0) {
        return;
    }
    $now = gmdate('c');
    $cfg = app_config();

    if (empty($cfg['seed_demo_accounts'])) {
        // Tetap butuh satu Admin agar sistem bisa dipakai.
        $users = [['admin@guns-taekwondo.com', 'admin123', 'Administrator', 'Admin', '-', '-', '']];
    } else {
        $users = [
            ['admin@guns-taekwondo.com', 'admin123', 'Administrator', 'Admin', '-', '-', ''],
            ['pelatih@guns-taekwondo.com', 'pelatih123', 'Coach Gun', 'Pelatih', '-', '-', 'contingent-1'],
            ['atlet@guns-taekwondo.com', 'atlet123', 'Andi Saputra', 'Atlet', '08xxxxxxxxxx', 'Merah', 'contingent-1'],
        ];
    }
    $stmt = $pdo->prepare('INSERT INTO users (email,password_hash,name,role,phone,belt,contingent_id,status,created_at,updated_at)
                           VALUES (?,?,?,?,?,?,?,?,?,?)');
    foreach ($users as [$email, $pass, $name, $role, $phone, $belt, $cid]) {
        $stmt->execute([$email, password_hash($pass, PASSWORD_DEFAULT), $name, $role, $phone, $belt, $cid, 'Aktif', $now, $now]);
    }

    if (collection_get('dojang') === []) {
        collection_put('dojang', [[
            'id' => 'contingent-1', 'name' => "Gun's Taekwondo",
            'region' => 'Tangerang Selatan', 'description' => 'Dojang utama',
        ]]);
    }
    if (!empty($cfg['seed_demo_accounts']) && collection_get('coach_athletes') === []) {
        collection_put('coach_athletes', ['pelatih@guns-taekwondo.com' => ['atlet@guns-taekwondo.com']]);
    }
}

/* ---------------------------------------------------------------- users */

function user_row_to_public(array $r): array
{
    return [
        'email'        => $r['email'],
        'name'         => $r['name'],
        'role'         => $r['role'],
        'phone'        => $r['phone'],
        'belt'         => $r['belt'],
        'contingentId' => $r['contingent_id'],
        'status'       => $r['status'],
        'height'       => $r['height'],
        'weight'       => $r['weight'],
        'createdAt'    => $r['created_at'],
    ];
}

function user_find(string $email): ?array
{
    $stmt = db()->prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)');
    $stmt->execute([trim($email)]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/** Login boleh dengan email lengkap atau "username" (bagian sebelum @). */
function user_find_login(string $login): ?array
{
    $login = strtolower(trim($login));
    if ($login === '') {
        return null;
    }
    if (str_contains($login, '@')) {
        return user_find($login);
    }
    $prefix = $login . '@';
    $stmt = db()->prepare('SELECT * FROM users WHERE LOWER(SUBSTR(email, 1, ?)) = ?');
    $stmt->execute([strlen($prefix), $prefix]);
    $rows = $stmt->fetchAll();
    return count($rows) === 1 ? $rows[0] : null;
}

function users_all(): array
{
    $rows = db()->query('SELECT * FROM users ORDER BY role, name')->fetchAll();
    return array_map('user_row_to_public', $rows);
}

function user_insert(array $u, string $password): void
{
    $now = gmdate('c');
    $stmt = db()->prepare('INSERT INTO users (email,password_hash,name,role,phone,belt,contingent_id,status,height,weight,created_at,updated_at)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    $stmt->execute([
        strtolower($u['email']), password_hash($password, PASSWORD_DEFAULT), $u['name'], $u['role'],
        $u['phone'] ?? '', $u['belt'] ?? 'Putih', $u['contingentId'] ?? '', $u['status'] ?? 'Aktif',
        (string)($u['height'] ?? ''), (string)($u['weight'] ?? ''), $now, $now,
    ]);
}

function user_update(string $email, array $fields): void
{
    $map = [
        'name' => 'name', 'role' => 'role', 'phone' => 'phone', 'belt' => 'belt',
        'contingentId' => 'contingent_id', 'status' => 'status', 'height' => 'height', 'weight' => 'weight',
    ];
    $sets = [];
    $vals = [];
    foreach ($map as $k => $col) {
        if (array_key_exists($k, $fields)) {
            $sets[] = "$col = ?";
            $vals[] = (string)$fields[$k];
        }
    }
    if (isset($fields['password'])) {
        $sets[] = 'password_hash = ?';
        $vals[] = password_hash((string)$fields['password'], PASSWORD_DEFAULT);
    }
    if (!$sets) {
        return;
    }
    $sets[] = 'updated_at = ?';
    $vals[] = gmdate('c');
    $vals[] = $email;
    $stmt = db()->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE LOWER(email) = LOWER(?)');
    $stmt->execute($vals);
}

function user_rename_email(string $old, string $new): void
{
    $stmt = db()->prepare('UPDATE users SET email = ?, updated_at = ? WHERE LOWER(email) = LOWER(?)');
    $stmt->execute([strtolower($new), gmdate('c'), $old]);
}

function user_delete(string $email): void
{
    $stmt = db()->prepare('DELETE FROM users WHERE LOWER(email) = LOWER(?)');
    $stmt->execute([$email]);
}

/* ---------------------------------------------------------- collections */

function collection_get(string $name): array
{
    $stmt = db()->prepare('SELECT data FROM collections WHERE name = ?');
    $stmt->execute([$name]);
    $raw = $stmt->fetchColumn();
    if ($raw === false) {
        return [];
    }
    $data = json_decode((string)$raw, true);
    return is_array($data) ? $data : [];
}

function collection_put(string $name, array $data): void
{
    if (COLLECTIONS[$name] === 'array') {
        $data = array_values($data);
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (COLLECTIONS[$name] === 'object' && $data === []) {
        $json = '{}';
    }
    $pdo = db();
    $now = gmdate('c');
    $upd = $pdo->prepare('UPDATE collections SET data = ?, updated_at = ? WHERE name = ?');
    $upd->execute([$json, $now, $name]);
    if ($upd->rowCount() === 0) {
        $exists = $pdo->prepare('SELECT 1 FROM collections WHERE name = ?');
        $exists->execute([$name]);
        if (!$exists->fetchColumn()) {
            $pdo->prepare('INSERT INTO collections (name, data, updated_at) VALUES (?,?,?)')->execute([$name, $json, $now]);
        }
    }
}

/* ------------------------------------------------------- login throttle */

function throttle_check(string $key): void
{
    $key = sha1($key);
    $stmt = db()->prepare('SELECT attempts, locked_til FROM login_attempts WHERE id = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    if ($row && (int)$row['locked_til'] > time()) {
        $wait = (int)ceil(((int)$row['locked_til'] - time()) / 60);
        fail("Terlalu banyak percobaan. Coba lagi dalam $wait menit.", 429);
    }
}

function throttle_fail(string $key): void
{
    $key = sha1($key);
    $pdo = db();
    $stmt = $pdo->prepare('SELECT attempts FROM login_attempts WHERE id = ?');
    $stmt->execute([$key]);
    $attempts = (int)($stmt->fetchColumn() ?: 0) + 1;
    $locked = $attempts >= 5 ? time() + 5 * 60 : 0;
    if ($locked) {
        $attempts = 0;
    }
    $pdo->prepare('DELETE FROM login_attempts WHERE id = ?')->execute([$key]);
    $pdo->prepare('INSERT INTO login_attempts (id, attempts, locked_til) VALUES (?,?,?)')->execute([$key, $attempts, $locked]);
}

function throttle_clear(string $key): void
{
    $key = sha1($key);
    db()->prepare('DELETE FROM login_attempts WHERE id = ?')->execute([$key]);
}
