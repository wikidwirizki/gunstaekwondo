/* =========================================================
   Sistem Manajemen Dojang — inti aplikasi
   Utilitas, koneksi ke server (api.php), penyimpanan data, dan komponen UI.
   ========================================================= */
"use strict";

const APP = {
  name: "Sistem Manajemen Dojang", // diganti nama academy setelah login
  short: "SISTEM MANAJEMEN TAEKWONDO",
  tagline: "Management System",
  api: "api.php",
  belts: ["Putih", "Kuning", "Hijau", "Biru", "Merah", "Merah Strip Hitam", "Hitam"],
  periods: ["Semester 1", "Semester 2", "Triwulan 1", "Triwulan 2", "Triwulan 3", "Triwulan 4"],
  scheduleTypes: ["Latihan Reguler", "Latihan Gabungan", "UKT", "TC (Training Center)", "Pertandingan"],
  scheduleStatus: ["Terjadwal", "Selesai", "Dibatalkan"],
  tournamentStatus: ["Pendaftaran", "Persiapan", "Berlangsung", "Selesai", "Dibatalkan"],
  participantStatus: ["Terdaftar", "Persiapan", "Hadir", "Menang", "Kalah", "Tidak Hadir"],
  attendanceStatus: ["Hadir", "Izin", "Sakit", "Alpa"],
  feeStatus: ["Belum Lunas", "Menunggu Verifikasi", "Lunas"],
  txCategories: ["Iuran Member", "Pendaftaran Member", "Kegiatan", "Sponsor", "Operasional Dojang",
    "Perlengkapan Latihan", "Turnamen", "Transportasi", "Lainnya"],
  // Bobot penilaian raport (total 100%).
  aspects: [
    ["technique", "Teknik Dasar", 20, "Stance, kuda-kuda, tendangan, pukulan, poomsae."],
    ["physical", "Kondisi Fisik", 20, "Stamina, kekuatan, kecepatan, kelincahan."],
    ["tactical", "Taktik & Strategi", 15, "Pemahaman situasi dan pengambilan keputusan."],
    ["discipline", "Disiplin", 15, "Kedisiplinan latihan, aturan, dan tanggung jawab."],
    ["attendance", "Kehadiran", 10, "Terisi otomatis dari data absensi, dapat disesuaikan."],
    ["mental", "Mental & Sportivitas", 10, "Fokus, keberanian, kontrol emosi, sportivitas."],
    ["development", "Perkembangan", 10, "Perubahan kemampuan dibanding periode sebelumnya."],
  ],
};

/* ---------------------------------------------------------------- utils */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const lc = s => String(s ?? "").trim().toLowerCase();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const rupiah = n => "Rp" + (Number(n) || 0).toLocaleString("id-ID");

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function fmtDate(s) {
  const d = parseDate(s);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "-";
}
function dayName(s) {
  const d = parseDate(s);
  return d ? DAYS[d.getDay()] : "-";
}
function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
}
function grade(score) {
  score = Number(score) || 0;
  return score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "E";
}
function gradeLabel(score) {
  return { A: "Sangat Baik", B: "Baik", C: "Cukup", D: "Perlu Bimbingan", E: "Perlu Pembinaan" }[grade(score)];
}
function badge(text, tone) {
  const tones = {
    Aktif: "green", Lunas: "green", Selesai: "gray", Hadir: "green", Menang: "green", Terjadwal: "blue",
    Pending: "amber", "Menunggu Verifikasi": "amber", Persiapan: "amber", Pendaftaran: "blue", Berlangsung: "red",
    Izin: "blue", Sakit: "amber", Terdaftar: "blue",
    "Tidak Aktif": "gray", "Belum Lunas": "red", Dibatalkan: "gray", Alpa: "red", Kalah: "gray", "Tidak Hadir": "red",
  };
  return `<span class="badge badge-${tone || tones[text] || "gray"}">${esc(text || "-")}</span>`;
}
function options(list, selected, placeholder) {
  const ph = placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : "";
  return ph + list.map(o => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}"${String(v) === String(selected ?? "") ? " selected" : ""}>${esc(t)}</option>`;
  }).join("");
}
function emptyRow(cols, text) {
  return `<tr><td colspan="${cols}"><div class="empty-state">${esc(text)}</div></td></tr>`;
}
function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ---------------------------------------------------------------- ikon */

