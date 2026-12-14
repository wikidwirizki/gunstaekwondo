<?php
declare(strict_types=1);

/**
 * Lapisan database: koneksi PDO, skema (tabel per jenis data), migrasi, seed,
 * dan pemetaan baris ⇄ JSON API.
 *
 * Setiap tabel data punya kolom `version`. Update wajib menyertakan versi yang
 * terakhir dilihat klien; bila baris sudah diubah orang lain, update ditolak (409)
 * sehingga dua admin yang mengedit bersamaan tidak saling menimpa.
 *
 * Multi-academy: setiap baris data dan akun (kecuali Super Admin) memiliki
 * `academy_id`. Fungsi entity_* dan paged() otomatis membatasi kueri ke academy
 * pengguna yang sedang login (tenant()); kueri manual wajib menyertakan
 * `academy_id = ?` sendiri.
 */

const SCHEMA_VERSION = 3;
const ACADEMY_STATUS = ['Aktif', 'Nonaktif'];

const SCHEDULE_TYPES     = ['Latihan Reguler', 'Latihan Gabungan', 'UKT', 'TC (Training Center)', 'Pertandingan'];
const SCHEDULE_STATUS    = ['Terjadwal', 'Selesai', 'Dibatalkan'];
const TOURNAMENT_STATUS  = ['Pendaftaran', 'Persiapan', 'Berlangsung', 'Selesai', 'Dibatalkan'];
const PARTICIPANT_STATUS = ['Terdaftar', 'Persiapan', 'Hadir', 'Menang', 'Kalah', 'Tidak Hadir'];
const ATTENDANCE_STATUS  = ['Hadir', 'Izin', 'Sakit', 'Alpa'];
const FEE_STATUS         = ['Belum Lunas', 'Menunggu Verifikasi', 'Lunas'];
const TX_TYPES           = ['Pemasukan', 'Pengeluaran'];
const TX_CATEGORIES      = ['Iuran Member', 'Pendaftaran Member', 'Kegiatan', 'Sponsor', 'Operasional Dojang',
                            'Perlengkapan Latihan', 'Turnamen', 'Transportasi', 'Lainnya'];
const PERIODS            = ['Semester 1', 'Semester 2', 'Triwulan 1', 'Triwulan 2', 'Triwulan 3', 'Triwulan 4'];
const ASPECTS            = ['technique' => 20, 'physical' => 20, 'tactical' => 15, 'discipline' => 15,
                            'attendance' => 10, 'mental' => 10, 'development' => 10];

/**
 * Spesifikasi entitas: nama JSON => [kolom, tipe, opsi].
 * Tipe: str (maks n), text, int, date, email, enum (daftar), nstr (string atau NULL).
 */
function entities(): array
{
    static $e = null;
    if ($e !== null) {
        return $e;
    }
    $aspects = [];
    foreach (array_keys(ASPECTS) as $a) {
        $aspects[$a] = [$a, 'int', ['min' => 0, 'max' => 100, 'default' => 0]];
    }
    $e = [
        'dojang' => ['table' => 'dojang', 'fields' => [
            'name'        => ['name', 'str', ['max' => 120, 'required' => true]],
            'region'      => ['region', 'str', ['max' => 120]],
            'description' => ['description', 'text', ['max' => 1000]],
        ]],
        'schedules' => ['table' => 'schedules', 'fields' => [
            'type'         => ['type', 'enum', ['list' => SCHEDULE_TYPES]],
            'date'         => ['date', 'date', ['required' => true]],
            'time'         => ['time', 'str', ['max' => 40, 'required' => true]],
            'coachEmail'   => ['coach_email', 'email', ['required' => true]],
            'className'    => ['class_name', 'str', ['max' => 80, 'default' => 'Semua Member']],
            'contingentId' => ['contingent_id', 'str', ['max' => 64]],
            'status'       => ['status', 'enum', ['list' => SCHEDULE_STATUS]],
        ]],
        'tournaments' => ['table' => 'tournaments', 'fields' => [
            'name'        => ['name', 'str', ['max' => 160, 'required' => true]],
            'date'        => ['date', 'date', ['required' => true]],
            'location'    => ['location', 'str', ['max' => 160]],
            'status'      => ['status', 'enum', ['list' => TOURNAMENT_STATUS]],
            'description' => ['description', 'text', ['max' => 1000]],
        ]],
        'participants' => ['table' => 'tournament_participants', 'fields' => [
            'tournamentId' => ['tournament_id', 'str', ['max' => 64, 'required' => true]],
            'email'        => ['athlete_email', 'email', ['required' => true]],
            'category'     => ['category', 'str', ['max' => 120, 'required' => true]],
            'status'       => ['status', 'enum', ['list' => PARTICIPANT_STATUS]],
        ]],
        'fees' => ['table' => 'fees', 'fields' => [
            'memberEmail'   => ['member_email', 'email', ['required' => true]],
            'period'        => ['period', 'str', ['max' => 60, 'required' => true]],
            'amount'        => ['amount', 'int', ['min' => 0, 'max' => 1000000000, 'required' => true]],
            'dueDate'       => ['due_date', 'date', []],
            'date'          => ['paid_date', 'date', []],
            'status'        => ['status', 'enum', ['list' => FEE_STATUS]],
            'paymentMethod' => ['payment_method', 'str', ['max' => 30]],
            'proof'         => ['proof', 'str', ['max' => 200]],
            'submittedAt'   => ['submitted_at', 'str', ['max' => 32]],
            'verifiedBy'    => ['verified_by', 'str', ['max' => 190]],
        ]],
        'transactions' => ['table' => 'transactions', 'fields' => [
            'date'        => ['date', 'date', ['required' => true]],
            'type'        => ['type', 'enum', ['list' => TX_TYPES]],
            'category'    => ['category', 'enum', ['list' => TX_CATEGORIES, 'default' => 'Lainnya']],
            'description' => ['description', 'str', ['max' => 255, 'required' => true]],
            'amount'      => ['amount', 'int', ['min' => 1, 'max' => 100000000000, 'required' => true]],
            'memberEmail' => ['member_email', 'str', ['max' => 190]],
            'feeId'       => ['fee_id', 'nstr', ['max' => 64]],
        ]],
        'attendance' => ['table' => 'attendance', 'fields' => [
            'scheduleId'   => ['schedule_id', 'str', ['max' => 64, 'required' => true]],
            'athleteEmail' => ['athlete_email', 'email', ['required' => true]],
            'date'         => ['date', 'date', ['required' => true]],
            'status'       => ['status', 'enum', ['list' => ATTENDANCE_STATUS]],
            'updatedBy'    => ['updated_by', 'str', ['max' => 190]],
        ]],
        'assessments' => ['table' => 'assessments', 'fields' => [
            'athleteEmail'   => ['athlete_email', 'email', ['required' => true]],
            'period'         => ['period', 'enum', ['list' => PERIODS]],
            'date'           => ['date', 'date', ['required' => true]],
        ] + $aspects + [
            'finalScore'     => ['final_score', 'int', ['min' => 0, 'max' => 100, 'default' => 0]],
            'notes'          => ['notes', 'text', ['max' => 3000, 'required' => true]],
            'recommendation' => ['recommendation', 'text', ['max' => 3000]],
            'coachName'      => ['coach_name', 'str', ['max' => 190]],
            'coachEmail'     => ['coach_email', 'str', ['max' => 190]],
        ]],
        'notes' => ['table' => 'athlete_notes', 'fields' => [
            'category'  => ['category', 'str', ['max' => 120]],
            'target'    => ['target', 'str', ['max' => 200]],
            'note'      => ['note', 'text', ['max' => 3000]],
            'by'        => ['updated_by', 'str', ['max' => 190]],
        ]],
    ];
    return $e;
}

