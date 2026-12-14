/* =========================================================
   Gun's Taekwondo — inti aplikasi
   Utilitas, penyimpanan data (server / demo lokal), dan komponen UI.
   ========================================================= */
"use strict";

const APP = {
  name: "Gun's Taekwondo",
  short: "GUN'S TAEKWONDO",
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

/* ------------------------------------------------------------ backends */

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Backend produksi: api.php + database. */
const ServerBackend = {
  mode: "server",
  async call(action, data = null) {
    const url = new URL(APP.api, location.href);
    url.searchParams.set("action", action);
    const opt = { method: data === null ? "GET" : "POST", credentials: "same-origin", headers: { Accept: "application/json" } };
    if (data instanceof FormData) {
      opt.method = "POST";
      opt.body = data;
    } else if (data !== null) {
      opt.headers["Content-Type"] = "application/json";
      opt.headers["X-Requested-With"] = "GunsTaekwondo";
      opt.body = JSON.stringify(data);
    }
    let res;
    try {
      res = await fetch(url, opt);
    } catch {
      throw new ApiError("Server tidak dapat dihubungi. Periksa koneksi internet.", 0);
    }
    let json;
    try { json = await res.json(); } catch { throw new ApiError("Respons server bukan JSON. Periksa api.php dan config.php.", res.status); }
    if (!res.ok || !json.success) throw new ApiError(json.message || "Permintaan gagal.", res.status);
    return json;
  },
};

/**
 * Backend demo: berjalan sepenuhnya di browser (localStorage).
 * Dipakai otomatis bila api.php tidak tersedia, misalnya saat file dibuka langsung
 * atau di-hosting statis. Cocok untuk mencoba aplikasi, bukan untuk produksi.
 */
const LocalBackend = {
  mode: "demo",
  key: "gt_demo_db_v1",
  load() {
    try {
      const db = JSON.parse(localStorage.getItem(this.key));
      if (db && db.users) return db;
    } catch { /* abaikan, buat ulang */ }
    return this.seed();
  },
  seed() {
    const now = new Date().toISOString();
    const db = {
      users: [
        { email: "admin@guns-taekwondo.com", password: "admin123", name: "Administrator", role: "Admin", phone: "-", belt: "-", contingentId: "", status: "Aktif", createdAt: now },
        { email: "pelatih@guns-taekwondo.com", password: "pelatih123", name: "Coach Gun", role: "Pelatih", phone: "081200000001", belt: "-", contingentId: "contingent-1", status: "Aktif", createdAt: now },
        { email: "atlet@guns-taekwondo.com", password: "atlet123", name: "Andi Saputra", role: "Atlet", phone: "081200000002", belt: "Merah", contingentId: "contingent-1", status: "Aktif", height: "168", weight: "58", createdAt: now },
      ],
      dojang: [{ id: "contingent-1", name: "Gun's Taekwondo", region: "Tangerang Selatan", description: "Dojang utama" }],
      schedules: [], tournaments: [], fees: [], transactions: [], attendance: [], assessments: [],
      coach_athletes: { "pelatih@guns-taekwondo.com": ["atlet@guns-taekwondo.com"] },
      athlete_notes: {},
      session: null,
    };
    this.persist(db);
    return db;
  },
  persist(db) { localStorage.setItem(this.key, JSON.stringify(db)); },
  publicUser(u) { const { password, ...rest } = u; return rest; },
  state(db) {
    const { users, session, ...rest } = db;
    return { users: users.map(u => this.publicUser(u)), ...JSON.parse(JSON.stringify(rest)) };
  },
  find(db, login) {
    login = lc(login);
    if (login.includes("@")) return db.users.find(u => lc(u.email) === login);
    const hits = db.users.filter(u => lc(u.email).split("@")[0] === login);
    return hits.length === 1 ? hits[0] : null;
  },
  async call(action, data = null) {
    await new Promise(r => setTimeout(r, 120));
    const db = this.load();
    const me = db.session ? db.users.find(u => lc(u.email) === lc(db.session)) : null;
    const done = (extra = {}) => { this.persist(db); return { success: true, ...extra }; };
    const need = () => { if (!me) throw new ApiError("Sesi berakhir. Silakan login kembali.", 401); return me; };
    const m = /^save_([a-z_]+)$/.exec(action);
    if (m && m[1] in db && m[1] !== "users") {
      need();
      db[m[1]] = data.data;
      if (m[1] === "fees") this.syncFeeTx(db);
      return done({ state: this.state(db) });
    }
    switch (action) {
      case "ping": return { success: true, loggedIn: !!me };
      case "state": need(); return { success: true, user: this.publicUser(me), state: this.state(db) };
      case "login": {
        const u = this.find(db, data.email);
        if (!u || u.password !== data.password) throw new ApiError("Email/username atau password salah.", 401);
        if (u.status === "Tidak Aktif") throw new ApiError("Akun Anda dinonaktifkan. Hubungi Admin.", 403);
        db.session = u.email;
        return done({ user: this.publicUser(u), state: this.state(db) });
      }
      case "logout": db.session = null; return done();
      case "register": {
        if (db.users.some(u => lc(u.email) === lc(data.email))) throw new ApiError("Email sudah terdaftar.", 409);
        db.users.push({ ...data, email: lc(data.email), status: "Pending", belt: data.role === "Atlet" ? "Putih" : "-", contingentId: "", createdAt: new Date().toISOString() });
        return done({ message: "Pendaftaran berhasil. Silakan login." });
      }
      case "find_account": {
        const digits = s => String(s || "").replace(/\D/g, "");
        const u = db.users.find(x => lc(x.name) === lc(data.name) && digits(x.phone) && digits(x.phone) === digits(data.phone));
        if (!u) throw new ApiError("Data nama dan nomor telepon tidak cocok dengan akun mana pun.", 404);
        const [l, d] = u.email.split("@");
        return { success: true, user: { email: l.slice(0, Math.max(1, Math.min(3, Math.floor(l.length / 3)))) + "***@" + d } };
      }
      case "reset_password": {
        const digits = s => String(s || "").replace(/\D/g, "");
        const u = db.users.find(x => lc(x.email) === lc(data.email));
        if (!u || !digits(data.phone) || digits(u.phone) !== digits(data.phone)) throw new ApiError("Email dan nomor telepon tidak cocok.", 404);
        u.password = data.password;
        return done({ message: "Password berhasil diubah. Silakan login." });
      }
      case "save_profile": {
        need();
        const sensitive = data.newPassword || lc(data.email) !== lc(me.email);
        if (sensitive && data.currentPassword !== me.password) throw new ApiError("Password saat ini salah.", 403);
        if (lc(data.email) !== lc(me.email)) {
          if (db.users.some(u => lc(u.email) === lc(data.email))) throw new ApiError("Email sudah dipakai akun lain.", 409);
          this.renameEmail(db, me.email, lc(data.email));
          me.email = lc(data.email);
          db.session = me.email;
        }
        ["name", "phone", "belt", "contingentId", "height", "weight"].forEach(k => { if (k in data) me[k] = data[k]; });
        if (data.newPassword) me.password = data.newPassword;
        return done({ user: this.publicUser(me), state: this.state(db), message: "Profil berhasil diperbarui." });
      }
      case "save_member": {
        need();
        const u = data.user;
        if (!data.originalEmail) {
          if (db.users.some(x => lc(x.email) === lc(u.email))) throw new ApiError("Email sudah terdaftar.", 409);
          db.users.push({ ...u, email: lc(u.email), password: data.password, createdAt: new Date().toISOString() });
        } else {
          const ex = db.users.find(x => lc(x.email) === lc(data.originalEmail));
          if (!ex) throw new ApiError("Member tidak ditemukan.", 404);
          Object.assign(ex, u, { email: ex.email });
        }
        return done({ state: this.state(db), message: "Data member tersimpan." });
      }
      case "delete_user": {
        need();
        if (lc(data.email) === lc(me.email)) throw new ApiError("Anda tidak dapat menghapus akun sendiri.", 422);
        db.users = db.users.filter(u => lc(u.email) !== lc(data.email));
        delete db.coach_athletes[lc(data.email)];
        Object.keys(db.coach_athletes).forEach(k => { db.coach_athletes[k] = db.coach_athletes[k].filter(e => lc(e) !== lc(data.email)); });
        return done({ state: this.state(db), message: "Akun berhasil dihapus." });
      }
      case "admin_reset_password": {
        need();
        const u = db.users.find(x => lc(x.email) === lc(data.email));
        if (!u) throw new ApiError("Akun tidak ditemukan.", 404);
        u.password = data.password;
        return done({ message: "Password berhasil direset." });
      }
      case "upload_proof": {
        const file = data.get("file");
        if (file.size > 1024 * 1024) throw new ApiError("Mode demo: ukuran file maksimal 1 MB.", 413);
        const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
        return { success: true, path: url };
      }
    }
    throw new ApiError("Aksi tidak dikenal.", 404);
  },
  syncFeeTx(db) {
    db.fees.filter(f => f.status === "Lunas").forEach(f => {
      if (db.transactions.some(t => t.feeId === f.id)) return;
      const u = db.users.find(x => lc(x.email) === lc(f.memberEmail));
      db.transactions.push({ id: uid(), date: f.date || today(), type: "Pemasukan", category: "Iuran Member",
        description: `Iuran ${f.period} - ${u ? u.name : f.memberEmail}`, amount: Number(f.amount) || 0, memberEmail: f.memberEmail, feeId: f.id });
    });
  },
  renameEmail(db, oldE, newE) {
    const walk = v => {
      if (Array.isArray(v)) return v.map(x => (typeof x === "string" && lc(x) === lc(oldE) ? newE : walk(x)));
      if (v && typeof v === "object") {
        const o = {};
        Object.entries(v).forEach(([k, x]) => {
          const key = lc(k) === lc(oldE) ? newE : k;
          o[key] = typeof x === "string" && lc(x) === lc(oldE) && /email/i.test(k) ? newE : walk(x);
        });
        return o;
      }
      return v;
    };
    ["schedules", "fees", "transactions", "attendance", "assessments", "tournaments", "coach_athletes", "athlete_notes"]
      .forEach(k => { db[k] = walk(db[k]); });
  },
};

/* --------------------------------------------------------------- store */

const EMPTY_STATE = () => ({
  users: [], dojang: [], schedules: [], tournaments: [], coach_athletes: {}, fees: [],
  transactions: [], attendance: [], assessments: [], athlete_notes: {},
});

const Store = {
  backend: ServerBackend,
  me: null,
  state: EMPTY_STATE(),
  listeners: [],
  get demo() { return this.backend.mode === "demo"; },

  /** Pilih backend: server bila api.php menjawab, selain itu mode demo. Mengembalikan apakah ada sesi aktif. */
  async detect() {
    try {
      const res = await ServerBackend.call("ping");
      this.backend = ServerBackend;
      return res.loggedIn === true;
    } catch {
      this.backend = LocalBackend;
      return !!LocalBackend.load().session;
    }
  },
  onChange(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach(fn => fn()); },

  apply(result) {
    if (result && result.state) {
      const s = EMPTY_STATE();
      Object.keys(s).forEach(k => {
        const v = result.state[k];
        if (Array.isArray(s[k]) ? Array.isArray(v) : v && typeof v === "object" && !Array.isArray(v)) s[k] = v;
      });
      this.state = s;
    }
    if (result && result.user) this.me = result.user;
  },

  /** Panggil API. `loading` menampilkan overlay; hasil state otomatis diterapkan. */
  async call(action, data = null, { loading = true, quiet = false } = {}) {
    if (loading) UI.loading(true);
    try {
      const result = await this.backend.call(action, data);
      this.apply(result);
      if (result.state || result.user) this.emit();
      return result;
    } catch (err) {
      if (err.status === 401 && this.me) {
        App.sessionExpired();
      } else if (!quiet) {
        UI.toast(err.message, "error", "Gagal");
      }
      throw err;
    } finally {
      if (loading) UI.loading(false);
    }
  },

  /** Simpan satu koleksi. Bila gagal, muat ulang data dari server. */
  async save(collection, message) {
    try {
      await this.call("save_" + collection, { data: this.state[collection] }, { loading: false });
      if (message) UI.toast(message, "success");
      return true;
    } catch {
      this.refresh(true).catch(() => {});
      return false;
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
    return (map[lc(coach)] || map[coach] || []).map(lc);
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
    const rec = this.state.attendance.filter(r => lc(r.athleteEmail) === lc(email) && APP.attendanceStatus.includes(r.status));
    if (!rec.length) return null;
    return Math.round(rec.filter(r => r.status === "Hadir").length / rec.length * 100);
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
    return `<div class="password-field"><input name="${name}" type="password" placeholder="${esc(placeholder)}" autocomplete="${autocomplete}" ${minlength ? `minlength="${minlength}"` : ""} ${required ? "required" : ""}><button type="button" class="password-toggle" aria-label="Tampilkan password" onclick="UI.togglePassword(this)">◉</button></div>`;
  },

  togglePassword(btn) {
    const input = btn.previousElementSibling;
    input.type = input.type === "password" ? "text" : "password";
    btn.textContent = input.type === "password" ? "◉" : "◎";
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