/** Ikon garis sederhana (SVG 24×24) agar tampil sama di semua perangkat. */
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.5 3.5 5.2"/>',
  report: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 17v-3M12 17v-6M15 17v-2"/>',
  idcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2M15 10h3M15 13h3"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10M10 20v-5h4v5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11v3"/><circle cx="16" cy="13.5" r="1.3"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 4M6.6 6.6C3.8 8.3 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18"/><path d="M8 7h4M8 11h4M8 15h4"/>',
};

function icon(name, cls = "") {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

/** Isi elemen <span data-icon="nama"> di HTML statis. */
function fillIcons(root = document) {
  $$("[data-icon]", root).forEach(el => { el.innerHTML = icon(el.dataset.icon); });
}

/* ------------------------------------------------------------ backends */

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Koneksi ke api.php + database. */
const ServerBackend = {
  async call(action, data = null) {
    const url = new URL(APP.api, location.href);
    url.searchParams.set("action", action);
    const opt = { method: data === null ? "GET" : "POST", credentials: "same-origin", headers: { Accept: "application/json" } };
    if (data instanceof FormData) {
      opt.method = "POST";
      opt.headers["X-Requested-With"] = "GunsTaekwondo";
      opt.body = data;
    } else if (data !== null) {
      opt.headers["Content-Type"] = "application/json";
      opt.headers["X-Requested-With"] = "GunsTaekwondo";
      opt.body = JSON.stringify(data);
    }
    if (location.protocol === "file:") {
      throw new ApiError("Aplikasi dibuka langsung dari file (file://). Jalankan lewat server PHP, misalnya: php -S localhost:8000, lalu buka http://localhost:8000.", 0);
    }
    let res;
    try {
      res = await fetch(url, opt);
    } catch {
      throw new ApiError("Server tidak dapat dihubungi. Periksa koneksi internet.", 0);
    }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new ApiError(ServerBackend.diagnose(res, text), res.status); }
    if (!res.ok || !json.success) throw new ApiError(json.message || "Permintaan gagal.", res.status);
    return json;
  },

  /** Jelaskan respons yang bukan JSON (penyebab umum saat pemasangan). */
  diagnose(res, text) {
    const t = text.trim();
    if (t.startsWith("<?php") || t.includes("require __DIR__")) {
      return "PHP tidak berjalan: api.php dikirim sebagai teks biasa. Server ini (mis. Live Server, GitHub Pages, atau hosting statis) tidak mendukung PHP. Jalankan dengan php -S localhost:8000, XAMPP/Laragon, atau hosting yang mendukung PHP 8.1+.";
    }
    if (res.status === 404) return "api.php tidak ditemukan (404). Pastikan api.php dan folder server/ ikut diunggah ke folder yang sama dengan index.html.";
    if (res.status === 403) return "Akses ke api.php ditolak (403) oleh server. Periksa permission file dan aturan .htaccess di hosting.";
    if (res.status === 405) return "Server menolak permintaan ke api.php (405). Server ini kemungkinan tidak menjalankan PHP.";
    if (res.status >= 500) {
      const m = /(Parse error|Fatal error|syntax error)[^<\n]*/i.exec(t.replace(/<[^>]+>/g, ""));
      return `Terjadi error PHP di server (${res.status})${m ? ": " + m[0].slice(0, 160) : ""}. Pastikan PHP 8.1+ aktif, lalu periksa error log hosting.`;
    }
    return `Respons server tidak dikenali (HTTP ${res.status}). Pastikan api.php dijalankan oleh PHP 8.1+.`;
  },
};

/* --------------------------------------------------------------- store */

const EMPTY_STATE = () => ({
  users: [], dojang: [], schedules: [], scheduleSince: "", tournaments: [], coach_athletes: {}, fees: [],
  attendanceSummary: {}, lastAssessments: {}, athlete_notes: {}, finance: null,
});