/* ============================================================ connection */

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
        PDO::ATTR_STRINGIFY_FETCHES  => false,
    ]);
    if (is_sqlite()) {
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA synchronous = NORMAL');
        $pdo->exec('PRAGMA busy_timeout = 5000');
    }
    migrate($pdo);
    return $pdo;
}

/** Pesan yang bisa ditindaklanjuti untuk kesalahan koneksi database yang umum. */
function db_error_hint(string $msg): string
{
    $sqlite = str_starts_with(app_config()['db_dsn'], 'sqlite:');
    $checks = [
        'could not find driver' => $sqlite
            ? 'Ekstensi PHP "pdo_sqlite" belum aktif. Aktifkan di panel hosting, atau pakai MySQL lewat config.php.'
            : 'Ekstensi PHP "pdo_mysql" belum aktif. Aktifkan di panel hosting (Select PHP Version → Extensions).',
        'unable to open database' => 'File database tidak dapat dibuat. Pastikan folder data/ ada dan dapat ditulis oleh PHP (permission 755/775).',
        'readonly database' => 'Database hanya-baca. Pastikan folder data/ dan file data/app.sqlite dapat ditulis oleh PHP.',
        'Access denied' => 'Login MySQL ditolak. Periksa db_user dan db_pass di config.php.',
        'Unknown database' => 'Database MySQL tidak ditemukan. Periksa nama database (dbname) di db_dsn pada config.php.',
        'Connection refused' => 'Server MySQL tidak dapat dihubungi. Periksa host di db_dsn pada config.php.',
        'getaddrinfo' => 'Host MySQL tidak dikenal. Periksa host di db_dsn pada config.php.',
    ];
    foreach ($checks as $needle => $hint) {
        if (stripos($msg, $needle) !== false) {
            return $hint;
        }
    }
    return 'Terjadi kesalahan database. Periksa pengaturan database di config.php dan error log hosting.';
}

function is_sqlite(?PDO $pdo = null): bool
{
    static $driver = null;
    if ($pdo) {
        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    }
    if ($driver === null) {
        $driver = str_starts_with(app_config()['db_dsn'], 'sqlite:') ? 'sqlite' : 'mysql';
    }
    return $driver === 'sqlite';
}

