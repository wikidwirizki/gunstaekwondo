<?php
declare(strict_types=1);

/**
 * Aturan hak akses per koleksi.
 *
 * Klien selalu mengirim seluruh isi koleksi (seperti aplikasi asli). Server tidak
 * langsung menimpanya: untuk peran selain Admin, hanya item yang memang "milik"
 * peran tersebut yang diambil dari kiriman klien; sisanya tetap memakai data server.
 */

function lower(?string $s): string
{
    return strtolower(trim((string)$s));
}

function coach_athletes_of(string $coachEmail): array
{
    $map = collection_get('coach_athletes');
    $list = $map[lower($coachEmail)] ?? $map[$coachEmail] ?? [];
    return array_values(array_map('lower', is_array($list) ? $list : []));
}

/** Pastikan setiap item larik berupa objek dengan id string. */
function normalize_items(array $items, int $max = 20000): array
{
    if (count($items) > $max) {
        fail('Data terlalu banyak.', 413);
    }
    $out = [];
    $seen = [];
    foreach ($items as $item) {
        if (!is_array($item) || array_is_list($item) && $item !== []) {
            continue;
        }
        $id = isset($item['id']) && is_scalar($item['id']) && (string)$item['id'] !== ''
            ? substr((string)$item['id'], 0, 64)
            : bin2hex(random_bytes(8));
        if (isset($seen[$id])) {
            $id = bin2hex(random_bytes(8));
        }
        $seen[$id] = true;
        $item['id'] = $id;
        $out[] = $item;
    }
    return $out;
}

/**
 * Gabungkan: item server yang bukan milik pengguna dipertahankan,
 * item milik pengguna diambil dari kiriman klien.
 */
function merge_owned(array $server, array $client, callable $owns): array
{
    $kept = array_filter($server, fn($i) => !$owns($i));
    $mine = array_filter($client, fn($i) => $owns($i));
    return array_values(array_merge($kept, $mine));
}

function apply_collection_save(string $name, $data, array $me): array
{
    $type = COLLECTIONS[$name] ?? null;
    if ($type === null) {
        fail('Koleksi tidak dikenal.', 400);
    }
    if (!is_array($data) || ($type === 'array' && !array_is_list($data))) {
        fail('Format data tidak valid.', 422);
    }
    if ($type === 'object' && array_is_list($data) && $data !== []) {
        fail('Format data tidak valid.', 422);
    }

    $role = $me['role'];
    $email = lower($me['email']);
    $server = collection_get($name);

    if ($type === 'array') {
        $data = normalize_items($data);
    }

    if ($role === 'Admin') {
        $result = $data;
    } elseif ($role === 'Pelatih') {
        $result = pelatih_merge($name, $server, $data, $email, $me);
    } elseif ($role === 'Atlet') {
        $result = atlet_merge($name, $server, $data, $email);
    } else {
        fail('Akses ditolak.', 403);
    }

    if ($name === 'fees') {
        sync_fee_transactions($server, $result);
    }
    collection_put($name, $result);
    return $result;
}

function pelatih_merge(string $name, array $server, array $client, string $email, array $me): array
{
    $mine = coach_athletes_of($email);
    $isMyAthlete = fn($i) => in_array(lower($i['athleteEmail'] ?? ''), $mine, true);

    switch ($name) {
        case 'schedules':
            $owns = fn($i) => lower($i['coachEmail'] ?? '') === $email;
            $client = array_map(function ($i) use ($email, $me) {
                if (!isset($i['coachEmail']) || $i['coachEmail'] === '') {
                    $i['coachEmail'] = $email;
                    $i['coach'] = $me['name'];
                }
                return $i;
            }, $client);
            return merge_owned($server, $client, $owns);

        case 'attendance':
        case 'assessments':
            return merge_owned($server, $client, $isMyAthlete);

        case 'coach_athletes':
            $server[$email] = array_values(array_unique(array_map('lower', (array)($client[$email] ?? []))));
            return $server;

        case 'athlete_notes':
            foreach ($client as $athlete => $note) {
                if (in_array(lower((string)$athlete), $mine, true) && is_array($note)) {
                    $server[lower((string)$athlete)] = $note;
                }
            }
            return $server;

        case 'fees':
            // Pelatih hanya boleh menandai iuran atlet binaannya sebagai Lunas.
            $byId = [];
            foreach ($client as $c) {
                $byId[$c['id']] = $c;
            }
            foreach ($server as &$fee) {
                $c = $byId[$fee['id'] ?? ''] ?? null;
                if (!$c || !in_array(lower($fee['memberEmail'] ?? ''), $mine, true)) {
                    continue;
                }
                if (($fee['status'] ?? '') !== 'Lunas' && ($c['status'] ?? '') === 'Lunas') {
                    $fee['status'] = 'Lunas';
                    $fee['date'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($c['date'] ?? '')) ? $c['date'] : gmdate('Y-m-d');
                    $fee['verifiedBy'] = $email;
                }
            }
            unset($fee);
            return $server;
    }
    fail('Pelatih tidak memiliki akses untuk mengubah data ini.', 403);
}