/** Koleksi larik di state yang diperbarui per baris lewat `changes`. */
const ROW_COLLECTIONS = ["dojang", "schedules", "tournaments", "fees"];
/** Peta {kunci: nilai} yang digabung per kunci (nilai null = hapus). */
const MAP_COLLECTIONS = ["attendanceSummary", "lastAssessments", "athlete_notes"];

const Store = {
  backend: ServerBackend,
  me: null,
  /** Academy milik pengguna login (null untuk Super Admin). */
  academy: null,
  /** Data Super Admin: {academies, admins}. */
  platform: { academies: [], admins: [] },
  /** Info server dari ping: {loggedIn, needsSetup, setupKey, app, academies}. */
  info: null,
  state: EMPTY_STATE(),
  listeners: [],

  /** Hubungi server. Melempar ApiError bila api.php tidak dapat dihubungi. */
  async ping() {
    this.info = await ServerBackend.call("ping");
    return this.info;
  },
  get isSuper() { return this.me?.role === "Super Admin"; },
  onChange(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach(fn => fn()); },

  apply(result) {
    if (!result) return;
    if (result.state) {
      const s = EMPTY_STATE();
      Object.keys(s).forEach(k => { if (result.state[k] !== undefined && result.state[k] !== null) s[k] = result.state[k]; });
      this.state = s;
    }
    if (result.user) this.me = result.user;
    if (result.academy !== undefined) this.academy = result.academy;
    if (result.platform) this.platform = result.platform;
    if (result.changes) this.applyChanges(result.changes);
  },

  /** Terapkan perubahan per baris dari server ke state lokal. */
  applyChanges(ch) {
    const s = this.state;
    ROW_COLLECTIONS.forEach(name => {
      const c = ch[name];
      if (!c) return;
      if (c.replace) s[name] = c.replace;
      (c.remove || []).forEach(id => { s[name] = s[name].filter(x => x.id !== id); });
      (c.upsert || []).forEach(row => {
        const i = s[name].findIndex(x => x.id === row.id);
        if (i >= 0) s[name][i] = row; else s[name].push(row);
      });
    });
    MAP_COLLECTIONS.forEach(name => {
      if (!ch[name]) return;
      const next = { ...s[name] };
      Object.entries(ch[name]).forEach(([k, v]) => { if (v === null) delete next[k]; else next[k] = v; });
      s[name] = next;
    });
    if (ch.users) s.users = ch.users;
    if (ch.coach_athletes) s.coach_athletes = ch.coach_athletes;
    if (ch.finance) s.finance = ch.finance;
    s.schedules.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  },

  /** Panggil API. `loading` menampilkan overlay; hasil otomatis diterapkan ke state. */
  async call(action, data = null, { loading = true, quiet = false } = {}) {
    if (loading) UI.loading(true);
    try {
      const result = await this.backend.call(action, data);
      this.apply(result);
      if (result.state || result.user || result.changes || result.platform || result.academy) this.emit();
      return result;
    } catch (err) {
      if (err.status === 401 && this.me) App.sessionExpired();
      else if (err.status === 409 && this.me && /diubah oleh pengguna lain/.test(err.message)) this.conflict(err);
      else if (!quiet) UI.toast(err.message, "error", "Gagal");
      throw err;
    } finally {
      if (loading) UI.loading(false);
    }
  },

  /** Data diubah orang lain: beri tahu, lalu muat ulang semuanya. */
  conflict(err) {
    UI.toast(err.message, "warning", "Data berubah");
    Remote.invalidate();
    this.refresh(true).catch(() => {});
  },

  /**
   * Ubah data di server (satu aksi = satu/sedikit baris).
   * Melempar error agar modal bisa menampilkannya; data riwayat yang sedang tampil dimuat ulang.
   */
  async mutate(action, payload, { message = "", loading = false, quiet = true } = {}) {
    const res = await this.call(action, payload, { loading, quiet });
    Remote.invalidate();
    App.render();
    if (message) UI.toast(message, "success");
    return res;
  },

  /** Seperti mutate, untuk tombol di luar modal: error cukup ditampilkan sebagai toast. */
  async run(action, payload, message = "") {
    try {
      return await this.mutate(action, payload, { message, quiet: false });
    } catch {
      return null;
    }
  },

  async refresh(silent = false) {
    return this.call("state", null, { loading: !silent, quiet: silent });
  },

  /* --- query helpers --- */
  user(email) { return this.state.users.find(u => lc(u.email) === lc(email)); },
  userName(email) { const u = this.user(email); return u ? u.name : email || "-"; },
  athletes() { return this.state.users.filter(u => u.role === "Atlet"); },
  coaches() { return this.state.users.filter(u => u.role === "Pelatih"); },
  dojang(id) { return this.state.dojang.find(d => d.id === id); },
  dojangName(id) { const d = this.dojang(id); return d ? d.name : "-"; },
  coachAthleteEmails(coach = this.me && this.me.email) {
    const map = this.state.coach_athletes || {};
    return (map[lc(coach)] || []).map(lc);
  },
  coachesOf(athleteEmail) {
    return Object.entries(this.state.coach_athletes || {})
      .filter(([, list]) => (list || []).map(lc).includes(lc(athleteEmail))).map(([c]) => c);
  },
  myAthletes() {
    const set = this.coachAthleteEmails();
    return this.athletes().filter(a => set.includes(lc(a.email)));
  },
  attendanceRate(email) {
    const s = this.state.attendanceSummary[lc(email)];
    return s && s.total ? Math.round((s.hadir / s.total) * 100) : null;
  },
  tournamentsOf(email) {
    return this.state.tournaments.filter(t => (t.participants || []).some(p => lc(p.email) === lc(email)));
  },
  schedulesFor(user) {
    const list = this.state.schedules;
    if (!user) return list;
    if (user.role === "Pelatih") return list.filter(s => lc(s.coachEmail) === lc(user.email));
    if (user.role === "Atlet") {
      const coaches = this.coachesOf(user.email);
      return list.filter(s => !s.contingentId || s.contingentId === user.contingentId || coaches.includes(lc(s.coachEmail)));
    }
    return list;
  },
  upcoming(list) {
    const t = today();
    return list.filter(s => (s.date || "") >= t && s.status !== "Dibatalkan").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  },
};

