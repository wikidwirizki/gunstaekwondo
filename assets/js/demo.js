/* =========================================================
   Gun's Taekwondo — backend demo (localStorage)
   Dipakai otomatis bila api.php tidak tersedia, misalnya saat file dibuka langsung
   atau di-hosting statis. Meniru aksi api.php (format `changes`, paging, versi)
   agar halaman berjalan sama persis. Cocok untuk mencoba, bukan untuk produksi.
   ========================================================= */
"use strict";

const LocalBackend = (() => {
  const KEY = "gt_demo_db_v2";
  const ASPECT_W = Object.fromEntries(APP.aspects.map(([k, , w]) => [k, w]));

  /* Spesifikasi kolom per entitas: [tipe, opsi]. Sama dengan entities() di server/db.php. */
  const aspects = Object.fromEntries(APP.aspects.map(([k]) => [k, ["int", { min: 0, max: 100, def: 0 }]]));
  const SPEC = {
    dojang: { name: ["str", { req: 1 }], region: ["str"], description: ["str"] },
    schedules: {
      type: ["enum", { list: APP.scheduleTypes }], date: ["date", { req: 1 }], time: ["str", { req: 1 }],
      coachEmail: ["email", { req: 1 }], className: ["str", { def: "Semua Member" }], contingentId: ["str"],
      status: ["enum", { list: APP.scheduleStatus }],
    },
    tournaments: {
      name: ["str", { req: 1 }], date: ["date", { req: 1 }], location: ["str"],
      status: ["enum", { list: APP.tournamentStatus }], description: ["str"],
    },
    participants: {
      tournamentId: ["str", { req: 1 }], email: ["email", { req: 1 }], category: ["str", { req: 1 }],
      status: ["enum", { list: APP.participantStatus }],
    },
    fees: {
      memberEmail: ["email", { req: 1 }], period: ["str", { req: 1 }], amount: ["int", { req: 1, min: 0 }],
      dueDate: ["date"], date: ["date"], status: ["enum", { list: APP.feeStatus }], paymentMethod: ["str"],
      proof: ["str"], submittedAt: ["str"], verifiedBy: ["str"],
    },
    transactions: {
      date: ["date", { req: 1 }], type: ["enum", { list: ["Pemasukan", "Pengeluaran"] }],
      category: ["enum", { list: APP.txCategories, def: "Lainnya" }], description: ["str", { req: 1 }],
      amount: ["int", { req: 1, min: 1 }], memberEmail: ["str"], feeId: ["nstr"],
    },
    attendance: {
      scheduleId: ["str", { req: 1 }], athleteEmail: ["email", { req: 1 }], date: ["date", { req: 1 }],
      status: ["enum", { list: APP.attendanceStatus }], updatedBy: ["str"],
    },
    assessments: {
      athleteEmail: ["email", { req: 1 }], period: ["enum", { list: APP.periods }], date: ["date", { req: 1 }],
      ...aspects, finalScore: ["int", { def: 0 }], notes: ["str", { req: 1 }], recommendation: ["str"],
      coachName: ["str"], coachEmail: ["str"],
    },
    notes: { category: ["str"], target: ["str"], note: ["str"], by: ["str"] },
  };

  const err = (msg, status = 422) => { throw new ApiError(msg, status); };
  const nowIso = () => new Date().toISOString();
  const newId = p => p + uid();
  const clone = v => JSON.parse(JSON.stringify(v));

  /** Validasi input → baris (kunci JSON). partial: hanya kunci yang dikirim. */
  function fieldsIn(entity, input, partial = false) {
    const out = {};
    Object.entries(SPEC[entity]).forEach(([key, [type, opt = {}]]) => {
      if (!(key in input)) {
        if (partial) return;
        if (opt.req) err(`Kolom ${key} wajib diisi.`);
        out[key] = type === "int" ? opt.def || 0 : type === "enum" ? opt.def || opt.list[0] : type === "nstr" ? null : opt.def || "";
        return;
      }
      let s = String(input[key] ?? "").trim();
      if (type === "int") {
        if (s === "" || isNaN(Number(s))) { if (opt.req) err(`${key} harus berupa angka.`); s = opt.def || 0; }
        const n = Math.round(Number(s));
        if ((opt.min !== undefined && n < opt.min) || (opt.max !== undefined && n > opt.max)) err(`Nilai ${key} di luar batas.`);
        out[key] = n;
      } else if (type === "date") {
        if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) err(`Format tanggal ${key} tidak valid.`);
        if (!s && opt.req) err(`Tanggal ${key} wajib diisi.`);
        out[key] = s;
      } else if (type === "email") {
        s = s.toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) err(`Email pada ${key} tidak valid.`);
        out[key] = s;
      } else if (type === "enum") {
        if (!s && opt.def) s = opt.def;
        if (!opt.list.includes(s)) err(`Nilai ${key} tidak valid.`);
        out[key] = s;
      } else {
        if (!s && opt.req) err(`Kolom ${key} wajib diisi.`);
        out[key] = type === "nstr" && !s ? null : s || opt.def || "";
      }
    });
    return out;
  }

  /* ---------------------------------------------------------- database */

  function seed() {
    const now = nowIso();
    const db = {
      users: [
        { email: "admin@guns-taekwondo.com", password: "admin123", name: "Administrator", role: "Admin", phone: "-", belt: "-", contingentId: "", status: "Aktif", createdAt: now },
        { email: "pelatih@guns-taekwondo.com", password: "pelatih123", name: "Coach Gun", role: "Pelatih", phone: "081200000001", belt: "-", contingentId: "contingent-1", status: "Aktif", createdAt: now },
        { email: "atlet@guns-taekwondo.com", password: "atlet123", name: "Andi Saputra", role: "Atlet", phone: "081200000002", belt: "Merah", contingentId: "contingent-1", status: "Aktif", height: "168", weight: "58", createdAt: now },
      ],
      dojang: [{ id: "contingent-1", name: "Gun's Taekwondo", region: "Tangerang Selatan", description: "Dojang utama", version: 1 }],
      schedules: [], tournaments: [], participants: [], fees: [], transactions: [], attendance: [], assessments: [], notes: [],
      coach_athletes: [{ coach: "pelatih@guns-taekwondo.com", athlete: "atlet@guns-taekwondo.com" }],
      session: null,
    };
    persist(db);
    return db;
  }
  function load() {
    try {
      const db = JSON.parse(localStorage.getItem(KEY));
      if (db && db.users) return db;
    } catch { /* buat ulang */ }
    return seed();
  }
  function persist(db) {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      err("Penyimpanan browser penuh. Hapus beberapa bukti bayar atau data lama.", 507);
    }
  }

  const find = (db, t, id) => db[t].find(r => r.id === id);
  function insert(db, t, row, id) {
    const r = { id: id || newId(t.slice(0, 3) + "-"), ...row, version: 1, updatedAt: nowIso() };
    db[t].push(r);
    return r;
  }
  function update(db, t, id, cols, version) {
    const r = find(db, t, id);
    if (!r) err("Data tidak ditemukan. Mungkin sudah dihapus.", 404);
    if (version !== null && version !== undefined && Number(version) !== r.version) conflict();
    Object.assign(r, cols, { version: r.version + 1, updatedAt: nowIso() });
    return r;
  }
  function remove(db, t, id, version) {
    const r = find(db, t, id);
    if (!r) err("Data tidak ditemukan. Mungkin sudah dihapus.", 404);
    if (version !== null && version !== undefined && Number(version) !== r.version) conflict();
    db[t] = db[t].filter(x => x.id !== id);
  }
  function conflict() { err("Data ini baru saja diubah oleh pengguna lain. Data terbaru sudah dimuat, silakan ulangi.", 409); }
  const ver = b => (b.version === undefined || b.version === null || b.version === "" ? null : Number(b.version));

  function paged(rows, page, per) {
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / per));
    page = Math.max(1, Math.min(Number(page) || 1, pages));
    return { items: clone(rows.slice((page - 1) * per, page * per)), total, page, pages, perPage: per };
  }

  /* ------------------------------------------------------------- scope */

  const publicUser = u => { const { password, ...rest } = u; return clone(rest); };
  const userOf = (db, email) => db.users.find(u => lc(u.email) === lc(email));
  const coachAthletes = (db, coach) => db.coach_athletes.filter(r => r.coach === lc(coach)).map(r => r.athlete);
  const coachesOf = (db, a) => db.coach_athletes.filter(r => r.athlete === lc(a)).map(r => r.coach);
  const scopeOf = (db, me) => (me.role === "Admin" ? null : me.role === "Pelatih" ? coachAthletes(db, me.email) : [lc(me.email)]);
  const inScope = (scope, email) => scope === null || scope.includes(lc(email));
  const canManage = (db, me, email) => me.role === "Admin" || (me.role === "Pelatih" && coachAthletes(db, me.email).includes(lc(email)));
  const needAccess = (db, me, email) => { if (!inScope(scopeOf(db, me), email)) err("Akses ditolak untuk atlet ini.", 403); };
  const needManage = (db, me, email) => { if (!canManage(db, me, email)) err("Anda hanya dapat mengelola atlet binaan Anda.", 403); };
  const needStaff = me => { if (me.role === "Atlet") err("Akses ditolak.", 403); };
  const needAdmin = me => { if (me.role !== "Admin") err("Hanya Admin yang dapat melakukan ini.", 403); };
  const needAthlete = (db, email) => { const u = userOf(db, email); if (!u || u.role !== "Atlet") err("Atlet tidak ditemukan.", 404); return u; };

  function caMap(db, rows = db.coach_athletes) {
    const map = {};
    rows.forEach(r => { (map[r.coach] = map[r.coach] || []).push(r.athlete); });
    return map;
  }
  function summary(db, emails) {
    const out = {};
    (emails || []).forEach(e => { out[lc(e)] = { total: 0, hadir: 0 }; });
    db.attendance.forEach(r => {
      if (emails && !emails.map(lc).includes(r.athleteEmail)) return;
      const s = (out[r.athleteEmail] = out[r.athleteEmail] || { total: 0, hadir: 0 });
      s.total++;
      if (r.status === "Hadir") s.hadir++;
    });
    return out;
  }
  function lastAssessments(db, scope) {
    const out = {};
    db.assessments.forEach(a => {
      if (!inScope(scope, a.athleteEmail)) return;
      const cur = out[a.athleteEmail];
      if (!cur || a.date > cur.date) out[a.athleteEmail] = { id: a.id, period: a.period, date: a.date, finalScore: a.finalScore };
    });
    return out;
  }
  function notesFor(db, scope) {
    const out = {};
    db.notes.filter(n => inScope(scope, n.id)).forEach(n => { out[n.id] = clone(n); });
    return out;
  }
  function finance(db) {
    const sum = type => db.transactions.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
    const open = db.fees.filter(f => f.status !== "Lunas");
    return { income: sum("Pemasukan"), expense: sum("Pengeluaran"), unpaidCount: open.length, unpaidAmount: open.reduce((s, f) => s + f.amount, 0) };
  }
  const byDateTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);

  function state(db, me) {
    const email = lc(me.email);
    const scope = scopeOf(db, me);
    let users = db.users.map(publicUser);
    if (me.role === "Atlet") {
      users = users.filter(u => u.email === email || u.role !== "Atlet")
        .map(u => (u.email === email ? u : { email: u.email, name: u.name, role: u.role, contingentId: u.contingentId }));
    }
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const parts = db.participants.filter(p => me.role !== "Atlet" || p.email === email);
    const s = {
      users,
      dojang: clone(db.dojang).sort((a, b) => a.name.localeCompare(b.name)),
      schedules: clone(db.schedules.filter(x => x.date >= since)).sort(byDateTime),
      scheduleSince: since,
      tournaments: clone(db.tournaments).sort((a, b) => b.date.localeCompare(a.date))
        .map(t => ({ ...t, participants: clone(parts.filter(p => p.tournamentId === t.id)) })),
      coach_athletes: caMap(db, me.role === "Atlet" ? db.coach_athletes.filter(r => r.athlete === email) : db.coach_athletes),
      fees: clone(db.fees.filter(f => f.status !== "Lunas" && inScope(scope, f.memberEmail))).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      attendanceSummary: summary(db, scope),
      lastAssessments: lastAssessments(db, scope),
      athlete_notes: notesFor(db, scope),
    };
    if (me.role === "Admin") s.finance = finance(db);
    return s;
  }

  /** Kumpulan perubahan, format sama dengan kelas Changes di server/actions.php. */
  class Changes {
    constructor(db) { this.db = db; this.data = {}; }
    upsert(col, row) { ((this.data[col] = this.data[col] || {}).upsert = this.data[col].upsert || []).push(clone(row)); return this; }
    remove(col, id) { ((this.data[col] = this.data[col] || {}).remove = this.data[col].remove || []).push(id); return this; }
    fee(row) { return row.status === "Lunas" ? this.remove("fees", row.id) : this.upsert("fees", row); }
    set(k, v) { this.data[k] = v; return this; }
    summary(emails) { this.data.attendanceSummary = { ...(this.data.attendanceSummary || {}), ...summary(this.db, emails) }; return this; }
    out(me, extra = {}) {
      if (me.role === "Admin" && ["fees", "transactions"].some(k => k in this.data)) this.data.finance = finance(this.db);
      if (me.role !== "Admin") delete this.data.transactions;
      return { changes: this.data, ...extra };
    }
  }

  function tournamentOut(db, id) {
    return { ...clone(find(db, "tournaments", id)), participants: clone(db.participants.filter(p => p.tournamentId === id)) };
  }
  function ensureFeeTx(db, fee, c) {
    if (fee.status !== "Lunas" || db.transactions.some(t => t.feeId === fee.id)) return;
    const u = userOf(db, fee.memberEmail);
    c.upsert("transactions", insert(db, "transactions", {
      date: fee.date || today(), type: "Pemasukan", category: "Iuran Member",
      description: `Iuran ${fee.period} - ${u ? u.name : fee.memberEmail}`, amount: fee.amount, memberEmail: fee.memberEmail, feeId: fee.id,
    }, newId("tx-")));
  }
  function removeFeeTx(db, feeId, c) {
    const t = db.transactions.find(x => x.feeId === feeId);
    if (!t) return;
    db.transactions = db.transactions.filter(x => x !== t);
    c.remove("transactions", t.id);
  }
  const str = (b, k) => String(b[k] ?? "").trim();

  /* -------------------------------------------------------- data actions */

  const actions = {
    dojang_save(db, me, b) {
      needAdmin(me);
      const cols = fieldsIn("dojang", b);
      const id = str(b, "id");
      if (db.dojang.some(d => lc(d.name) === lc(cols.name) && d.id !== id)) err("Nama dojang sudah dipakai.", 409);
      const row = id ? update(db, "dojang", id, cols, ver(b)) : insert(db, "dojang", cols, newId("dojang-"));
      return new Changes(db).upsert("dojang", row).out(me);
    },
    dojang_delete(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      remove(db, "dojang", id, ver(b));
      db.users.forEach(u => { if (u.contingentId === id) u.contingentId = ""; });
      db.schedules.forEach(s => { if (s.contingentId === id) s.contingentId = ""; });
      return new Changes(db).remove("dojang", id).set("users", db.users.map(publicUser)).out(me);
    },
    schedule_save(db, me, b) {
      needStaff(me);
      if (me.role === "Pelatih") b = { ...b, coachEmail: lc(me.email) };
      const cols = fieldsIn("schedules", b);
      const coach = userOf(db, cols.coachEmail);
      if (!coach || coach.role !== "Pelatih") err("Pelatih tidak ditemukan.");
      const id = str(b, "id");
      const c = new Changes(db);
      if (id) {
        const old = find(db, "schedules", id) || err("Jadwal tidak ditemukan.", 404);
        if (me.role === "Pelatih" && old.coachEmail !== lc(me.email)) err("Anda hanya dapat mengubah jadwal Anda sendiri.", 403);
        c.upsert("schedules", update(db, "schedules", id, cols, ver(b)));
      } else {
        const weeks = Math.max(1, Math.min(26, Number(b.repeatWeeks) || 1));
        const start = parseDate(cols.date);
        for (let i = 0; i < weeks; i++) {
          const d = new Date(start.getTime() + i * 7 * 86400000);
          const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          c.upsert("schedules", insert(db, "schedules", { ...cols, date }, newId("sch-")));
        }
      }
      return c.out(me);
    },
    schedule_delete(db, me, b) {
      needStaff(me);
      const id = str(b, "id");
      const old = find(db, "schedules", id) || err("Jadwal tidak ditemukan.", 404);
      if (me.role === "Pelatih" && old.coachEmail !== lc(me.email)) err("Anda hanya dapat menghapus jadwal Anda sendiri.", 403);
      const emails = [...new Set(db.attendance.filter(a => a.scheduleId === id).map(a => a.athleteEmail))];
      remove(db, "schedules", id, ver(b));
      db.attendance = db.attendance.filter(a => a.scheduleId !== id);
      const c = new Changes(db).remove("schedules", id);
      if (emails.length) c.summary(emails);
      return c.out(me);
    },
    schedules_list(db, me, b) {
      const when = ["upcoming", "past", "all"].includes(b.when) ? b.when : "upcoming";
      const t = today();
      let rows = db.schedules.filter(s => (when === "upcoming" ? s.date >= t : when === "past" ? s.date < t : true));
      if (me.role === "Pelatih") rows = rows.filter(s => s.coachEmail === lc(me.email));
      if (me.role === "Atlet") {
        const coaches = coachesOf(db, me.email);
        rows = rows.filter(s => !s.contingentId || s.contingentId === me.contingentId || coaches.includes(s.coachEmail));
      }
      rows.sort(byDateTime);
      if (when === "past") rows.reverse();
      return paged(rows, b.page, 30);
    },
    tournament_save(db, me, b) {
      needAdmin(me);
      const cols = fieldsIn("tournaments", b);
      const id = str(b, "id");
      const row = id ? update(db, "tournaments", id, cols, ver(b)) : insert(db, "tournaments", cols, newId("trn-"));
      return new Changes(db).upsert("tournaments", tournamentOut(db, row.id)).out(me);
    },
    tournament_delete(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      remove(db, "tournaments", id, ver(b));
      db.participants = db.participants.filter(p => p.tournamentId !== id);
      return new Changes(db).remove("tournaments", id).out(me);
    },
    participant_save(db, me, b) {
      needAdmin(me);
      const cols = fieldsIn("participants", b);
      find(db, "tournaments", cols.tournamentId) || err("Turnamen tidak ditemukan.", 404);
      needAthlete(db, cols.email);
      const id = str(b, "id");
      if (db.participants.some(p => p.tournamentId === cols.tournamentId && p.email === cols.email && p.id !== id)) {
        err("Atlet tersebut sudah terdaftar di turnamen ini.", 409);
      }
      id ? update(db, "participants", id, cols, ver(b)) : insert(db, "participants", cols, newId("par-"));
      return new Changes(db).upsert("tournaments", tournamentOut(db, cols.tournamentId)).out(me);
    },
    participant_delete(db, me, b) {
      needAdmin(me);
      const p = find(db, "participants", str(b, "id")) || err("Peserta tidak ditemukan.", 404);
      remove(db, "participants", p.id, null);
      return new Changes(db).upsert("tournaments", tournamentOut(db, p.tournamentId)).out(me);
    },
    coach_athletes_set(db, me, b) {
      needStaff(me);
      const coach = me.role === "Admin" ? lc(b.coach) : lc(me.email);
      const cu = userOf(db, coach);
      if (!cu || cu.role !== "Pelatih") err("Pelatih tidak ditemukan.");
      const list = [...new Set((b.athletes || []).filter(x => typeof x === "string").map(lc))];
      const valid = list.filter(e => { const u = userOf(db, e); return u && u.role === "Atlet"; });
      db.coach_athletes = db.coach_athletes.filter(r => r.coach !== coach).concat(valid.map(a => ({ coach, athlete: a })));
      const c = new Changes(db).set("coach_athletes", caMap(db)).summary(valid);
      if (me.role !== "Admin") {
        c.set("fees", { replace: clone(db.fees.filter(f => f.status !== "Lunas" && valid.includes(f.memberEmail))) });
        c.set("athlete_notes", notesFor(db, valid));
        c.set("lastAssessments", lastAssessments(db, valid));
      }
      return c.out(me);
    },
    note_save(db, me, b) {
      const email = lc(b.email);
      needManage(db, me, email);
      needAthlete(db, email);
      const cols = { ...fieldsIn("notes", b), by: me.name };
      const row = find(db, "notes", email) ? update(db, "notes", email, cols, ver(b)) : insert(db, "notes", cols, email);
      return new Changes(db).set("athlete_notes", { [email]: clone(row) }).out(me);
    },
    attendance_list(db, me, b) {
      if (b.athlete) {
        const email = lc(b.athlete);
        needAccess(db, me, email);
        const limit = Math.max(1, Math.min(100, Number(b.limit) || 20));
        return { items: clone(db.attendance.filter(a => a.athleteEmail === email).sort((x, y) => y.date.localeCompare(x.date)).slice(0, limit)) };
      }
      needStaff(me);
      const scope = scopeOf(db, me);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : today();
      return { items: clone(db.attendance.filter(a => a.scheduleId === b.scheduleId && a.date === date && inScope(scope, a.athleteEmail))) };
    },
    attendance_set(db, me, b) {
      needStaff(me);
      const s = find(db, "schedules", str(b, "scheduleId")) || err("Jadwal tidak ditemukan.", 404);
      if (me.role === "Pelatih" && s.coachEmail !== lc(me.email)) err("Anda hanya dapat mengisi absensi jadwal Anda sendiri.", 403);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || "")) err("Tanggal tidak valid.");
      const saved = (b.entries || []).slice(0, 500).map(e => {
        const email = lc(e.email);
        if (!APP.attendanceStatus.includes(e.status)) err("Status kehadiran tidak valid.");
        needManage(db, me, email);
        const ex = db.attendance.find(a => a.scheduleId === s.id && a.date === b.date && a.athleteEmail === email);
        const cols = { scheduleId: s.id, athleteEmail: email, date: b.date, status: e.status, updatedBy: lc(me.email) };
        return clone(ex ? update(db, "attendance", ex.id, cols, null) : insert(db, "attendance", cols, newId("att-")));
      });
      return new Changes(db).summary(saved.map(x => x.athleteEmail)).out(me, { items: saved });
    },
    fee_save(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      const cols = fieldsIn("fees", b, !!id);
      if (cols.memberEmail && !userOf(db, cols.memberEmail)) err("Member tidak ditemukan.");
      if (cols.status === "Lunas" && !cols.date) cols.date = today();
      const c = new Changes(db);
      const row = id ? update(db, "fees", id, cols, ver(b)) : insert(db, "fees", cols, newId("fee-"));
      row.status === "Lunas" ? ensureFeeTx(db, row, c) : removeFeeTx(db, row.id, c);
      return c.fee(row).out(me);
    },
    fee_delete(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      remove(db, "fees", id, ver(b));
      const c = new Changes(db);
      removeFeeTx(db, id, c);
      return c.remove("fees", id).out(me);
    },
    fee_bulk(db, me, b) {
      needAdmin(me);
      const base = fieldsIn("fees", { memberEmail: "x@x.id", status: "Belum Lunas", ...b });
      const have = db.fees.filter(f => lc(f.period) === lc(base.period)).map(f => f.memberEmail);
      const c = new Changes(db);
      let n = 0;
      db.users.filter(u => u.role === "Atlet" && u.status === "Aktif" && (!b.dojang || u.contingentId === b.dojang))
        .filter(u => !have.includes(lc(u.email)))
        .forEach(u => { c.fee(insert(db, "fees", { ...base, memberEmail: lc(u.email), date: "" }, newId("fee-"))); n++; });
      if (!n) err("Tidak ada tagihan baru (semua atlet aktif sudah memiliki tagihan periode ini).");
      return c.out(me, { created: n });
    },
    fee_pay(db, me, b) {
      const fee = find(db, "fees", str(b, "id")) || err("Tagihan tidak ditemukan.", 404);
      if (fee.memberEmail !== lc(me.email)) err("Tagihan ini bukan milik Anda.", 403);
      if (fee.status !== "Belum Lunas") err("Tagihan ini sudah dibayar atau sedang diverifikasi.", 409);
      if (!/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,/.test(b.proof || "")) err("Bukti pembayaran tidak valid. Upload ulang file Anda.");
      const method = ["Transfer Bank", "QRIS"].includes(b.paymentMethod) ? b.paymentMethod : "Transfer Bank";
      const row = update(db, "fees", fee.id, { status: "Menunggu Verifikasi", paymentMethod: method, proof: b.proof, submittedAt: nowIso() }, fee.version);
      return new Changes(db).fee(row).out(me);
    },
    fee_verify(db, me, b) {
      needStaff(me);
      const fee = find(db, "fees", str(b, "id")) || err("Tagihan tidak ditemukan.", 404);
      if (me.role === "Pelatih") {
        needManage(db, me, fee.memberEmail);
        if (b.decision !== "paid") err("Pelatih hanya dapat menandai iuran sebagai lunas.", 403);
      }
      const c = new Changes(db);
      let row;
      if (b.decision === "reject") {
        if (fee.status !== "Menunggu Verifikasi") err("Tidak ada bukti yang menunggu verifikasi.", 409);
        row = update(db, "fees", fee.id, { status: "Belum Lunas", proof: "", paymentMethod: "" }, ver(b));
      } else if (b.decision === "paid") {
        if (fee.status === "Lunas") err("Iuran ini sudah lunas.", 409);
        row = update(db, "fees", fee.id, { status: "Lunas", date: today(), verifiedBy: lc(me.email) }, ver(b));
        ensureFeeTx(db, row, c);
      } else err("Keputusan tidak valid.");
      return c.fee(row).out(me);
    },
    fees_list(db, me, b) {
      const scope = scopeOf(db, me);
      const p = lc(b.period);
      const rank = { "Menunggu Verifikasi": 0, "Belum Lunas": 1, Lunas: 2 };
      const rows = db.fees.filter(f => inScope(scope, f.memberEmail) && (!APP.feeStatus.includes(b.status) || f.status === b.status) && (!p || lc(f.period).includes(p)))
        .sort((x, y) => rank[x.status] - rank[y.status] || (y.dueDate || "").localeCompare(x.dueDate || "") || x.id.localeCompare(y.id));
      return paged(rows, b.page, 25);
    },
    transaction_save(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      const { feeId, ...cols } = fieldsIn("transactions", b);
      const row = id ? update(db, "transactions", id, cols, ver(b)) : insert(db, "transactions", { ...cols, feeId: null }, newId("tx-"));
      return new Changes(db).upsert("transactions", row).out(me);
    },
    transaction_delete(db, me, b) {
      needAdmin(me);
      const id = str(b, "id");
      remove(db, "transactions", id, ver(b));
      return new Changes(db).remove("transactions", id).out(me);
    },
    transactions_list(db, me, b) {
      needAdmin(me);
      const rows = db.transactions.filter(t => (!["Pemasukan", "Pengeluaran"].includes(b.type) || t.type === b.type) && (!/^\d{4}-\d{2}$/.test(b.month || "") || t.date.slice(0, 7) === b.month))
        .sort((x, y) => y.date.localeCompare(x.date) || y.id.localeCompare(x.id));
      const res = paged(rows, b.page, 25);
      res.months = [...new Set(db.transactions.map(t => t.date.slice(0, 7)))].sort().reverse();
      res.net = rows.reduce((s, t) => s + (t.type === "Pemasukan" ? t.amount : -t.amount), 0);
      return res;
    },
    assessments_list(db, me, b) {
      const email = lc(b.athlete);
      needAccess(db, me, email);
      return { items: clone(db.assessments.filter(a => a.athleteEmail === email).sort((x, y) => y.date.localeCompare(x.date))) };
    },
    assessment_save(db, me, b) {
      const id = str(b, "id");
      const cols = fieldsIn("assessments", b);
      needManage(db, me, cols.athleteEmail);
      needAthlete(db, cols.athleteEmail);
      cols.finalScore = Math.round(Object.entries(ASPECT_W).reduce((s, [k, w]) => s + cols[k] * w / 100, 0));
      let row;
      if (id) {
        const old = find(db, "assessments", id) || err("Raport tidak ditemukan.", 404);
        needManage(db, me, old.athleteEmail);
        delete cols.coachName;
        delete cols.coachEmail;
        row = update(db, "assessments", id, cols, ver(b));
      } else {
        row = insert(db, "assessments", { ...cols, coachName: me.name, coachEmail: lc(me.email) }, newId("rpt-"));
      }
      return new Changes(db).set("lastAssessments", lastAssessments(db, [cols.athleteEmail])).out(me, { item: clone(row) });
    },
    assessment_delete(db, me, b) {
      const old = find(db, "assessments", str(b, "id")) || err("Raport tidak ditemukan.", 404);
      needManage(db, me, old.athleteEmail);
      remove(db, "assessments", old.id, ver(b));
      const last = lastAssessments(db, [old.athleteEmail]);
      return new Changes(db).set("lastAssessments", { [old.athleteEmail]: last[old.athleteEmail] || null }).out(me);
    },
  };

  /* ------------------------------------------------------ akun & sesi */

  function findLogin(db, login) {
    login = lc(login);
    if (login.includes("@")) return userOf(db, login);
    const hits = db.users.filter(u => lc(u.email).split("@")[0] === login);
    return hits.length === 1 ? hits[0] : null;
  }
  const digits = s => String(s || "").replace(/\D/g, "");

  function renameEmail(db, oldE, newE) {
    oldE = lc(oldE);
    const fix = (rows, keys) => rows.forEach(r => keys.forEach(k => { if (lc(r[k]) === oldE) r[k] = newE; }));
    fix(db.schedules, ["coachEmail"]);
    fix(db.participants, ["email"]);
    fix(db.fees, ["memberEmail", "verifiedBy"]);
    fix(db.transactions, ["memberEmail"]);
    fix(db.attendance, ["athleteEmail", "updatedBy"]);
    fix(db.assessments, ["athleteEmail", "coachEmail"]);
    fix(db.notes, ["id"]);
    fix(db.coach_athletes, ["coach", "athlete"]);
  }

  const auth = {
    ping(db, me) { return { loggedIn: !!me }; },
    login(db, me, data) {
      const u = findLogin(db, data.email);
      if (!u || u.password !== data.password) err("Email/username atau password salah.", 401);
      if (u.status === "Tidak Aktif") err("Akun Anda dinonaktifkan. Hubungi Admin.", 403);
      db.session = u.email;
      return { user: publicUser(u), state: state(db, u) };
    },
    logout(db) { db.session = null; return {}; },
    register(db, me, data) {
      if (userOf(db, data.email)) err("Email sudah terdaftar.", 409);
      db.users.push({ ...data, email: lc(data.email), status: "Pending", belt: data.role === "Atlet" ? "Putih" : "-", contingentId: "", createdAt: nowIso() });
      return { message: "Pendaftaran berhasil. Silakan login." };
    },
    find_account(db, me, data) {
      const u = db.users.find(x => lc(x.name) === lc(data.name) && digits(x.phone) && digits(x.phone) === digits(data.phone));
      if (!u) err("Data nama dan nomor telepon tidak cocok dengan akun mana pun.", 404);
      const [l, d] = u.email.split("@");
      return { user: { email: l.slice(0, Math.max(1, Math.min(3, Math.floor(l.length / 3)))) + "***@" + d } };
    },
    reset_password(db, me, data) {
      const u = userOf(db, data.email);
      if (!u || !digits(data.phone) || digits(u.phone) !== digits(data.phone)) err("Email dan nomor telepon tidak cocok.", 404);
      u.password = data.password;
      return { message: "Password berhasil diubah. Silakan login." };
    },
  };

  const account = {
    state(db, me) { return { user: publicUser(me), state: state(db, me) }; },
    save_profile(db, me, data) {
      const newEmail = lc(data.email);
      if ((data.newPassword || newEmail !== lc(me.email)) && data.currentPassword !== me.password) err("Password saat ini salah.", 403);
      if (newEmail !== lc(me.email)) {
        if (userOf(db, newEmail)) err("Email sudah dipakai akun lain.", 409);
        renameEmail(db, me.email, newEmail);
        me.email = newEmail;
        db.session = newEmail;
      }
      ["name", "phone", "belt", "contingentId", "height", "weight"].forEach(k => { if (k in data) me[k] = data[k]; });
      if (data.newPassword) me.password = data.newPassword;
      return { user: publicUser(me), state: state(db, me), message: "Profil berhasil diperbarui." };
    },
    save_member(db, me, data) {
      needAdmin(me);
      const u = data.user;
      if (!data.originalEmail) {
        if (userOf(db, u.email)) err("Email sudah terdaftar.", 409);
        db.users.push({ ...u, email: lc(u.email), password: data.password, createdAt: nowIso() });
      } else {
        const ex = userOf(db, data.originalEmail) || err("Member tidak ditemukan.", 404);
        Object.assign(ex, u, { email: ex.email });
      }
      return { changes: { users: db.users.map(publicUser) }, message: "Data member tersimpan." };
    },
    delete_user(db, me, data) {
      needAdmin(me);
      const email = lc(data.email);
      if (email === lc(me.email)) err("Anda tidak dapat menghapus akun sendiri.");
      db.users = db.users.filter(u => lc(u.email) !== email);
      db.coach_athletes = db.coach_athletes.filter(r => r.coach !== email && r.athlete !== email);
      return { changes: { users: db.users.map(publicUser), coach_athletes: caMap(db) }, message: "Akun berhasil dihapus." };
    },
    admin_reset_password(db, me, data) {
      needAdmin(me);
      const u = userOf(db, data.email) || err("Akun tidak ditemukan.", 404);
      u.password = data.password;
      return { message: "Password berhasil direset." };
    },
  };

  return {
    mode: "demo",
    hasSession() { return !!load().session; },
    reset() { localStorage.removeItem(KEY); },
    async call(action, data = null) {
      await new Promise(r => setTimeout(r, 80));
      if (action === "upload_proof") {
        const file = data.get("file");
        if (!file || file.size > 1024 * 1024) err("Mode demo: ukuran file maksimal 1 MB.", 413);
        const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
        return { success: true, path: url };
      }
      const db = load();
      const me = db.session ? userOf(db, db.session) : null;
      let fn = auth[action];
      if (!fn) {
        fn = account[action] || actions[action];
        if (!fn) err("Aksi tidak dikenal.", 404);
        if (!me) err("Sesi berakhir. Silakan login kembali.", 401);
      }
      const result = fn(db, me, data || {});
      persist(db);
      return { success: true, ...result };
    },
  };
})();
