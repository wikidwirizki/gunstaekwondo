<?php
declare(strict_types=1);

// Pesan error/peringatan PHP tidak boleh ikut tercetak (merusak JSON); tetap dicatat di error log.
ini_set('display_errors', '0');
ini_set('log_errors', '1');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

function app_config(): array
{
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }
    $root = dirname(__DIR__);
    $defaults = [
        'db_dsn'             => 'sqlite:' . $root . '/data/app.sqlite',
        'db_user'            => null,
        'db_pass'            => null,
        'app_name'           => 'Sistem Manajemen Taekwondo',
        'app_tagline'        => 'Untuk academy & dojang taekwondo',
        'app_logo'           => 'assets/img/platform-logo.svg',
        'setup_key'          => '',
        'legacy_academy_name' => "Gun's Taekwondo Academy",
        'legacy_academy_slug' => 'gunstaekwondo',
        'legacy_academy_logo' => 'assets/img/logo.webp',
        'allow_self_reset'   => true,
        'allow_register'     => false,
        'register_status'    => 'Pending',
        'upload_dir'         => $root . '/uploads',
        'upload_max_size'    => 2 * 1024 * 1024,
    ];
    $file = $root . '/config.php';
    $custom = is_file($file) ? require $file : [];
    $cfg = array_merge($defaults, is_array($custom) ? $custom : []);
    return $cfg;
}

function start_session(): void
{
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('GTSESSID');
    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 14,
        'path'     => '/',
        'secure'   => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    ini_set('session.use_strict_mode', '1');
    session_start();
}

/** JSON body dari request (maks 8 MB). */
function body(): array
{
    static $data = null;
    if ($data !== null) {
        return $data;
    }
    $raw = file_get_contents('php://input', false, null, 0, 8 * 1024 * 1024 + 1);
    if ($raw !== false && strlen($raw) > 8 * 1024 * 1024) {
        fail('Data terlalu besar.', 413);
    }
    $decoded = json_decode($raw ?: '[]', true);
    $data = is_array($decoded) ? $decoded : [];
    return $data;
}

function require_post(): void
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        fail('Metode tidak diizinkan.', 405);
    }
}

/**
 * Perlindungan CSRF sederhana: browser tidak bisa mengirim header kustom
 * lintas situs tanpa izin CORS, jadi form dari situs lain akan ditolak.
 */
function require_ajax_header(): void
{
    if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'GunsTaekwondo') {
        fail('Permintaan ditolak.', 403);
    }
}

function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function ok(array $extra = []): never
{
    $json = json_encode(['success' => true] + $extra, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    // Respons besar (mis. state awal) dikompres bila server belum melakukannya.
    if (strlen($json) > 8192 && function_exists('gzencode') && !ini_get('zlib.output_compression')
        && str_contains($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip') && !headers_sent()) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $json = gzencode($json, 5);
    }
    echo $json;
    exit;
}

function fail(string $message, int $code = 400): never
{
    http_response_code($code);
    echo json_encode(['success' => false, 'message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}