/**
 * Data yang dimuat sesuai kebutuhan halaman (riwayat iuran, transaksi, absensi, raport).
 * Remote.get(kunci, pemuat) mengembalikan {data, loading, error}; saat data tiba halaman dirender ulang.
 * Setelah ada perubahan data, semua cache ditandai basi dan dimuat ulang saat dibutuhkan.
 */
const Remote = {
  cache: {},
  get(key, loader) {
    const c = this.cache[key];
    if (c && (!c.stale || c.loading)) return c;
    const entry = { data: c ? c.data : null, loading: true, error: null, stale: false };
    this.cache[key] = entry;
    loader().then(d => {
      if (this.cache[key] !== entry) return;
      entry.data = d;
      entry.loading = false;
      App.render();
    }).catch(e => {
      if (this.cache[key] !== entry) return;
      entry.error = e.message;
      entry.loading = false;
      App.render();
    });
    return entry;
  },
  /** Muat dari API tanpa overlay. */
  load(key, action, params) {
    return this.get(key, () => Store.call(action, params, { loading: false, quiet: true }));
  },
  invalidate() { Object.values(this.cache).forEach(c => { c.stale = true; }); },
  clear() { this.cache = {}; },
};

/** Navigasi halaman untuk hasil berhalaman {page, pages, total}. */
function pager(res, name) {
  if (!res || res.pages <= 1) return res && res.total ? `<div class="pager"><small class="muted">${res.total} data</small></div>` : "";
  return `<div class="pager">
    <small class="muted">${res.total} data • Halaman ${res.page} dari ${res.pages}</small>
    <div><button type="button" class="btn btn-secondary btn-small" data-pager="${name}" data-to="${res.page - 1}" ${res.page <= 1 ? "disabled" : ""}>‹ Sebelumnya</button>
    <button type="button" class="btn btn-secondary btn-small" data-pager="${name}" data-to="${res.page + 1}" ${res.page >= res.pages ? "disabled" : ""}>Berikutnya ›</button></div>
  </div>`;
}