/** Jalankan fungsi di dalam transaksi database. */
function tx(callable $fn)
{
    $pdo = db();
    if ($pdo->inTransaction()) {
        return $fn();
    }
    $pdo->beginTransaction();
    try {
        $result = $fn();
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function q(string $sql, array $params = []): PDOStatement
{
    $stmt = db()->prepare($sql);
    $stmt->execute(array_values($params));
    return $stmt;
}

function now(): string
{
    return gmdate('c');
}

function new_id(string $prefix = ''): string
{
    return $prefix . bin2hex(random_bytes(8));
}

/* =============================================================== schema */

/**
 * Definisi tabel: kolom => tipe SQL, plus index. Ditulis agar jalan di SQLite & MySQL.
 */
function schema(): array
{
    $id = 'VARCHAR(64) NOT NULL PRIMARY KEY';
    $email = 'VARCHAR(190) NOT NULL';
    $common = ['version' => 'INTEGER NOT NULL', 'updated_at' => 'VARCHAR(32) NOT NULL'];
    $acad = ['academy_id' => "VARCHAR(64) NOT NULL DEFAULT ''"];
    $tables = [
        'meta' => ['cols' => ['name' => 'VARCHAR(64) NOT NULL PRIMARY KEY', 'value' => 'VARCHAR(255) NOT NULL']],
        'academies' => ['cols' => ['id' => $id, 'name' => 'VARCHAR(160) NOT NULL', 'slug' => 'VARCHAR(80) NOT NULL',
            'city' => 'VARCHAR(120) NOT NULL', 'phone' => 'VARCHAR(40) NOT NULL', 'logo' => 'VARCHAR(200) NOT NULL',
            'status' => 'VARCHAR(20) NOT NULL', 'created_at' => 'VARCHAR(32) NOT NULL'] + $common,
            'unique' => [['slug']]],
        'users' => ['cols' => [
            'email' => 'VARCHAR(190) NOT NULL PRIMARY KEY', 'password_hash' => 'VARCHAR(255) NOT NULL',
            'name' => 'VARCHAR(190) NOT NULL', 'role' => 'VARCHAR(20) NOT NULL', 'phone' => 'VARCHAR(40) NOT NULL',
            'belt' => 'VARCHAR(40) NOT NULL', 'contingent_id' => 'VARCHAR(64) NOT NULL', 'status' => 'VARCHAR(20) NOT NULL',
            'height' => 'VARCHAR(10) NOT NULL', 'weight' => 'VARCHAR(10) NOT NULL',
            'created_at' => 'VARCHAR(32) NOT NULL', 'updated_at' => 'VARCHAR(32) NOT NULL',
        ] + $acad, 'index' => ['role' => ['role'], 'acad' => ['academy_id', 'role']]],
        'login_attempts' => ['cols' => [
            'id' => 'VARCHAR(64) NOT NULL PRIMARY KEY', 'attempts' => 'INTEGER NOT NULL', 'locked_til' => 'INTEGER NOT NULL',
        ]],
        'dojang' => ['cols' => ['id' => $id, 'name' => 'VARCHAR(120) NOT NULL', 'region' => 'VARCHAR(120) NOT NULL',
            'description' => 'TEXT NOT NULL'] + $common],
        'schedules' => ['cols' => ['id' => $id, 'type' => 'VARCHAR(40) NOT NULL', 'date' => 'VARCHAR(10) NOT NULL',
            'time' => 'VARCHAR(40) NOT NULL', 'coach_email' => $email, 'class_name' => 'VARCHAR(80) NOT NULL',
            'contingent_id' => 'VARCHAR(64) NOT NULL', 'status' => 'VARCHAR(20) NOT NULL'] + $common,
            'index' => ['date' => ['date'], 'coach' => ['coach_email', 'date']]],
        'tournaments' => ['cols' => ['id' => $id, 'name' => 'VARCHAR(160) NOT NULL', 'date' => 'VARCHAR(10) NOT NULL',
            'location' => 'VARCHAR(160) NOT NULL', 'status' => 'VARCHAR(20) NOT NULL', 'description' => 'TEXT NOT NULL'] + $common,
            'index' => ['date' => ['date']]],
        'tournament_participants' => ['cols' => ['id' => $id, 'tournament_id' => 'VARCHAR(64) NOT NULL', 'athlete_email' => $email,
            'category' => 'VARCHAR(120) NOT NULL', 'status' => 'VARCHAR(20) NOT NULL'] + $common,
            'unique' => [['tournament_id', 'athlete_email']], 'index' => ['athlete' => ['athlete_email']]],
        'coach_athletes' => ['cols' => ['coach_email' => $email, 'athlete_email' => $email],
            'pk' => ['coach_email', 'athlete_email'], 'index' => ['athlete' => ['athlete_email']]],
        'fees' => ['cols' => ['id' => $id, 'member_email' => $email, 'period' => 'VARCHAR(60) NOT NULL', 'amount' => 'BIGINT NOT NULL',
            'due_date' => 'VARCHAR(10) NOT NULL', 'paid_date' => 'VARCHAR(10) NOT NULL', 'status' => 'VARCHAR(30) NOT NULL',
            'payment_method' => 'VARCHAR(30) NOT NULL', 'proof' => 'VARCHAR(200) NOT NULL', 'submitted_at' => 'VARCHAR(32) NOT NULL',
            'verified_by' => 'VARCHAR(190) NOT NULL'] + $common,
            'index' => ['member' => ['member_email', 'status'], 'status' => ['status', 'due_date']]],
        'transactions' => ['cols' => ['id' => $id, 'date' => 'VARCHAR(10) NOT NULL', 'type' => 'VARCHAR(20) NOT NULL',
            'category' => 'VARCHAR(40) NOT NULL', 'description' => 'VARCHAR(255) NOT NULL', 'amount' => 'BIGINT NOT NULL',
            'member_email' => 'VARCHAR(190) NOT NULL', 'fee_id' => 'VARCHAR(64) NULL'] + $common,
            'unique' => [['fee_id']], 'index' => ['date' => ['date'], 'type' => ['type', 'date']]],
        'attendance' => ['cols' => ['id' => $id, 'schedule_id' => 'VARCHAR(64) NOT NULL', 'athlete_email' => $email,
            'date' => 'VARCHAR(10) NOT NULL', 'status' => 'VARCHAR(10) NOT NULL', 'updated_by' => 'VARCHAR(190) NOT NULL'] + $common,
            'unique' => [['schedule_id', 'date', 'athlete_email']], 'index' => ['athlete' => ['athlete_email', 'date']]],
        'assessments' => ['cols' => ['id' => $id, 'athlete_email' => $email, 'period' => 'VARCHAR(20) NOT NULL',
            'date' => 'VARCHAR(10) NOT NULL']
            + array_fill_keys(array_keys(ASPECTS), 'INTEGER NOT NULL')
            + ['final_score' => 'INTEGER NOT NULL', 'notes' => 'TEXT NOT NULL', 'recommendation' => 'TEXT NOT NULL',
               'coach_name' => 'VARCHAR(190) NOT NULL', 'coach_email' => 'VARCHAR(190) NOT NULL'] + $common,
            'index' => ['athlete' => ['athlete_email', 'date']]],
        'athlete_notes' => ['cols' => ['id' => 'VARCHAR(190) NOT NULL PRIMARY KEY', 'category' => 'VARCHAR(120) NOT NULL',
            'target' => 'VARCHAR(200) NOT NULL', 'note' => 'TEXT NOT NULL', 'updated_by' => 'VARCHAR(190) NOT NULL'] + $common],
    ];
    // Semua tabel data milik satu academy.
    foreach (TENANT_TABLES as $t) {
        $tables[$t]['cols'] += $acad;
        $tables[$t]['index']['acad'] = $t === 'schedules' || $t === 'transactions' ? ['academy_id', 'date'] : ['academy_id'];
    }
    return $tables;
}

/** Tabel data yang dibatasi per academy (users diatur terpisah). */
const TENANT_TABLES = ['dojang', 'schedules', 'tournaments', 'tournament_participants', 'coach_athletes',
                       'fees', 'transactions', 'attendance', 'assessments', 'athlete_notes'];

function table_exists(PDO $pdo, string $name): bool
{
    return (bool)(is_sqlite()
        ? $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=" . $pdo->quote($name))->fetchColumn()
        : $pdo->query('SHOW TABLES LIKE ' . $pdo->quote($name))->fetchColumn());
}

/** Tambahkan kolom & index baru ke tabel lama (upgrade skema). */
function add_missing_columns(PDO $pdo, string $name, array $t, bool $mysql): void
{
    $have = $mysql
        ? array_column($pdo->query("SHOW COLUMNS FROM $name")->fetchAll(), 'Field')
        : array_column($pdo->query("PRAGMA table_info($name)")->fetchAll(), 'name');
    foreach ($t['cols'] as $col => $type) {
        if (in_array($col, $have, true) || str_contains($type, 'PRIMARY KEY')) {
            continue;
        }
        $default = stripos($type, 'DEFAULT') !== false ? '' : (preg_match('/INT/i', $type) ? ' DEFAULT 0' : (preg_match('/CHAR/i', $type) ? " DEFAULT ''" : ''));
        $pdo->exec("ALTER TABLE $name ADD COLUMN $col $type$default");
    }
    foreach ($t['index'] ?? [] as $idx => $icols) {
        if ($mysql) {
            if (!$pdo->query("SHOW INDEX FROM $name WHERE Key_name = " . $pdo->quote("ix_{$name}_$idx"))->fetch()) {
                $pdo->exec("ALTER TABLE $name ADD KEY ix_{$name}_$idx (" . implode(', ', $icols) . ')');
            }
        } else {
            $pdo->exec("CREATE INDEX IF NOT EXISTS ix_{$name}_$idx ON $name (" . implode(', ', $icols) . ')');
        }
    }
}

/**
 * Upgrade dari versi tanpa multi-academy: buat academy pertama dan pindahkan
 * semua akun (kecuali Super Admin) serta datanya ke academy tersebut.
 */
function assign_legacy_academy(PDO $pdo): void
{
    $orphans = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE academy_id = '' AND role <> 'Super Admin'")->fetchColumn();
    if (!$orphans) {
        return;
    }
    $cfg = app_config();
    $id = $pdo->query('SELECT id FROM academies ORDER BY created_at LIMIT 1')->fetchColumn();
    if (!$id) {
        $id = 'academy-' . bin2hex(random_bytes(6));
        $pdo->prepare('INSERT INTO academies (id,name,slug,city,phone,logo,status,created_at,version,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?)')
            ->execute([$id, $cfg['legacy_academy_name'], $cfg['legacy_academy_slug'], '', '', $cfg['legacy_academy_logo'], 'Aktif', now(), now()]);
    }
    $pdo->prepare("UPDATE users SET academy_id = ? WHERE academy_id = '' AND role <> 'Super Admin'")->execute([$id]);
    foreach (TENANT_TABLES as $t) {
        $pdo->prepare("UPDATE $t SET academy_id = ? WHERE academy_id = ''")->execute([$id]);
    }
}

function migrate(PDO $pdo): void
{
    is_sqlite($pdo);
    $mysql = !is_sqlite();
    $tables = schema();

    $hasMeta = (bool)($mysql
        ? $pdo->query("SHOW TABLES LIKE 'meta'")->fetchColumn()
        : $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'")->fetchColumn());
    if ($hasMeta) {
        $v = $pdo->query("SELECT value FROM meta WHERE name = 'schema_version'")->fetchColumn();
        if ((int)$v >= SCHEMA_VERSION) {
            return;
        }
    }

    foreach ($tables as $name => $t) {
        if (table_exists($pdo, $name)) {
            add_missing_columns($pdo, $name, $t, $mysql);
            continue;
        }
        $cols = [];
        foreach ($t['cols'] as $col => $type) {
            $cols[] = "$col $type";
        }
        if (!empty($t['pk'])) {
            $cols[] = 'PRIMARY KEY (' . implode(', ', $t['pk']) . ')';
        }
        foreach ($t['unique'] ?? [] as $i => $u) {
            $cols[] = "CONSTRAINT uq_{$name}_$i UNIQUE (" . implode(', ', $u) . ')';
        }
        if ($mysql) {
            foreach ($t['index'] ?? [] as $idx => $icols) {
                $cols[] = "KEY ix_{$name}_$idx (" . implode(', ', $icols) . ')';
            }
        }
        $sql = "CREATE TABLE IF NOT EXISTS $name (\n  " . implode(",\n  ", $cols) . "\n)";
        if ($mysql) {
            $sql .= ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
        }
        $pdo->exec($sql);
        if (!$mysql) {
            foreach ($t['index'] ?? [] as $idx => $icols) {
                $pdo->exec("CREATE INDEX IF NOT EXISTS ix_{$name}_$idx ON $name (" . implode(', ', $icols) . ')');
            }
        }
    }

    // Data versi 1 (dokumen JSON) dipindahkan ke tabel.
    import_legacy_collections($pdo, $mysql);
    // Data dari sebelum multi-academy menjadi milik academy pertama.
    assign_legacy_academy($pdo);

    $pdo->prepare('DELETE FROM meta WHERE name = ?')->execute(['schema_version']);
    $pdo->prepare('INSERT INTO meta (name, value) VALUES (?, ?)')->execute(['schema_version', (string)SCHEMA_VERSION]);
}

/**
 * Pindahkan data dari versi pertama (tabel `collections` berisi JSON) ke tabel baru.
 * Tabel lama dibiarkan sebagai cadangan dengan nama collections_v1.
 */
function import_legacy_collections(PDO $pdo, bool $mysql): void
{
    $exists = $mysql
        ? $pdo->query("SHOW TABLES LIKE 'collections'")->fetchColumn()
        : $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='collections'")->fetchColumn();
    if (!$exists) {
        return;
    }
    $data = [];
    foreach ($pdo->query('SELECT name, data FROM collections')->fetchAll() as $r) {
        $data[$r['name']] = json_decode((string)$r['data'], true) ?: [];
    }
    $now = now();
    $ins = function (string $table, array $row) use ($pdo, $now) {
        $row += ['version' => 1, 'updated_at' => $now];
        $cols = array_keys($row);
        $sql = "INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')';
        try {
            $pdo->prepare($sql)->execute(array_values($row));
        } catch (PDOException $e) {
            error_log('[gt] migrasi dilewati untuk ' . $table . ': ' . $e->getMessage());
        }
    };
    $s = fn($v, $max = 255) => mb_substr(trim((string)($v ?? '')), 0, $max);
    $l = fn($v) => strtolower(trim((string)($v ?? '')));
    $d = fn($v) => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$v) ? (string)$v : '';

    foreach ($data['dojang'] ?? [] as $x) {
        $ins('dojang', ['id' => $s($x['id'] ?? new_id(), 64), 'name' => $s($x['name'] ?? '-', 120), 'region' => $s($x['region'] ?? '', 120), 'description' => $s($x['description'] ?? '', 1000)]);
    }
    foreach ($data['schedules'] ?? [] as $x) {
        $ins('schedules', ['id' => $s($x['id'] ?? new_id(), 64), 'type' => $s($x['type'] ?? 'Latihan Reguler', 40), 'date' => $d($x['date'] ?? ''),
            'time' => $s($x['time'] ?? '', 40), 'coach_email' => $l($x['coachEmail'] ?? ''), 'class_name' => $s($x['className'] ?? 'Semua Member', 80),
            'contingent_id' => $s($x['contingentId'] ?? '', 64), 'status' => $s($x['status'] ?? 'Terjadwal', 20)]);
    }
    foreach ($data['tournaments'] ?? [] as $x) {
        $tid = $s($x['id'] ?? new_id(), 64);
        $ins('tournaments', ['id' => $tid, 'name' => $s($x['name'] ?? '-', 160), 'date' => $d($x['date'] ?? ''), 'location' => $s($x['location'] ?? '', 160),
            'status' => $s($x['status'] ?? 'Pendaftaran', 20), 'description' => $s($x['description'] ?? '', 1000)]);
        foreach ($x['participants'] ?? [] as $p) {
            $ins('tournament_participants', ['id' => new_id(), 'tournament_id' => $tid, 'athlete_email' => $l($p['email'] ?? ''),
                'category' => $s($p['category'] ?? '', 120), 'status' => $s($p['status'] ?? 'Terdaftar', 20)]);
        }
    }
    foreach ($data['coach_athletes'] ?? [] as $coach => $list) {
        foreach ((array)$list as $a) {
            try {
                $pdo->prepare('INSERT INTO coach_athletes (coach_email, athlete_email) VALUES (?, ?)')->execute([$l($coach), $l($a)]);
            } catch (PDOException) { /* duplikat */ }
        }
    }
    foreach ($data['fees'] ?? [] as $x) {
        $ins('fees', ['id' => $s($x['id'] ?? new_id(), 64), 'member_email' => $l($x['memberEmail'] ?? ''), 'period' => $s($x['period'] ?? '', 60),
            'amount' => (int)($x['amount'] ?? 0), 'due_date' => $d($x['dueDate'] ?? ''), 'paid_date' => $d($x['date'] ?? ''),
            'status' => $s($x['status'] ?? 'Belum Lunas', 30), 'payment_method' => $s($x['paymentMethod'] ?? '', 30), 'proof' => $s($x['proof'] ?? '', 200),
            'submitted_at' => $s($x['submittedAt'] ?? '', 32), 'verified_by' => $s($x['verifiedBy'] ?? '', 190)]);
    }
    foreach ($data['transactions'] ?? [] as $x) {
        $ins('transactions', ['id' => $s($x['id'] ?? new_id(), 64), 'date' => $d($x['date'] ?? ''), 'type' => $s($x['type'] ?? 'Pemasukan', 20),
            'category' => $s($x['category'] ?? 'Lainnya', 40), 'description' => $s($x['description'] ?? '', 255), 'amount' => (int)($x['amount'] ?? 0),
            'member_email' => $l($x['memberEmail'] ?? ''), 'fee_id' => !empty($x['feeId']) ? $s($x['feeId'], 64) : null]);
    }
    foreach ($data['attendance'] ?? [] as $x) {
        $ins('attendance', ['id' => $s($x['id'] ?? new_id(), 64), 'schedule_id' => $s($x['scheduleId'] ?? '', 64), 'athlete_email' => $l($x['athleteEmail'] ?? ''),
            'date' => $d($x['date'] ?? ''), 'status' => $s($x['status'] ?? 'Hadir', 10), 'updated_by' => $s($x['by'] ?? '', 190)]);
    }
    foreach ($data['assessments'] ?? [] as $x) {
        $row = ['id' => $s($x['id'] ?? new_id(), 64), 'athlete_email' => $l($x['athleteEmail'] ?? ''), 'period' => $s($x['period'] ?? 'Semester 1', 20), 'date' => $d($x['date'] ?? '')];
        foreach (array_keys(ASPECTS) as $a) {
            $row[$a] = (int)($x[$a] ?? 0);
        }
        $row += ['final_score' => (int)($x['finalScore'] ?? 0), 'notes' => $s($x['notes'] ?? '', 3000), 'recommendation' => $s($x['recommendation'] ?? '', 3000),
            'coach_name' => $s($x['coachName'] ?? '', 190), 'coach_email' => $l($x['coachEmail'] ?? '')];
        $ins('assessments', $row);
    }
    foreach ($data['athlete_notes'] ?? [] as $email => $n) {
        $ins('athlete_notes', ['id' => $l($email), 'category' => $s($n['category'] ?? '', 120), 'target' => $s($n['target'] ?? '', 200),
            'note' => $s($n['note'] ?? '', 3000), 'updated_by' => $s($n['by'] ?? '', 190)]);
    }
    $pdo->exec($mysql ? 'RENAME TABLE collections TO collections_v1' : 'ALTER TABLE collections RENAME TO collections_v1');
}

/* ========================================================= entity mapper */

/** Baris database → objek JSON (camelCase) untuk klien. */
function row_out(string $entity, array $row): array
{
    $out = ['id' => (string)$row['id']];
    foreach (entities()[$entity]['fields'] as $key => [$col, $type]) {
        $v = $row[$col] ?? null;
        $out[$key] = $type === 'int' ? (int)$v : ($v === null ? ($type === 'nstr' ? null : '') : (string)$v);
    }
    $out['version'] = (int)($row['version'] ?? 1);
    return $out;
}

function rows_out(string $entity, array $rows): array
{
    return array_map(fn($r) => row_out($entity, $r), $rows);
}

/**
 * Validasi input klien → kolom database.
 * $partial: hanya kolom yang dikirim yang diproses (untuk update).
 */
function fields_in(string $entity, array $in, bool $partial = false): array
{
    $cols = [];
    foreach (entities()[$entity]['fields'] as $key => [$col, $type, $opt]) {
        if (!array_key_exists($key, $in)) {
            if ($partial) {
                continue;
            }
            if (!empty($opt['required'])) {
                fail("Kolom $key wajib diisi.", 422);
            }
            $cols[$col] = match ($type) {
                'int' => (int)($opt['default'] ?? 0),
                'enum' => $opt['default'] ?? $opt['list'][0],
                'nstr' => null,
                default => (string)($opt['default'] ?? ''),
            };
            continue;
        }
        $v = $in[$key];
        if ($v !== null && !is_scalar($v)) {
            fail("Format $key tidak valid.", 422);
        }
        $s = trim((string)($v ?? ''));
        switch ($type) {
            case 'int':
                if ($s === '' || !is_numeric($s)) {
                    if (!empty($opt['required'])) {
                        fail("$key harus berupa angka.", 422);
                    }
                    $s = (string)($opt['default'] ?? 0);
                }
                $n = (int)round((float)$s);
                if (isset($opt['min']) && $n < $opt['min'] || isset($opt['max']) && $n > $opt['max']) {
                    fail("Nilai $key di luar batas.", 422);
                }
                $cols[$col] = $n;
                break;
            case 'date':
                if ($s !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) {
                    fail("Format tanggal $key tidak valid.", 422);
                }
                if ($s === '' && !empty($opt['required'])) {
                    fail("Tanggal $key wajib diisi.", 422);
                }
                $cols[$col] = $s;
                break;
            case 'email':
                $s = strtolower($s);
                if (!filter_var($s, FILTER_VALIDATE_EMAIL)) {
                    fail("Email pada $key tidak valid.", 422);
                }
                $cols[$col] = $s;
                break;
            case 'enum':
                if ($s === '' && isset($opt['default'])) {
                    $s = $opt['default'];
                }
                if (!in_array($s, $opt['list'], true)) {
                    fail("Nilai $key tidak valid.", 422);
                }
                $cols[$col] = $s;
                break;
            case 'nstr':
                $cols[$col] = $s === '' ? null : mb_substr($s, 0, $opt['max'] ?? 255);
                break;
            default:
                $s = $type === 'text' ? trim(strip_tags((string)$v)) : trim(preg_replace('/\s+/u', ' ', strip_tags($s)));
                if ($s === '' && !empty($opt['required'])) {
                    fail("Kolom $key wajib diisi.", 422);
                }
                $cols[$col] = mb_substr($s, 0, $opt['max'] ?? 255);
        }
    }
    return $cols;
}

/**
 * Academy pengguna yang sedang login. Semua entity_* dan paged() dibatasi ke sini.
 * String kosong = belum ada academy (Super Admin / belum login): tidak ada data yang cocok.
 */
function tenant(?string $set = null): string
{
    static $id = '';
    if ($set !== null) {
        $id = $set;
    }
    return $id;
}

/** Academy wajib ada untuk aksi yang menulis data. */
function require_tenant(): string
{
    $t = tenant();
    if ($t === '') {
        fail('Aksi ini hanya untuk pengguna academy.', 403);
    }
    return $t;
}

function entity_find(string $entity, string $id): ?array
{
    $t = entities()[$entity]['table'];
    $row = q("SELECT * FROM $t WHERE id = ? AND academy_id = ?", [$id, tenant()])->fetch();
    return $row ?: null;
}

function entity_insert(string $entity, array $cols, ?string $id = null): array
{
    $t = entities()[$entity]['table'];
    $cols = ['id' => $id ?? new_id()] + $cols + ['academy_id' => require_tenant(), 'version' => 1, 'updated_at' => now()];
    $names = array_keys($cols);
    q("INSERT INTO $t (" . implode(',', $names) . ') VALUES (' . implode(',', array_fill(0, count($names), '?')) . ')', $cols);
    return entity_find($entity, $cols['id']);
}

/**
 * Update dengan pengecekan versi. $version null = tanpa pengecekan (aksi sistem).
 */
function entity_update(string $entity, string $id, array $cols, ?int $version): array
{
    $t = entities()[$entity]['table'];
    $sets = [];
    foreach (array_keys($cols) as $c) {
        $sets[] = "$c = ?";
    }
    $sets[] = 'version = version + 1';
    $sets[] = 'updated_at = ?';
    $params = array_values($cols);
    $params[] = now();
    $params[] = $id;
    $params[] = require_tenant();
    $sql = "UPDATE $t SET " . implode(', ', $sets) . ' WHERE id = ? AND academy_id = ?';
    if ($version !== null) {
        $sql .= ' AND version = ?';
        $params[] = $version;
    }
    $n = q($sql, $params)->rowCount();
    $row = entity_find($entity, $id);
    if (!$row) {
        fail('Data tidak ditemukan. Mungkin sudah dihapus.', 404);
    }
    if ($n === 0 && $version !== null && (int)$row['version'] !== $version) {
        conflict();
    }
    return $row;
}

function entity_delete(string $entity, string $id, ?int $version = null): void
{
    $t = entities()[$entity]['table'];
    $params = [$id, require_tenant()];
    $sql = "DELETE FROM $t WHERE id = ? AND academy_id = ?";
    if ($version !== null) {
        $sql .= ' AND version = ?';
        $params[] = $version;
    }
    if (q($sql, $params)->rowCount() === 0) {
        if (entity_find($entity, $id)) {
            conflict();
        }
    }
}

function conflict(): never
{
    fail('Data ini baru saja diubah oleh pengguna lain. Halaman dimuat ulang, silakan ulangi perubahan Anda.', 409);
}

/** Kueri berhalaman: mengembalikan items, total, page, pages. */
function paged(string $entity, string $where, array $params, string $order, int $page, int $per = 25): array
{
    $t = entities()[$entity]['table'];
    $where = "academy_id = ? AND ($where)";
    array_unshift($params, tenant());
    $total = (int)q("SELECT COUNT(*) FROM $t WHERE $where", $params)->fetchColumn();
    $pages = max(1, (int)ceil($total / $per));
    $page = max(1, min($page, $pages));
    $offset = ($page - 1) * $per;
    $rows = q("SELECT * FROM $t WHERE $where ORDER BY $order LIMIT $per OFFSET $offset", $params)->fetchAll();
    return ['items' => rows_out($entity, $rows), 'total' => $total, 'page' => $page, 'pages' => $pages, 'perPage' => $per];
}

/** Bantu membuat "IN (?, ?, ...)" yang aman untuk daftar kosong. */
function in_list(array $values): array
{
    if (!$values) {
        return ['(NULL)', []];
    }
    return ['(' . implode(',', array_fill(0, count($values), '?')) . ')', array_values($values)];
}

/* ================================================================ users */

function user_row_to_public(array $r): array
{
    return [
        'email' => $r['email'], 'name' => $r['name'], 'role' => $r['role'], 'phone' => $r['phone'],
        'belt' => $r['belt'], 'contingentId' => $r['contingent_id'], 'status' => $r['status'],
        'height' => $r['height'], 'weight' => $r['weight'], 'createdAt' => $r['created_at'],
        'academyId' => $r['academy_id'],
    ];
}

/** Akun dengan email ini yang berada di academy yang sama dengan pengguna login. */
function user_in_tenant(string $email): ?array
{
    $u = user_find($email);
    return $u && tenant() !== '' && $u['academy_id'] === tenant() ? $u : null;
}

function user_find(string $email): ?array
{
    $row = q('SELECT * FROM users WHERE email = ?', [strtolower(trim($email))])->fetch();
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
    $rows = q('SELECT * FROM users WHERE SUBSTR(email, 1, ?) = ?', [strlen($prefix), $prefix])->fetchAll();
    return count($rows) === 1 ? $rows[0] : null;
}

/** Semua akun di academy pengguna login. */
function users_all(): array
{
    return array_map('user_row_to_public', q('SELECT * FROM users WHERE academy_id = ? ORDER BY role, name', [tenant()])->fetchAll());
}

function user_insert(array $u, string $password): void
{
    $now = now();
    $academy = array_key_exists('academyId', $u) ? (string)$u['academyId'] : require_tenant();
    q('INSERT INTO users (email,password_hash,name,role,phone,belt,contingent_id,status,height,weight,created_at,updated_at,academy_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', [
        strtolower($u['email']), password_hash($password, PASSWORD_DEFAULT), $u['name'], $u['role'],
        $u['phone'] ?? '', $u['belt'] ?? 'Putih', $u['contingentId'] ?? '', $u['status'] ?? 'Aktif',
        (string)($u['height'] ?? ''), (string)($u['weight'] ?? ''), $now, $now, $academy,
    ]);
}

function user_update(string $email, array $fields): void
{
    $map = ['name' => 'name', 'role' => 'role', 'phone' => 'phone', 'belt' => 'belt',
            'contingentId' => 'contingent_id', 'status' => 'status', 'height' => 'height', 'weight' => 'weight'];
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
    $vals[] = now();
    $vals[] = strtolower($email);
    q('UPDATE users SET ' . implode(', ', $sets) . ' WHERE email = ?', $vals);
}

/** Ganti email di tabel users dan semua tabel yang merujuknya. */
function user_rename_email(string $old, string $new): void
{
    $old = strtolower($old);
    $new = strtolower($new);
    tx(function () use ($old, $new) {
        q('UPDATE users SET email = ?, updated_at = ? WHERE email = ?', [$new, now(), $old]);
        foreach ([
            ['schedules', 'coach_email'], ['tournament_participants', 'athlete_email'], ['coach_athletes', 'coach_email'],
            ['coach_athletes', 'athlete_email'], ['fees', 'member_email'], ['transactions', 'member_email'],
            ['attendance', 'athlete_email'], ['assessments', 'athlete_email'], ['assessments', 'coach_email'], ['athlete_notes', 'id'],
        ] as [$table, $col]) {
            q("UPDATE $table SET $col = ? WHERE $col = ?", [$new, $old]);
        }
    });
}

function user_delete(string $email): void
{
    $email = strtolower($email);
    tx(function () use ($email) {
        q('DELETE FROM users WHERE email = ?', [$email]);
        q('DELETE FROM coach_athletes WHERE coach_email = ? OR athlete_email = ?', [$email, $email]);
    });
}

/* ============================================================ academies */

function academy_find(string $id): ?array
{
    if ($id === '') {
        return null;
    }
    $row = q('SELECT * FROM academies WHERE id = ?', [$id])->fetch();
    return $row ?: null;
}

function academy_by_slug(string $slug): ?array
{
    $row = q('SELECT * FROM academies WHERE slug = ?', [strtolower(trim($slug))])->fetch();
    return $row ?: null;
}

function academy_out(array $r): array
{
    return [
        'id' => $r['id'], 'name' => $r['name'], 'slug' => $r['slug'], 'city' => $r['city'], 'phone' => $r['phone'],
        'logo' => $r['logo'], 'status' => $r['status'], 'createdAt' => $r['created_at'], 'version' => (int)$r['version'],
    ];
}

/** Daftar academy beserta jumlah akun per peran (untuk Super Admin). */
function academies_with_stats(): array
{
    $counts = [];
    foreach (q("SELECT academy_id, role, COUNT(*) AS n FROM users WHERE academy_id <> '' GROUP BY academy_id, role")->fetchAll() as $r) {
        $counts[$r['academy_id']][$r['role']] = (int)$r['n'];
    }
    return array_map(function ($r) use ($counts) {
        $c = $counts[$r['id']] ?? [];
        return academy_out($r) + ['admins' => $c['Admin'] ?? 0, 'coaches' => $c['Pelatih'] ?? 0, 'athletes' => $c['Atlet'] ?? 0];
    }, q('SELECT * FROM academies ORDER BY name')->fetchAll());
}

/* ------------------------------------------------------- login throttle */

function throttle_check(string $key): void
{
    $row = q('SELECT locked_til FROM login_attempts WHERE id = ?', [sha1($key)])->fetch();
    if ($row && (int)$row['locked_til'] > time()) {
        $wait = (int)ceil(((int)$row['locked_til'] - time()) / 60);
        fail("Terlalu banyak percobaan. Coba lagi dalam $wait menit.", 429);
    }
}

function throttle_fail(string $key): void
{
    $id = sha1($key);
    $attempts = (int)(q('SELECT attempts FROM login_attempts WHERE id = ?', [$id])->fetchColumn() ?: 0) + 1;
    $locked = $attempts >= 5 ? time() + 5 * 60 : 0;
    q('DELETE FROM login_attempts WHERE id = ?', [$id]);
    q('INSERT INTO login_attempts (id, attempts, locked_til) VALUES (?,?,?)', [$id, $locked ? 0 : $attempts, $locked]);
}

function throttle_clear(string $key): void
{
    q('DELETE FROM login_attempts WHERE id = ?', [sha1($key)]);
}
