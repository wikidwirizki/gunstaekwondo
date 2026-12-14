<?php
declare(strict_types=1);

/**
 * Aksi data per entitas.
 *
 * Setiap aksi mengubah satu (atau sedikit) baris lalu mengembalikan `changes`:
 *   { schedules: {upsert: [...], remove: [id]}, attendanceSummary: {email: {...}}, ... }
 * Klien cukup menerapkan perubahan itu ke datanya, tanpa memuat ulang semua data.
 *
 * Semua data dibatasi ke academy pengguna (tenant()). entity_* dan paged() sudah
 * melakukannya; kueri manual di bawah wajib menyertakan `academy_id = ?`.
 */

/* ============================================================== helpers */

function lower(?string $s): string
{
    return strtolower(trim((string)$s));
}

function is_admin(array $me): bool
{
    return $me['role'] === 'Admin';
}

function coach_athletes_of(string $coach): array
{
    return q('SELECT athlete_email FROM coach_athletes WHERE coach_email = ? AND academy_id = ?', [lower($coach), tenant()])->fetchAll(PDO::FETCH_COLUMN);
}

function coaches_of(string $athlete): array
{
    return q('SELECT coach_email FROM coach_athletes WHERE athlete_email = ? AND academy_id = ?', [lower($athlete), tenant()])->fetchAll(PDO::FETCH_COLUMN);
}

/** Email atlet yang boleh dilihat/dikelola pengguna ini; null = semua (Admin). */
function athlete_scope(array $me): ?array
{
    return match ($me['role']) {
        'Admin' => null,
        'Pelatih' => coach_athletes_of($me['email']),
        default => [lower($me['email'])],
    };
}

function can_manage_athlete(array $me, string $email): bool
{
    return is_admin($me) || ($me['role'] === 'Pelatih' && in_array(lower($email), coach_athletes_of($me['email']), true));
}

function require_athlete_access(array $me, string $email): void
{
    $scope = athlete_scope($me);
    if ($scope !== null && !in_array(lower($email), $scope, true)) {
        fail('Akses ditolak untuk atlet ini.', 403);
    }
}

function require_manage_athlete(array $me, string $email): void
{
    if (!can_manage_athlete($me, $email)) {
        fail('Anda hanya dapat mengelola atlet binaan Anda.', 403);
    }
}

function require_staff(array $me): void
{
    if ($me['role'] === 'Atlet') {
        fail('Akses ditolak.', 403);
    }
}

function require_admin(array $me): void
{
    if (!is_admin($me)) {
        fail('Hanya Admin yang dapat melakukan ini.', 403);
    }
}

function require_athlete_user(string $email): array
{
    $u = user_in_tenant($email);
    if (!$u || $u['role'] !== 'Atlet') {
        fail('Atlet tidak ditemukan.', 404);
    }
    return $u;
}

function version_of(array $b): ?int
{
    return isset($b['version']) && is_numeric($b['version']) ? (int)$b['version'] : null;
}

function str_param(array $b, string $key, int $max = 190): string
{
    return mb_substr(trim((string)($b[$key] ?? '')), 0, $max);
}

/** Kumpulan perubahan untuk klien. */
final class Changes
{
    public array $data = [];

    public function upsert(string $col, array $row): self
    {
        $this->data[$col]['upsert'][] = $row;
        return $this;
    }

    public function remove(string $col, string $id): self
    {
        $this->data[$col]['remove'][] = $id;
        return $this;
    }

    /** Iuran di state klien hanya yang belum lunas. */
    public function fee(array $row): self
    {
        $out = row_out('fees', $row);
        return $out['status'] === 'Lunas' ? $this->remove('fees', $out['id'])->paidFee($out) : $this->upsert('fees', $out);
    }

    public function paidFee(array $fee): self
    {
        $this->data['paidFees'][] = $fee;
        return $this;
    }

    public function set(string $key, $value): self
    {
        $this->data[$key] = $value;
        return $this;
    }

    public function summary(array $emails): self
    {
        $this->data['attendanceSummary'] = array_merge($this->data['attendanceSummary'] ?? [], attendance_summary($emails));
        return $this;
    }

    public function out(array $me, array $extra = []): never
    {
        if (is_admin($me) && array_intersect(array_keys($this->data), ['fees', 'paidFees', 'transactions'])) {
            $this->data['finance'] = finance_totals();
        }
        if (!is_admin($me)) {
            unset($this->data['transactions']); // hanya Admin yang melihat buku kas
        }
        ok(['changes' => $this->data ?: new stdClass()] + $extra);
    }
}

/* ================================================================ state */