function bindPager(root, name, onPage) {
  $$(`[data-pager="${name}"]`, root).forEach(b => (b.onclick = () => onPage(Number(b.dataset.to))));
}

/** Isi tabel saat data remote belum tersedia; null bila data siap ditampilkan. */
function remoteRows(entry, cols, empty) {
  if (entry.error && !entry.data) return emptyRow(cols, entry.error);
  if (!entry.data) return `<tr><td colspan="${cols}"><div class="empty-state"><span class="mini-spinner"></span> Memuat data...</div></td></tr>`;
  if (!entry.data.items.length) return emptyRow(cols, empty);
  return null;
}

/* ------------------------------------------------------------------ UI */

const UI = {
  loadingCount: 0,
  loading(on, title = "Memproses data", text = "Mohon tunggu sebentar...") {
    this.loadingCount = Math.max(0, this.loadingCount + (on ? 1 : -1));
    const el = $("#gtLoader");
    if (!el) return;
    $("#gtLoaderTitle").textContent = title;
    $("#gtLoaderText").textContent = text;
    clearTimeout(this._lt);
    if (this.loadingCount > 0) this._lt = setTimeout(() => el.classList.remove("hidden"), 150);
    else el.classList.add("hidden");
  },

  toast(message, type = "info", title) {
    const box = $("#gtToastContainer");
    const t = document.createElement("div");
    t.className = `gt-toast gt-toast-${type}`;
    const icon = { success: "✓", error: "✕", warning: "!", info: "i" }[type] || "i";
    const defaults = { success: "Berhasil", error: "Gagal", warning: "Perhatian", info: "Informasi" };
    t.innerHTML = `<span class="gt-toast-icon">${icon}</span><div><strong>${esc(title || defaults[type])}</strong><p>${esc(message)}</p></div><button type="button" aria-label="Tutup">×</button>`;
    const close = () => { t.classList.add("leaving"); setTimeout(() => t.remove(), 250); };
    t.querySelector("button").onclick = close;
    box.appendChild(t);
    setTimeout(close, type === "error" ? 6000 : 3800);
  },

  confirm(message, { title = "Konfirmasi", ok = "Lanjutkan", danger = true } = {}) {
    return new Promise(resolve => {
      const el = $("#gtConfirm");
      $("#gtConfirmTitle").textContent = title;
      $("#gtConfirmMessage").textContent = message;
      const okBtn = $("#gtConfirmOk");
      okBtn.textContent = ok;
      okBtn.classList.toggle("safe", !danger);
      el.classList.remove("hidden");
      const done = v => { el.classList.add("hidden"); okBtn.onclick = cancel.onclick = null; document.removeEventListener("keydown", key); resolve(v); };
      const cancel = $("#gtConfirmCancel");
      const key = e => { if (e.key === "Escape") done(false); };
      okBtn.onclick = () => done(true);
      cancel.onclick = () => done(false);
      document.addEventListener("keydown", key);
      okBtn.focus();
    });
  },

  /**
   * Modal generik.
   *   UI.modal({ title, subtitle, body, submit: "Simpan", wide, onSubmit(form, data) → false untuk tetap terbuka })
   */
  modal({ title, subtitle = "", body, submit = "Simpan", cancel = "Batal", wide = false, onSubmit, onOpen }) {
    const root = $("#modalRoot");
    const wrap = document.createElement("div");
    wrap.className = "modal";
    wrap.innerHTML = `
      <div class="modal-box${wide ? " modal-wide" : ""}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div><h2>${esc(title)}</h2>${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : ""}</div>
          <button class="close" type="button" aria-label="Tutup">&times;</button>
        </div>
        <form novalidate>
          <div class="modal-body">${body}</div>
          <div class="form-error hidden"></div>
          <div class="modal-actions">
            ${cancel ? `<button type="button" class="btn btn-secondary" data-close>${esc(cancel)}</button>` : ""}
            ${submit ? `<button type="submit" class="btn btn-primary">${esc(submit)}</button>` : ""}
          </div>
        </form>
      </div>`;
    const form = $("form", wrap);
    const close = () => { wrap.classList.add("leaving"); setTimeout(() => wrap.remove(), 180); document.removeEventListener("keydown", key); };
    const key = e => { if (e.key === "Escape" && root.lastElementChild === wrap) close(); };
    $$("[data-close], .close", wrap).forEach(b => (b.onclick = close));
    wrap.addEventListener("mousedown", e => { if (e.target === wrap) close(); });
    document.addEventListener("keydown", key);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const err = $(".form-error", wrap);
      err.classList.add("hidden");
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (!onSubmit) return close();
      const btn = $("button[type=submit]", form);
      btn.disabled = true;
      try {
        const res = await onSubmit(form, UI.formData(form));
        if (res !== false) close();
      } catch (ex) {
        err.textContent = ex.message || "Terjadi kesalahan.";
        err.classList.remove("hidden");
      } finally {
        btn.disabled = false;
      }
    });
    root.appendChild(wrap);
    const first = $("input:not([type=hidden]):not([disabled]), select, textarea", form);
    if (first) setTimeout(() => first.focus(), 60);
    if (onOpen) onOpen(form, wrap);
    return { close, form, el: wrap };
  },

  formData(form) {
    const out = {};
    $$("[name]", form).forEach(el => {
      if (el.type === "file") out[el.name] = el.files[0] || null;
      else if (el.type === "checkbox") (out[el.name] = out[el.name] || []), el.checked && out[el.name].push(el.value);
      else out[el.name] = typeof el.value === "string" ? el.value.trim() : el.value;
    });
    return out;
  },

  field(label, input, hint = "") {
    return `<div class="form-group"><label>${esc(label)}</label>${input}${hint ? `<small class="hint">${esc(hint)}</small>` : ""}</div>`;
  },

  password(name, { placeholder = "", required = false, autocomplete = "new-password", minlength = 6 } = {}) {
    return `<div class="password-field"><input name="${name}" type="password" placeholder="${esc(placeholder)}" autocomplete="${autocomplete}" ${minlength ? `minlength="${minlength}"` : ""} ${required ? "required" : ""}><button type="button" class="password-toggle" aria-label="Tampilkan password" onclick="UI.togglePassword(this)">${icon("eye")}</button></div>`;
  },

  togglePassword(btn) {
    const input = btn.previousElementSibling;
    input.type = input.type === "password" ? "text" : "password";
    btn.innerHTML = icon(input.type === "password" ? "eye" : "eyeOff");
  },

  downloadCSV(filename, rows) {
    const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

/* Registri halaman. Setiap file di assets/js/pages/ mendaftarkan halamannya di sini:
   Pages.nama = { roles: [...], title: role => "...", render(root) { ... } } */
const Pages = {};

/** Kartu statistik kecil yang dipakai di banyak halaman. */
function statCard(label, value, { note = "", go = "", tone = "" } = {}) {
  const attrs = go ? ` role="button" tabindex="0" data-go="${esc(go)}"` : "";
  return `<div class="card stat-card${go ? " clickable" : ""}${tone ? " tone-" + tone : ""}"${attrs}>
    <small>${esc(label)}</small><h3>${value}</h3>${note ? `<div class="stat-note">${note}</div>` : ""}</div>`;
}

/** Kerangka tabel dengan judul & tombol aksi. */
function tableCard({ title, subtitle = "", actions = "", filters = "", head, body, id = "" }) {
  return `<div class="card table-card"${id ? ` id="${id}"` : ""}>
    <div class="table-header"><div><div class="section-title">${esc(title)}</div>${subtitle ? `<small class="muted">${esc(subtitle)}</small>` : ""}</div><div class="table-actions">${actions}</div></div>
    ${filters ? `<div class="filter-box">${filters}</div>` : ""}
    <div class="table-wrapper"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
  </div>`;
}
fillIcons(); // ikon pada HTML statis (skrip dimuat di akhir <body>)