function atlet_merge(string $name, array $server, array $client, string $email): array
{
    if ($name !== 'fees') {
        fail('Atlet tidak memiliki akses untuk mengubah data ini.', 403);
    }
    // Atlet hanya boleh mengirim bukti bayar untuk tagihannya sendiri.
    $byId = [];
    foreach ($client as $c) {
        $byId[$c['id']] = $c;
    }
    foreach ($server as &$fee) {
        $c = $byId[$fee['id'] ?? ''] ?? null;
        if (!$c || lower($fee['memberEmail'] ?? '') !== $email) {
            continue;
        }
        if (($fee['status'] ?? '') === 'Belum Lunas' && ($c['status'] ?? '') === 'Menunggu Verifikasi') {
            $fee['status'] = 'Menunggu Verifikasi';
            $fee['paymentMethod'] = in_array($c['paymentMethod'] ?? '', ['Transfer Bank', 'QRIS'], true) ? $c['paymentMethod'] : 'Transfer Bank';
            $fee['proof'] = proof_path_is_mine((string)($c['proof'] ?? ''), $email) ? $c['proof'] : '';
            $fee['submittedAt'] = gmdate('c');
        }
    }
    unset($fee);
    return $server;
}

function proof_path_is_mine(string $path, string $email): bool
{
    return (bool)preg_match('#^uploads/proof-' . preg_quote(substr(sha1($email), 0, 10), '#') . '-[a-f0-9]{16}\.(jpg|png|webp|pdf)$#', $path);
}

/** Iuran yang baru berstatus Lunas otomatis dicatat sebagai pemasukan. */
function sync_fee_transactions(array $before, array $after): void
{
    $wasPaid = [];
    foreach ($before as $f) {
        if (($f['status'] ?? '') === 'Lunas') {
            $wasPaid[$f['id'] ?? ''] = true;
        }
    }
    $tx = collection_get('transactions');
    $changed = false;
    foreach ($after as $f) {
        if (($f['status'] ?? '') !== 'Lunas' || isset($wasPaid[$f['id']])) {
            continue;
        }
        foreach ($tx as $t) {
            if (($t['feeId'] ?? '') === $f['id']) {
                continue 2;
            }
        }
        $user = user_find((string)($f['memberEmail'] ?? ''));
        $tx[] = [
            'id'          => bin2hex(random_bytes(8)),
            'date'        => $f['date'] ?? gmdate('Y-m-d'),
            'type'        => 'Pemasukan',
            'category'    => 'Iuran Member',
            'description' => 'Iuran ' . ($f['period'] ?? '') . ' - ' . ($user['name'] ?? $f['memberEmail'] ?? ''),
            'amount'      => (float)($f['amount'] ?? 0),
            'memberEmail' => $f['memberEmail'] ?? '',
            'feeId'       => $f['id'],
        ];
        $changed = true;
    }
    if ($changed) {
        collection_put('transactions', $tx);
    }
}

/**
 * Data yang dikirim ke klien, disaring menurut peran.
 * Atlet hanya melihat data miliknya sendiri.
 */
function state_for(array $me): array
{
    $role = $me['role'];
    $email = lower($me['email']);
    $users = users_all();
    $state = ['users' => $users];
    foreach (array_keys(COLLECTIONS) as $name) {
        $state[$name] = collection_get($name);
    }

    if ($role === 'Atlet') {
        $state['users'] = array_values(array_filter($users, fn($u) => lower($u['email']) === $email || $u['role'] !== 'Atlet'));
        $state['users'] = array_map(fn($u) => lower($u['email']) === $email ? $u : [
            'email' => $u['email'], 'name' => $u['name'], 'role' => $u['role'], 'contingentId' => $u['contingentId'],
        ], $state['users']);
        $state['fees'] = array_values(array_filter($state['fees'], fn($f) => lower($f['memberEmail'] ?? '') === $email));
        $state['transactions'] = [];
        $state['attendance'] = array_values(array_filter($state['attendance'], fn($a) => lower($a['athleteEmail'] ?? '') === $email));
        $state['assessments'] = array_values(array_filter($state['assessments'], fn($a) => lower($a['athleteEmail'] ?? '') === $email));
        $state['athlete_notes'] = isset($state['athlete_notes'][$email]) ? [$email => $state['athlete_notes'][$email]] : new stdClass();
        $state['coach_athletes'] = array_filter($state['coach_athletes'], fn($list) => in_array($email, array_map('lower', (array)$list), true));
        $state['tournaments'] = array_map(function ($t) use ($email) {
            $t['participants'] = array_values(array_filter($t['participants'] ?? [], fn($p) => lower($p['email'] ?? '') === $email));
            return $t;
        }, $state['tournaments']);
    } elseif ($role === 'Pelatih') {
        $mine = coach_athletes_of($email);
        $state['transactions'] = [];
        $state['fees'] = array_values(array_filter($state['fees'], fn($f) => in_array(lower($f['memberEmail'] ?? ''), $mine, true)));
    }

    foreach (['coach_athletes', 'athlete_notes'] as $obj) {
        if ($state[$obj] === []) {
            $state[$obj] = new stdClass();
        }
    }
    return $state;
}