/**
 * Data awal setelah login, disaring menurut peran.
 * Data riwayat yang besar (transaksi, iuran lunas, absensi, raport) tidak ikut:
 * dimuat per halaman lewat aksi *_list.
 */
function state_for(array $me): array
{
    $role = $me['role'];
    $email = lower($me['email']);
    $scope = athlete_scope($me);

    // Pengguna: atlet hanya melihat data minimal akun lain.
    $users = users_all();
    if ($role === 'Atlet') {
        $users = array_values(array_filter($users, fn($u) => $u['email'] === $email || $u['role'] !== 'Atlet'));
        $users = array_map(fn($u) => $u['email'] === $email ? $u : [
            'email' => $u['email'], 'name' => $u['name'], 'role' => $u['role'], 'contingentId' => $u['contingentId'],
        ], $users);
    }

    // Jadwal: 30 hari terakhir dan seterusnya. Jadwal lama dimuat lewat schedules_list.
    $since = gmdate('Y-m-d', time() - 30 * 86400);
    $acad = tenant();
    $schedules = rows_out('schedules', q('SELECT * FROM schedules WHERE academy_id = ? AND date >= ? ORDER BY date, time', [$acad, $since])->fetchAll());

    // Turnamen + peserta (atlet: hanya keikutsertaannya sendiri).
    $tournaments = rows_out('tournaments', q('SELECT * FROM tournaments WHERE academy_id = ? ORDER BY date DESC', [$acad])->fetchAll());
    $pRows = $role === 'Atlet'
        ? q('SELECT * FROM tournament_participants WHERE academy_id = ? AND athlete_email = ?', [$acad, $email])->fetchAll()
        : q('SELECT * FROM tournament_participants WHERE academy_id = ?', [$acad])->fetchAll();
    $byT = [];
    foreach (rows_out('participants', $pRows) as $p) {
        $byT[$p['tournamentId']][] = $p;
    }
    foreach ($tournaments as &$t) {
        $t['participants'] = $byT[$t['id']] ?? [];
    }
    unset($t);

    // Relasi pelatih–atlet.
    $map = [];
    $caRows = $role === 'Atlet'
        ? q('SELECT * FROM coach_athletes WHERE academy_id = ? AND athlete_email = ?', [$acad, $email])->fetchAll()
        : q('SELECT * FROM coach_athletes WHERE academy_id = ?', [$acad])->fetchAll();
    foreach ($caRows as $r) {
        $map[$r['coach_email']][] = $r['athlete_email'];
    }

    // Iuran yang belum lunas saja.
    [$feeWhere, $feeParams] = scope_where('member_email', $scope);
    $fees = rows_out('fees', q("SELECT * FROM fees WHERE academy_id = ? AND status <> 'Lunas' AND $feeWhere ORDER BY due_date", array_merge([$acad], $feeParams))->fetchAll());

    $state = [
        'users'             => $users,
        'dojang'            => rows_out('dojang', q('SELECT * FROM dojang WHERE academy_id = ? ORDER BY name', [$acad])->fetchAll()),
        'schedules'         => $schedules,
        'scheduleSince'     => $since,
        'tournaments'       => $tournaments,
        'coach_athletes'    => $map ?: new stdClass(),
        'fees'              => $fees,
        'attendanceSummary' => attendance_summary($scope) ?: new stdClass(),
        'lastAssessments'   => last_assessments($scope) ?: new stdClass(),
        'athlete_notes'     => notes_for($scope) ?: new stdClass(),
    ];
    if (is_admin($me)) {
        $state['finance'] = finance_totals();
    }
    return $state;
}

/** WHERE untuk membatasi kolom email ke daftar; null = semua di academy ini. */
function scope_where(string $col, ?array $scope): array
{
    if ($scope === null) {
        return ['academy_id = ?', [tenant()]];
    }
    [$in, $params] = in_list($scope);
    return ["$col IN $in", $params];
}

/** {email: {total, hadir, rate}} dihitung langsung oleh database. */
function attendance_summary(?array $emails): array
{
    [$where, $params] = scope_where('athlete_email', $emails === null ? null : array_map('lower', $emails));
    $rows = q("SELECT athlete_email, COUNT(*) AS total, SUM(CASE WHEN status = 'Hadir' THEN 1 ELSE 0 END) AS hadir
               FROM attendance WHERE $where GROUP BY athlete_email", $params)->fetchAll();
    $out = [];
    foreach ($emails ?? [] as $e) {
        $out[lower($e)] = ['total' => 0, 'hadir' => 0];
    }
    foreach ($rows as $r) {
        $out[$r['athlete_email']] = ['total' => (int)$r['total'], 'hadir' => (int)$r['hadir']];
    }
    return $out;
}

/** Raport terakhir setiap atlet (ringkas). */
function last_assessments(?array $scope): array
{
    [$where, $params] = scope_where('a.athlete_email', $scope);
    $rows = q("SELECT a.id, a.athlete_email, a.period, a.date, a.final_score FROM assessments a
               JOIN (SELECT athlete_email, MAX(date) AS d FROM assessments GROUP BY athlete_email) m
                 ON m.athlete_email = a.athlete_email AND m.d = a.date
               WHERE $where", $params)->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $out[$r['athlete_email']] = ['id' => $r['id'], 'period' => $r['period'], 'date' => $r['date'], 'finalScore' => (int)$r['final_score']];
    }
    return $out;
}

function notes_for(?array $scope): array
{
    [$where, $params] = scope_where('id', $scope);
    $out = [];
    foreach (q("SELECT * FROM athlete_notes WHERE $where", $params)->fetchAll() as $r) {
        $out[$r['id']] = row_out('notes', $r) + ['updatedAt' => $r['updated_at']];
    }
    return $out;
}

function finance_totals(): array
{
    $r = q("SELECT
              COALESCE(SUM(CASE WHEN type = 'Pemasukan' THEN amount ELSE 0 END), 0) AS income,
              COALESCE(SUM(CASE WHEN type = 'Pengeluaran' THEN amount ELSE 0 END), 0) AS expense
            FROM transactions WHERE academy_id = ?", [tenant()])->fetch();
    $f = q("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM fees WHERE academy_id = ? AND status <> 'Lunas'", [tenant()])->fetch();
    return ['income' => (int)$r['income'], 'expense' => (int)$r['expense'], 'unpaidCount' => (int)$f['n'], 'unpaidAmount' => (int)$f['total']];
}

/* =============================================================== dojang */

function act_dojang_save(array $me, array $b): never
{
    require_admin($me);
    $cols = fields_in('dojang', $b);
    $id = str_param($b, 'id', 64);
    $dup = q('SELECT id FROM dojang WHERE academy_id = ? AND LOWER(name) = ? AND id <> ?', [tenant(), lower($cols['name']), $id])->fetchColumn();
    if ($dup) {
        fail('Nama dojang sudah dipakai.', 409);
    }
    $row = $id ? entity_update('dojang', $id, $cols, version_of($b)) : entity_insert('dojang', $cols, new_id('dojang-'));
    (new Changes())->upsert('dojang', row_out('dojang', $row))->out($me);
}

function act_dojang_delete(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    tx(function () use ($id, $b) {
        entity_delete('dojang', $id, version_of($b));
        q("UPDATE users SET contingent_id = '' WHERE contingent_id = ? AND academy_id = ?", [$id, tenant()]);
        q("UPDATE schedules SET contingent_id = '' WHERE contingent_id = ? AND academy_id = ?", [$id, tenant()]);
    });
    (new Changes())->remove('dojang', $id)->set('users', users_all())->out($me);
}

/* ============================================================ schedules */

function act_schedule_save(array $me, array $b): never
{
    require_staff($me);
    if ($me['role'] === 'Pelatih') {
        $b['coachEmail'] = lower($me['email']);
    }
    $cols = fields_in('schedules', $b);
    $coach = user_in_tenant($cols['coach_email']);
    if (!$coach || $coach['role'] !== 'Pelatih') {
        fail('Pelatih tidak ditemukan.', 422);
    }
    $id = str_param($b, 'id', 64);
    $c = new Changes();
    if ($id) {
        $old = entity_find('schedules', $id) ?? fail('Jadwal tidak ditemukan.', 404);
        if ($me['role'] === 'Pelatih' && $old['coach_email'] !== lower($me['email'])) {
            fail('Anda hanya dapat mengubah jadwal Anda sendiri.', 403);
        }
        $c->upsert('schedules', row_out('schedules', entity_update('schedules', $id, $cols, version_of($b))));
    } else {
        $weeks = max(1, min(26, (int)($b['repeatWeeks'] ?? 1)));
        tx(function () use ($weeks, $cols, $c) {
            $start = new DateTimeImmutable($cols['date']);
            for ($i = 0; $i < $weeks; $i++) {
                $row = $cols;
                $row['date'] = $start->modify("+$i week")->format('Y-m-d');
                $c->upsert('schedules', row_out('schedules', entity_insert('schedules', $row, new_id('sch-'))));
            }
        });
    }
    $c->out($me);
}

function act_schedule_delete(array $me, array $b): never
{
    require_staff($me);
    $id = str_param($b, 'id', 64);
    $old = entity_find('schedules', $id) ?? fail('Jadwal tidak ditemukan.', 404);
    if ($me['role'] === 'Pelatih' && $old['coach_email'] !== lower($me['email'])) {
        fail('Anda hanya dapat menghapus jadwal Anda sendiri.', 403);
    }
    $emails = q('SELECT DISTINCT athlete_email FROM attendance WHERE schedule_id = ? AND academy_id = ?', [$id, tenant()])->fetchAll(PDO::FETCH_COLUMN);
    tx(function () use ($id, $b) {
        entity_delete('schedules', $id, version_of($b));
        q('DELETE FROM attendance WHERE schedule_id = ? AND academy_id = ?', [$id, tenant()]);
    });
    $c = (new Changes())->remove('schedules', $id);
    if ($emails) {
        $c->summary($emails);
    }
    $c->out($me);
}

/** Daftar jadwal berhalaman: when = upcoming | past | all. */
function act_schedules_list(array $me, array $b): never
{
    $when = in_array($b['when'] ?? '', ['upcoming', 'past', 'all'], true) ? $b['when'] : 'upcoming';
    $today = gmdate('Y-m-d');
    $where = ['1=1'];
    $params = [];
    if ($when === 'upcoming') {
        $where[] = 'date >= ?';
        $params[] = $today;
    } elseif ($when === 'past') {
        $where[] = 'date < ?';
        $params[] = $today;
    }
    if ($me['role'] === 'Pelatih') {
        $where[] = 'coach_email = ?';
        $params[] = lower($me['email']);
    } elseif ($me['role'] === 'Atlet') {
        $coaches = coaches_of($me['email']);
        [$in, $p] = in_list($coaches);
        $where[] = "(contingent_id = '' OR contingent_id = ? OR coach_email IN $in)";
        $params = array_merge($params, [$me['contingent_id']], $p);
    }
    $order = $when === 'past' ? 'date DESC, time DESC' : 'date ASC, time ASC';
    ok(paged('schedules', implode(' AND ', $where), $params, $order, (int)($b['page'] ?? 1), 30));
}

/* ========================================================== tournaments */

function tournament_out(string $id): array
{
    $t = row_out('tournaments', entity_find('tournaments', $id));
    $t['participants'] = rows_out('participants', q('SELECT * FROM tournament_participants WHERE tournament_id = ? AND academy_id = ?', [$id, tenant()])->fetchAll());
    return $t;
}

function act_tournament_save(array $me, array $b): never
{
    require_admin($me);
    $cols = fields_in('tournaments', $b);
    $id = str_param($b, 'id', 64);
    $row = $id ? entity_update('tournaments', $id, $cols, version_of($b)) : entity_insert('tournaments', $cols, new_id('trn-'));
    (new Changes())->upsert('tournaments', tournament_out($row['id']))->out($me);
}

function act_tournament_delete(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    tx(function () use ($id, $b) {
        entity_delete('tournaments', $id, version_of($b));
        q('DELETE FROM tournament_participants WHERE tournament_id = ? AND academy_id = ?', [$id, tenant()]);
    });
    (new Changes())->remove('tournaments', $id)->out($me);
}

function act_participant_save(array $me, array $b): never
{
    require_admin($me);
    $cols = fields_in('participants', $b);
    entity_find('tournaments', $cols['tournament_id']) ?? fail('Turnamen tidak ditemukan.', 404);
    require_athlete_user($cols['athlete_email']);
    $id = str_param($b, 'id', 64);
    $dup = q('SELECT id FROM tournament_participants WHERE tournament_id = ? AND athlete_email = ? AND id <> ?',
        [$cols['tournament_id'], $cols['athlete_email'], $id])->fetchColumn();
    if ($dup) {
        fail('Atlet tersebut sudah terdaftar di turnamen ini.', 409);
    }
    $id ? entity_update('participants', $id, $cols, version_of($b)) : entity_insert('participants', $cols);
    (new Changes())->upsert('tournaments', tournament_out($cols['tournament_id']))->out($me);
}

function act_participant_delete(array $me, array $b): never
{
    require_admin($me);
    $p = entity_find('participants', str_param($b, 'id', 64)) ?? fail('Peserta tidak ditemukan.', 404);
    entity_delete('participants', $p['id']);
    (new Changes())->upsert('tournaments', tournament_out($p['tournament_id']))->out($me);
}

/* ======================================================= coach athletes */

function act_coach_athletes_set(array $me, array $b): never
{
    require_staff($me);
    $coach = is_admin($me) ? lower($b['coach'] ?? '') : lower($me['email']);
    $c = user_in_tenant($coach);
    if (!$c || $c['role'] !== 'Pelatih') {
        fail('Pelatih tidak ditemukan.', 422);
    }
    $list = array_values(array_unique(array_map('lower', array_filter((array)($b['athletes'] ?? []), 'is_string'))));
    [$in, $params] = in_list($list);
    $valid = $list ? q("SELECT email FROM users WHERE academy_id = ? AND role = 'Atlet' AND email IN $in", array_merge([tenant()], $params))->fetchAll(PDO::FETCH_COLUMN) : [];
    tx(function () use ($coach, $valid) {
        q('DELETE FROM coach_athletes WHERE coach_email = ? AND academy_id = ?', [$coach, tenant()]);
        foreach ($valid as $a) {
            q('INSERT INTO coach_athletes (coach_email, athlete_email, academy_id) VALUES (?, ?, ?)', [$coach, $a, tenant()]);
        }
    });
    $map = new stdClass();
    foreach (q('SELECT * FROM coach_athletes WHERE academy_id = ?', [tenant()])->fetchAll() as $r) {
        $map->{$r['coach_email']}[] = $r['athlete_email'];
    }
    $changes = (new Changes())->set('coach_athletes', $map)->summary($valid);
    // Pelatih kini boleh melihat iuran, catatan & raport atlet barunya.
    if (!is_admin($me)) {
        [$in, $params] = in_list($valid);
        $changes->set('fees', ['replace' => rows_out('fees', q("SELECT * FROM fees WHERE academy_id = ? AND status <> 'Lunas' AND member_email IN $in", array_merge([tenant()], $params))->fetchAll())]);
        $changes->set('athlete_notes', notes_for($valid) ?: new stdClass());
        $changes->set('lastAssessments', last_assessments($valid) ?: new stdClass());
    }
    $changes->out($me);
}

/* ================================================================ notes */

function act_note_save(array $me, array $b): never
{
    $email = lower($b['email'] ?? '');
    require_manage_athlete($me, $email);
    require_athlete_user($email);
    $cols = fields_in('notes', $b + ['by' => $me['name']]);
    $cols['updated_by'] = $me['name'];
    $exists = entity_find('notes', $email);
    $row = $exists ? entity_update('notes', $email, $cols, version_of($b)) : entity_insert('notes', $cols, $email);
    (new Changes())->set('athlete_notes', [$email => row_out('notes', $row) + ['updatedAt' => $row['updated_at']]])->out($me);
}

/* =========================================================== attendance */

/** Absensi satu jadwal pada satu tanggal, atau riwayat satu atlet. */
function act_attendance_list(array $me, array $b): never
{
    if (!empty($b['athlete'])) {
        $email = lower($b['athlete']);
        require_athlete_access($me, $email);
        $limit = max(1, min(100, (int)($b['limit'] ?? 20)));
        $rows = q("SELECT * FROM attendance WHERE academy_id = ? AND athlete_email = ? ORDER BY date DESC LIMIT $limit", [tenant(), $email])->fetchAll();
        ok(['items' => rows_out('attendance', $rows)]);
    }
    require_staff($me);
    $sid = str_param($b, 'scheduleId', 64);
    $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($b['date'] ?? '')) ? $b['date'] : gmdate('Y-m-d');
    [$where, $params] = scope_where('athlete_email', athlete_scope($me));
    $rows = q("SELECT * FROM attendance WHERE academy_id = ? AND schedule_id = ? AND date = ? AND $where", array_merge([tenant(), $sid, $date], $params))->fetchAll();
    ok(['items' => rows_out('attendance', $rows)]);
}

/** Isi status kehadiran untuk satu/lebih atlet sekaligus (upsert). */
function act_attendance_set(array $me, array $b): never
{
    require_staff($me);
    $sid = str_param($b, 'scheduleId', 64);
    $s = entity_find('schedules', $sid) ?? fail('Jadwal tidak ditemukan.', 404);
    if ($me['role'] === 'Pelatih' && $s['coach_email'] !== lower($me['email'])) {
        fail('Anda hanya dapat mengisi absensi jadwal Anda sendiri.', 403);
    }
    $date = (string)($b['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        fail('Tanggal tidak valid.', 422);
    }
    $entries = array_slice((array)($b['entries'] ?? []), 0, 500);
    $saved = [];
    tx(function () use ($entries, $me, $sid, $date, &$saved) {
        foreach ($entries as $e) {
            $email = lower($e['email'] ?? '');
            $status = (string)($e['status'] ?? '');
            if (!in_array($status, ATTENDANCE_STATUS, true)) {
                fail('Status kehadiran tidak valid.', 422);
            }
            require_manage_athlete($me, $email);
            $id = q('SELECT id FROM attendance WHERE academy_id = ? AND schedule_id = ? AND date = ? AND athlete_email = ?', [tenant(), $sid, $date, $email])->fetchColumn();
            $cols = ['schedule_id' => $sid, 'athlete_email' => $email, 'date' => $date, 'status' => $status, 'updated_by' => lower($me['email'])];
            $row = $id ? entity_update('attendance', (string)$id, $cols, null) : entity_insert('attendance', $cols, new_id('att-'));
            $saved[] = row_out('attendance', $row) + ['updatedAt' => $row['updated_at']];
        }
    });
    (new Changes())->summary(array_column($saved, 'athleteEmail'))->out($me, ['items' => $saved]);
}

/* ================================================================= fees */

function fee_scope_check(array $me, array $fee): void
{
    require_athlete_access($me, $fee['member_email']);
}

/** Catat pemasukan otomatis untuk iuran lunas (sekali per iuran). */
function ensure_fee_tx(array $fee, Changes $c): void
{
    if ($fee['status'] !== 'Lunas') {
        return;
    }
    if (q('SELECT 1 FROM transactions WHERE fee_id = ? AND academy_id = ?', [$fee['id'], tenant()])->fetchColumn()) {
        return;
    }
    $u = user_find($fee['member_email']);
    $row = entity_insert('transactions', [
        'date' => $fee['paid_date'] ?: gmdate('Y-m-d'), 'type' => 'Pemasukan', 'category' => 'Iuran Member',
        'description' => mb_substr('Iuran ' . $fee['period'] . ' - ' . ($u['name'] ?? $fee['member_email']), 0, 255),
        'amount' => (int)$fee['amount'], 'member_email' => $fee['member_email'], 'fee_id' => $fee['id'],
    ], new_id('tx-'));
    $c->upsert('transactions', row_out('transactions', $row));
}

function remove_fee_tx(string $feeId, Changes $c): void
{
    $id = q('SELECT id FROM transactions WHERE fee_id = ? AND academy_id = ?', [$feeId, tenant()])->fetchColumn();
    if ($id) {
        q('DELETE FROM transactions WHERE id = ? AND academy_id = ?', [$id, tenant()]);
        $c->remove('transactions', (string)$id);
    }
}

function act_fee_save(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    $cols = fields_in('fees', $b, (bool)$id);
    if (isset($cols['member_email']) && !user_in_tenant($cols['member_email'])) {
        fail('Member tidak ditemukan.', 422);
    }
    if (($cols['status'] ?? '') === 'Lunas' && empty($cols['paid_date'])) {
        $cols['paid_date'] = gmdate('Y-m-d');
    }
    $c = new Changes();
    tx(function () use ($id, $cols, $b, $c) {
        $row = $id ? entity_update('fees', $id, $cols, version_of($b)) : entity_insert('fees', $cols, new_id('fee-'));
        $row['status'] === 'Lunas' ? ensure_fee_tx($row, $c) : remove_fee_tx($row['id'], $c);
        $c->fee($row);
    });
    $c->out($me);
}

function act_fee_delete(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    $c = new Changes();
    tx(function () use ($id, $b, $c) {
        entity_delete('fees', $id, version_of($b));
        remove_fee_tx($id, $c);
    });
    $c->remove('fees', $id)->out($me);
}

/** Buat tagihan untuk semua atlet aktif (opsional per dojang), lewati yang sudah ada. */
function act_fee_bulk(array $me, array $b): never
{
    require_admin($me);
    $base = fields_in('fees', ['memberEmail' => 'x@x.id', 'status' => 'Belum Lunas'] + $b);
    $params = [tenant()];
    $sql = "SELECT email FROM users WHERE academy_id = ? AND role = 'Atlet' AND status = 'Aktif'";
    if (!empty($b['dojang'])) {
        $sql .= ' AND contingent_id = ?';
        $params[] = (string)$b['dojang'];
    }
    $athletes = q($sql, $params)->fetchAll(PDO::FETCH_COLUMN);
    $have = q('SELECT member_email FROM fees WHERE academy_id = ? AND LOWER(period) = ?', [tenant(), lower($base['period'])])->fetchAll(PDO::FETCH_COLUMN);
    $c = new Changes();
    $n = tx(function () use ($athletes, $have, $base, $c) {
        $n = 0;
        foreach (array_diff($athletes, $have) as $email) {
            $c->fee(entity_insert('fees', ['member_email' => $email, 'paid_date' => ''] + $base, new_id('fee-')));
            $n++;
        }
        return $n;
    });
    if (!$n) {
        fail('Tidak ada tagihan baru (semua atlet aktif sudah memiliki tagihan periode ini).', 422);
    }
    $c->out($me, ['created' => $n]);
}

/** Atlet mengirim bukti bayar. */
function act_fee_pay(array $me, array $b): never
{
    $fee = entity_find('fees', str_param($b, 'id', 64)) ?? fail('Tagihan tidak ditemukan.', 404);
    if ($fee['member_email'] !== lower($me['email'])) {
        fail('Tagihan ini bukan milik Anda.', 403);
    }
    if ($fee['status'] !== 'Belum Lunas') {
        fail('Tagihan ini sudah dibayar atau sedang diverifikasi.', 409);
    }
    $proof = (string)($b['proof'] ?? '');
    if (!proof_path_is_mine($proof, $me['email'])) {
        fail('Bukti pembayaran tidak valid. Upload ulang file Anda.', 422);
    }
    $method = in_array($b['paymentMethod'] ?? '', ['Transfer Bank', 'QRIS'], true) ? $b['paymentMethod'] : 'Transfer Bank';
    $row = entity_update('fees', $fee['id'], [
        'status' => 'Menunggu Verifikasi', 'payment_method' => $method, 'proof' => $proof, 'submitted_at' => now(),
    ], (int)$fee['version']);
    (new Changes())->fee($row)->out($me);
}

/** Admin: konfirmasi (Lunas) atau tolak bukti bayar. Pelatih: tandai lunas (tunai). */
function act_fee_verify(array $me, array $b): never
{
    require_staff($me);
    $fee = entity_find('fees', str_param($b, 'id', 64)) ?? fail('Tagihan tidak ditemukan.', 404);
    $decision = $b['decision'] ?? '';
    if ($me['role'] === 'Pelatih') {
        require_manage_athlete($me, $fee['member_email']);
        if ($decision !== 'paid') {
            fail('Pelatih hanya dapat menandai iuran sebagai lunas.', 403);
        }
    }
    $c = new Changes();
    tx(function () use ($fee, $decision, $me, $b, $c) {
        if ($decision === 'reject') {
            if ($fee['status'] !== 'Menunggu Verifikasi') {
                fail('Tidak ada bukti yang menunggu verifikasi.', 409);
            }
            $row = entity_update('fees', $fee['id'], ['status' => 'Belum Lunas', 'proof' => '', 'payment_method' => ''], version_of($b));
        } elseif ($decision === 'paid') {
            if ($fee['status'] === 'Lunas') {
                fail('Iuran ini sudah lunas.', 409);
            }
            $row = entity_update('fees', $fee['id'], ['status' => 'Lunas', 'paid_date' => gmdate('Y-m-d'), 'verified_by' => lower($me['email'])], version_of($b));
            ensure_fee_tx($row, $c);
        } else {
            fail('Keputusan tidak valid.', 422);
        }
        $c->fee($row);
    });
    $c->out($me);
}

/** Daftar iuran berhalaman dengan filter, sesuai cakupan peran. */
function act_fees_list(array $me, array $b): never
{
    [$where, $params] = scope_where('member_email', athlete_scope($me));
    $w = [$where];
    if (in_array($b['status'] ?? '', FEE_STATUS, true)) {
        $w[] = 'status = ?';
        $params[] = $b['status'];
    }
    if (trim((string)($b['period'] ?? '')) !== '') {
        $w[] = 'LOWER(period) LIKE ?';
        $params[] = '%' . str_replace(['%', '_'], '', lower($b['period'])) . '%';
    }
    $order = "CASE status WHEN 'Menunggu Verifikasi' THEN 0 WHEN 'Belum Lunas' THEN 1 ELSE 2 END, due_date DESC, id";
    ok(paged('fees', implode(' AND ', $w), $params, $order, (int)($b['page'] ?? 1), 25));
}

/* ========================================================= transactions */

function act_transaction_save(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    $cols = fields_in('transactions', $b);
    unset($cols['fee_id']);
    $row = $id ? entity_update('transactions', $id, $cols, version_of($b)) : entity_insert('transactions', $cols, new_id('tx-'));
    (new Changes())->upsert('transactions', row_out('transactions', $row))->out($me);
}

function act_transaction_delete(array $me, array $b): never
{
    require_admin($me);
    $id = str_param($b, 'id', 64);
    entity_delete('transactions', $id, version_of($b));
    (new Changes())->remove('transactions', $id)->out($me);
}

function act_transactions_list(array $me, array $b): never
{
    require_admin($me);
    $w = ['1=1'];
    $params = [];
    if (in_array($b['type'] ?? '', TX_TYPES, true)) {
        $w[] = 'type = ?';
        $params[] = $b['type'];
    }
    if (preg_match('/^\d{4}-\d{2}$/', (string)($b['month'] ?? ''))) {
        $w[] = 'SUBSTR(date, 1, 7) = ?';
        $params[] = $b['month'];
    }
    $res = paged('transactions', implode(' AND ', $w), $params, 'date DESC, id DESC', (int)($b['page'] ?? 1), 25);
    $res['months'] = q('SELECT DISTINCT SUBSTR(date, 1, 7) AS m FROM transactions WHERE academy_id = ? ORDER BY m DESC', [tenant()])->fetchAll(PDO::FETCH_COLUMN);
    $sum = q('SELECT COALESCE(SUM(CASE WHEN type = \'Pemasukan\' THEN amount ELSE -amount END), 0) FROM transactions WHERE academy_id = ? AND ' . implode(' AND ', $w),
        array_merge([tenant()], $params))->fetchColumn();
    $res['net'] = (int)$sum;
    ok($res);
}

/* ========================================================== assessments */

function act_assessments_list(array $me, array $b): never
{
    $email = lower($b['athlete'] ?? '');
    require_athlete_access($me, $email);
    $rows = q('SELECT * FROM assessments WHERE academy_id = ? AND athlete_email = ? ORDER BY date DESC', [tenant(), $email])->fetchAll();
    ok(['items' => rows_out('assessments', $rows)]);
}

function act_assessment_save(array $me, array $b): never
{
    $id = str_param($b, 'id', 64);
    $cols = fields_in('assessments', $b);
    require_manage_athlete($me, $cols['athlete_email']);
    require_athlete_user($cols['athlete_email']);
    $score = 0;
    foreach (ASPECTS as $a => $w) {
        $score += $cols[$a] * $w / 100;
    }
    $cols['final_score'] = (int)round($score);
    if ($id) {
        $old = entity_find('assessments', $id) ?? fail('Raport tidak ditemukan.', 404);
        require_manage_athlete($me, $old['athlete_email']);
        unset($cols['coach_name'], $cols['coach_email']);
        $row = entity_update('assessments', $id, $cols, version_of($b));
    } else {
        $cols['coach_name'] = $me['name'];
        $cols['coach_email'] = lower($me['email']);
        $row = entity_insert('assessments', $cols, new_id('rpt-'));
    }
    (new Changes())->set('lastAssessments', last_assessments([$cols['athlete_email']]) ?: new stdClass())
        ->out($me, ['item' => row_out('assessments', $row)]);
}

function act_assessment_delete(array $me, array $b): never
{
    $old = entity_find('assessments', str_param($b, 'id', 64)) ?? fail('Raport tidak ditemukan.', 404);
    require_manage_athlete($me, $old['athlete_email']);
    entity_delete('assessments', $old['id'], version_of($b));
    $last = last_assessments([$old['athlete_email']]);
    (new Changes())->set('lastAssessments', [$old['athlete_email'] => $last[$old['athlete_email']] ?? null])->out($me);
}

/* =============================================================== upload */

function proof_path_is_mine(string $path, string $email): bool
{
    return (bool)preg_match('#^uploads/proof-' . preg_quote(substr(sha1(lower($email)), 0, 10), '#') . '-[a-f0-9]{16}\.(jpg|png|webp|pdf)$#', $path);
}

/** Daftar aksi data: nama => [fungsi, metode]. */
function data_actions(): array
{
    return [
        'dojang_save' => 'POST', 'dojang_delete' => 'POST',
        'schedule_save' => 'POST', 'schedule_delete' => 'POST', 'schedules_list' => 'POST',
        'tournament_save' => 'POST', 'tournament_delete' => 'POST', 'participant_save' => 'POST', 'participant_delete' => 'POST',
        'coach_athletes_set' => 'POST', 'note_save' => 'POST',
        'attendance_list' => 'POST', 'attendance_set' => 'POST',
        'fee_save' => 'POST', 'fee_delete' => 'POST', 'fee_bulk' => 'POST', 'fee_pay' => 'POST', 'fee_verify' => 'POST', 'fees_list' => 'POST',
        'transaction_save' => 'POST', 'transaction_delete' => 'POST', 'transactions_list' => 'POST',
        'assessments_list' => 'POST', 'assessment_save' => 'POST', 'assessment_delete' => 'POST',
    ];
}
