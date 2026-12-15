/* =========================================================
   Sistem Manajemen Dojang — kerangka aplikasi
   Pemasangan awal, login/daftar/pemulihan, menu per peran, routing, dan alat topbar.
   ========================================================= */
"use strict";

const MENUS = {
  "Super Admin": [
    ["academies", "Academy", "building"],
    ["admins", "Admin Academy", "users"],
    ["profile", "Profil Saya", "user"],
  ],
  Admin: [
    ["dashboard", "Beranda", "dashboard"],
    ["athletes", "Data Atlet", "users"],
    ["report", "Raport Atlet", "report"],
    ["membership", "Anggota", "idcard"],
    ["dojang", "Dojang", "home"],
    ["schedule", "Jadwal Latihan", "calendar"],
    ["tournament", "Turnamen", "trophy"],
    ["finance", "Keuangan", "wallet"],
    ["academy", "Profil Academy", "building"],
    ["profile", "Profil Saya", "user"],
  ],
  Pelatih: [
    ["dashboard", "Beranda", "dashboard"],
    ["athletes", "Atlet Binaan", "users"],
    ["report", "Raport Atlet", "report"],
    ["schedule", "Jadwal Latihan", "calendar"],
    ["attendance", "Kehadiran", "check"],
    ["finance", "Iuran Atlet", "wallet"],
    ["tournament", "Turnamen", "trophy"],
    ["profile", "Profil Saya", "user"],
  ],
  Atlet: [
    ["dashboard", "Beranda", "dashboard"],
    ["report", "Raport Saya", "report"],
    ["schedule", "Jadwal Latihan", "calendar"],
    ["tournament", "Turnamen", "trophy"],
    ["finance", "Iuran Saya", "wallet"],
    ["profile", "Profil Saya", "user"],
  ],
};

const AUTH_SCREENS = ["loginScreen", "registerScreen", "recoveryScreen", "setupScreen", "serverScreen"];

const App = {
  page: null,

  async init() {
    this.bindAuth();
    this.bindShell();
    Store.onChange(() => this.render());
    await this.boot();
    setTimeout(() => $("#gtSplash").classList.add("done"), 350);

    // Sinkronisasi latar belakang setiap 60 detik (hanya bila tab aktif & tidak ada modal terbuka).
    setInterval(() => {
      if (Store.me && !document.hidden && !$("#modalRoot").children.length) {
        Store.refresh(true).then(() => this.setConnection(true)).catch(() => this.setConnection(false));
      }
    }, 60000);
    window.addEventListener("online", () => this.setConnection(true));
    window.addEventListener("offline", () => this.setConnection(false));
  },

  /** Hubungi server, lalu tampilkan pemasangan awal, aplikasi, atau login. */
  async boot() {
    let info;
    try {
      info = await Store.ping();
    } catch (err) {
      $("#serverMessage").textContent = err.message;
      this.showAuth("server");
      return;
    }
    this.applyBrand();
    this.fillAcademies();
    // Pembaruan dari versi lama: akun sudah ada tetapi belum ada Super Admin.
    // Pengguna tetap login seperti biasa; Super Admin dibuat lewat tautan di layar login (perlu setup_key).
    const upgrade = info.needsSetup && info.hasUsers;
    $("#setupLink").classList.toggle("hidden", !upgrade);
    $("#setupKeyGroup").classList.toggle("hidden", !info.setupKey);
    $("[name=setupKey]", $("#setupForm")).required = !!info.setupKey;
    $("#setupNoKey").classList.toggle("hidden", !(upgrade && !info.setupKey));
    $("#setupBack").classList.toggle("hidden", !upgrade);
    if (info.needsSetup && !upgrade) {
      this.showAuth("setup");
      return;
    }
    if (info.loggedIn) {
      try {
        await Store.call("state", null, { loading: false, quiet: true });
        this.openApp();
        return;
      } catch { /* sesi habis: ke login */ }
    }
    // ?daftar membuka formulir pendaftaran sekali saja; ?a=kode tetap untuk tampilan academy.
    const params = new URLSearchParams(location.search);
    const register = params.has("daftar") && !!Store.info?.allowRegister;
    if (params.has("daftar")) {
      params.delete("daftar");
      const qs = params.toString().replace(/=$/, "");
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    }
    this.showAuth(register ? "register" : "login");
  },

  /** Academy dari tautan ?a=kode (untuk tampilan login/daftar). */
  linkedAcademy() {
    const list = Store.info?.academies || [];
    const find = s => (s ? list.find(a => a.slug === lc(s)) : null) || null;
    let last = null;
    try { last = localStorage.getItem("gt_last_academy"); } catch { /* storage diblokir */ }
    // Urutan: kode di tautan → academy terakhir yang login di perangkat ini → satu-satunya academy aktif.
    return find(new URLSearchParams(location.search).get("a")) || find(last) || (list.length === 1 ? list[0] : null);
  },

  /** Nama & logo di layar login: academy dari tautan, atau identitas platform. */
  applyBrand() {
    const app = Store.info?.app || { name: APP.name, logo: "assets/img/platform-logo.svg" };
    const a = this.linkedAcademy();
    const name = a ? a.name : app.name;
    const logo = (a && a.logo) || app.logo || "assets/img/platform-logo.svg";
    $$("[data-brand-name]").forEach(el => { el.textContent = name; });
    $$("[data-brand-logo]").forEach(el => { el.src = logo; el.alt = "Logo " + name; });
    document.title = a ? `${name} — ${app.name}` : name;
    // Pendaftaran mandiri ditutup: calon anggota diarahkan ke admin academy (WhatsApp bila ada nomornya).
    const open = !!Store.info?.allowRegister;
    $("#registerSwitch").classList.toggle("hidden", !open);
    $("#contactAdmin").classList.toggle("hidden", open);
    if (!open) {
      let wa = String(a?.phone || "").replace(/\D/g, "");
      if (wa.startsWith("0")) wa = "62" + wa.slice(1);
      const who = a ? `admin ${esc(a.name)}` : "admin academy Anda";
      $("#contactAdminText").innerHTML = wa.length >= 9
        ? `<a href="https://wa.me/${wa}?text=${encodeURIComponent("Halo admin " + (a ? a.name : "") + ", saya ingin dibuatkan akun aplikasi anggota.")}" target="_blank" rel="noopener">Hubungi ${who} via WhatsApp</a> untuk dibuatkan akun.`
        : `Hubungi ${who} untuk dibuatkan akun.`;
    }
  },

  /** Pilihan academy di formulir pendaftaran. */
  fillAcademies() {
    const list = Store.info?.academies || [];
    const sel = $("#regAcademy");
    const linked = this.linkedAcademy();
    sel.innerHTML = list.length
      ? (list.length > 1 && !linked ? `<option value="">Pilih academy</option>` : "") +
        list.map(a => `<option value="${esc(a.id)}">${esc(a.name)}${a.city ? " — " + esc(a.city) : ""}</option>`).join("")
      : `<option value="">Belum ada academy yang dibuka</option>`;
    if (linked) sel.value = linked.id;
  },

  /* ---------------------------------------------------------- auth */

  showAuth(name) {
    AUTH_SCREENS.forEach(id => $("#" + id).classList.add("hidden"));
    $("#app").classList.add("hidden");
    $$(".auth-error").forEach(e => e.classList.add("hidden"));
    if (["login", "register", "setup", "server"].includes(name)) $(`#${name}Screen`).classList.remove("hidden");
    if (name.startsWith("recovery")) {
      $("#recoveryScreen").classList.remove("hidden");
      this.switchRecovery(name === "recovery-email" ? "email" : "password");
    }
    const first = $(`#${name.startsWith("recovery") ? "recovery" : name}Screen input`);
    // Fokus otomatis hanya bila pengguna belum mengetik di kolom lain.
    if (first) setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) first.focus(); }, 50);
  },

  switchRecovery(tab) {
    $$("[data-recovery]").forEach(b => b.classList.toggle("active", b.dataset.recovery === tab));
    $("#recoveryPasswordPanel").classList.toggle("hidden", tab !== "password");
    $("#recoveryEmailPanel").classList.toggle("hidden", tab !== "email");
    $$(".recovery-result").forEach(r => r.classList.add("hidden"));
  },

  authError(id, message) {
    const el = $("#" + id);
    el.textContent = message;
    el.classList.remove("hidden");
  },

  bindAuth() {
    document.addEventListener("click", e => {
      const a = e.target.closest("[data-auth]");
      if (a) { e.preventDefault(); this.showAuth(a.dataset.auth); }
      const r = e.target.closest("[data-recovery]");
      if (r) this.switchRecovery(r.dataset.recovery);
    });

    $("#loginForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      if (!f.checkValidity()) return f.reportValidity();
      const d = UI.formData(f);
      $("#loginError").classList.add("hidden");
      try {
        await Store.call("login", { email: d.email, password: f.password.value }, { quiet: true });
        f.reset();
        this.openApp();
        UI.toast(`Selamat datang, ${Store.me.name}!`, "success", "Login berhasil");
      } catch (err) {
        this.authError("loginError", err.message);
      }
    });

    $("#registerForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      if (!f.checkValidity()) return f.reportValidity();
      const d = UI.formData(f);
      d.password = f.password.value;
      try {
        const res = await Store.call("register", d, { quiet: true });
        f.reset();
        this.showAuth("login");
        $("#loginEmail").value = d.email;
        UI.toast(res.message || "Pendaftaran berhasil. Silakan login.", "success", "Akun dibuat");
      } catch (err) {
        this.authError("registerError", err.message);
      }
    });

    $("#setupForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      if (!f.checkValidity()) return f.reportValidity();
      if (f.password.value !== f.confirm.value) return this.authError("setupError", "Konfirmasi password tidak sama.");
      const d = UI.formData(f);
      try {
        await Store.call("setup", { name: d.name, email: d.email, phone: d.phone, password: f.password.value, setupKey: f.setupKey.value }, { quiet: true });
        f.reset();
        Store.info.needsSetup = false;
        $("#setupLink").classList.add("hidden");
        this.openApp();
        UI.toast("Akun Super Admin dibuat. Langkah berikutnya: tambahkan academy dan admin-nya.", "success", "Pemasangan selesai");
      } catch (err) {
        this.authError("setupError", err.message);
      }
    });

    $("#serverRetry").onclick = () => this.boot();

    const result = (form, message, ok) => {
      const box = $(".recovery-result", form);
      box.className = "recovery-result " + (ok ? "ok" : "err");
      box.textContent = message;
    };

    $("#recoveryPasswordForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      if (!f.checkValidity()) return f.reportValidity();
      if (f.password.value !== f.confirm.value) return result(f, "Konfirmasi password tidak sama.", false);
      try {
        const res = await Store.call("reset_password", { email: f.email.value.trim(), phone: f.phone.value, password: f.password.value }, { quiet: true });
        result(f, res.message, true);
        const email = f.email.value.trim();
        f.reset();
        setTimeout(() => { this.showAuth("login"); $("#loginEmail").value = email; }, 1400);
      } catch (err) {
        result(f, err.message, false);
      }
    });

    $("#recoveryEmailForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      if (!f.checkValidity()) return f.reportValidity();
      try {
        const res = await Store.call("find_account", UI.formData(f), { quiet: true });
        result(f, `Akun ditemukan: ${res.user.email}. Demi keamanan, email ditampilkan sebagian.`, true);
      } catch (err) {
        result(f, err.message, false);
      }
    });
  },

  async logout() {
    if (!(await UI.confirm("Keluar dari aplikasi?", { title: "Keluar", ok: "Keluar", danger: false }))) return;
    try { await Store.backend.call("logout", {}); } catch { /* tetap keluar */ }
    this.clearSession();
    this.boot();
    UI.toast("Anda telah keluar.", "info", "Sampai jumpa");
  },

  clearSession() {
    Store.me = null;
    Store.academy = null;
    Store.platform = { academies: [], admins: [] };
    Store.state = EMPTY_STATE();
    Remote.clear();
    this.page = null;
    $("#content").innerHTML = "";
    $("#modalRoot").innerHTML = "";
  },

  sessionExpired() {
    this.clearSession();
    this.applyBrand();
    this.showAuth("login");
    this.authError("loginError", "Sesi berakhir. Silakan login kembali.");
  },

  /* --------------------------------------------------------- shell */

  openApp() {
    AUTH_SCREENS.forEach(id => $("#" + id).classList.add("hidden"));
    $("#app").classList.remove("hidden");
    this.buildMenu();
    const fromHash = location.hash.replace(/^#\/?/, "");
    this.go(this.allowed(fromHash) ? fromHash : this.menu()[0][0], { replace: true });
  },

  menu() { return MENUS[Store.me?.role] || []; },
  allowed(page) { return this.menu().some(m => m[0] === page) && Pages[page]; },

  /** Identitas di sidebar: academy pengguna, atau platform untuk Super Admin. */
  shellBrand() {
    const app = Store.info?.app || {};
    const a = Store.academy;
    if (a?.slug) { try { localStorage.setItem("gt_last_academy", a.slug); } catch { /* abaikan */ } }
    const name = a ? a.name : app.name || "Sistem Manajemen Dojang";
    const sub = a ? (a.city || app.name || "") : "Panel Super Admin";
    const logo = a ? a.logo : app.logo;
    APP.name = name;
    $("#sideBrandName").textContent = name;
    $("#sideBrandSub").textContent = sub;
    $("#mobileBrandName").textContent = name;
    $("#sideBrandInitials").textContent = initials(name);
    $("#sideBrandInitials").classList.toggle("hidden", !!logo);
    [$("#sideBrandLogo"), $("#mobileBrandLogo")].forEach(img => {
      img.classList.toggle("hidden", !logo);
      if (logo) img.src = logo === "assets/img/logo.webp" ? "assets/img/logo-192.png" : logo;
    });
  },

  buildMenu() {
    const me = Store.me;
    this.shellBrand();
    $("#sideUserName").textContent = me.name;
    $("#sideUserRole").textContent = me.role;
    $("#sideUserAvatar").textContent = initials(me.name);
    $("#topRole").textContent = me.role;
    $("#menu").innerHTML = this.menu().map(([id, label, ic]) =>
      `<button type="button" class="menu-item" data-page="${id}"><span class="menu-icon">${icon(ic)}</span>${esc(label)}</button>`
    ).join("") + `<button type="button" class="menu-item logout" data-logout><span class="menu-icon">${icon("logout")}</span>Keluar</button>`;
  },

  go(page, { replace = false } = {}) {
    if (!this.allowed(page)) return;
    this.page = page;
    const hash = "#/" + page;
    if (location.hash !== hash) history[replace ? "replaceState" : "pushState"](null, "", hash);
    $$("#menu [data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === page));
    $("#globalSearch").value = "";
    this.closeSidebar();
    this.render(true);
    window.scrollTo({ top: 0 });
  },

  render(animate = false) {
    if (!Store.me || !this.page) return;
    this.shellBrand(); // nama/logo academy bisa berubah dari halaman Profil Academy
    const page = Pages[this.page];
    const label = (this.menu().find(m => m[0] === this.page) || [])[1];
    $("#pageTitle").textContent = label || "Beranda";
    document.title = `${label || "Beranda"} — ${APP.name}`;
    const root = $("#content");
    // Pertahankan fokus & posisi kursor pada input filter saat render ulang.
    const active = document.activeElement;
    const focusId = active && root.contains(active) ? active.id : null;
    const caret = focusId && "selectionStart" in active ? active.selectionStart : null;
    root.innerHTML = `<section class="page${animate ? " page-enter" : ""}" data-page="${this.page}"></section>`;
    page.render(root.firstElementChild);
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) { el.focus(); try { if (caret !== null) el.setSelectionRange(caret, caret); } catch { /* bukan input teks */ } }
    }
    const q = $("#globalSearch").value;
    if (q) this.filterPage(q);
    this.renderNotifications();
  },

  bindShell() {
    document.addEventListener("click", e => {
      const item = e.target.closest("#menu [data-page]");
      if (item) this.go(item.dataset.page);
      if (e.target.closest("[data-logout]")) this.logout();
      const go = e.target.closest("[data-go]");
      if (go) this.go(go.dataset.go);
      if (!e.target.closest(".notif-wrap")) $("#notificationPanel").classList.add("hidden");
    });
    document.addEventListener("keydown", e => {
      const go = e.target.closest && e.target.closest("[data-go]");
      if (go && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.go(go.dataset.go); }
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if (e.key === "/" && !typing && Store.me) { e.preventDefault(); $("#globalSearch").focus(); }
    });
    window.addEventListener("popstate", () => {
      const p = location.hash.replace(/^#\/?/, "");
      if (Store.me && this.allowed(p)) this.go(p, { replace: true });
    });

    $("#menuToggle").onclick = () => this.toggleSidebar();
    $("#sidebarBackdrop").onclick = () => this.closeSidebar();
    $("#globalSearch").addEventListener("input", debounce(e => this.filterPage(e.target.value), 120));
    $("#refreshBtn").onclick = async () => {
      try { await Store.refresh(); UI.toast("Data berhasil disinkronkan.", "success", "Sinkronisasi"); this.setConnection(true); } catch { this.setConnection(false); }
    };
    $("#notificationBtn").onclick = () => $("#notificationPanel").classList.toggle("hidden");
    $("#printBtn").onclick = () => window.print();
    $("#exportBtn").onclick = () => this.exportTable();

    const back = $("#gtBackTop");
    window.addEventListener("scroll", () => back.classList.toggle("show", window.scrollY > 400), { passive: true });
    back.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
  },

  toggleSidebar() { $("#sidebar").classList.toggle("open"); $("#sidebarBackdrop").classList.toggle("show"); },
  closeSidebar() { $("#sidebar").classList.remove("open"); $("#sidebarBackdrop").classList.remove("show"); },

  setConnection(online) {
    const el = $("#gtConnectionStatus");
    el.textContent = online ? "Koneksi aktif" : "Tidak terhubung ke server";
    el.className = online ? "online show" : "offline show";
    clearTimeout(this._ct);
    this._ct = setTimeout(() => el.classList.remove("show"), online ? 1800 : 5000);
  },

  filterPage(query) {
    const q = lc(query);
    const root = $("#content");
    $$("tbody tr", root).forEach(row => { row.style.display = !q || lc(row.textContent).includes(q) ? "" : "none"; });
    $$(".list-item, .report-card", root).forEach(item => { item.style.display = !q || lc(item.textContent).includes(q) ? "" : "none"; });
  },

  exportTable() {
    const table = $("#content table");
    if (!table) return UI.toast("Tidak ada tabel yang dapat diekspor di halaman ini.", "warning", "Export");
    const skip = $$("thead th", table).map((th, i) => (th.textContent.trim() === "Aksi" ? i : -1)).filter(i => i >= 0);
    const rows = $$("tr", table).filter(tr => tr.style.display !== "none" && !tr.querySelector(".empty-state"))
      .map(tr => [...tr.children].filter((c, i) => !skip.includes(i)).map(c => (c.tagName === "TH" ? c.textContent : c.innerText).trim()));
    UI.downloadCSV(`${Store.academy?.slug || "data"}-${this.page}-${today()}.csv`, rows);
    UI.toast("Data tabel berhasil diekspor.", "success", "Export");
  },

  renderNotifications() {
    const items = [];
    const me = Store.me;
    const s = Store.state;
    if (Store.isSuper) {
      const off = Store.platform.academies.filter(a => a.status !== "Aktif").length;
      if (off) items.push(["Academy nonaktif", `${off} academy sedang dinonaktifkan.`, "academies"]);
      const noAdmin = Store.platform.academies.filter(a => !a.admins).length;
      if (noAdmin) items.push(["Academy tanpa admin", `${noAdmin} academy belum memiliki admin.`, "admins"]);
    }
    if (me.role === "Admin") {
      const waiting = s.fees.filter(f => f.status === "Menunggu Verifikasi").length;
      if (waiting) items.push(["Verifikasi pembayaran", `Ada ${waiting} pembayaran menunggu verifikasi.`, "finance"]);
      const pending = s.users.filter(u => u.status === "Pending").length;
      if (pending) items.push(["Member baru", `${pending} akun menunggu aktivasi.`, "membership"]);
    }
    if (me.role === "Atlet") {
      const unpaid = s.fees.filter(f => f.status === "Belum Lunas").length;
      if (unpaid) items.push(["Tagihan belum lunas", `Ada ${unpaid} tagihan yang perlu dibayar.`, "finance"]);
      if (me.status === "Pending") items.push(["Akun menunggu aktivasi", "Admin akan memverifikasi keanggotaan Anda.", "profile"]);
    }
    if (me.role === "Pelatih") {
      const unpaid = s.fees.filter(f => f.status !== "Lunas").length;
      if (unpaid) items.push(["Iuran atlet", `${unpaid} iuran atlet binaan belum lunas.`, "finance"]);
    }
    const next = Store.upcoming(Store.schedulesFor(me)).filter(x => x.date === today());
    if (next.length) items.push(["Latihan hari ini", `${next.length} jadwal latihan hari ini.`, "schedule"]);

    const count = $("#notificationCount");
    count.textContent = items.length > 9 ? "9+" : items.length;
    count.classList.toggle("hidden", !items.length);
    $("#notificationPanel").innerHTML = items.length
      ? items.map(([t, d, go]) => `<button type="button" class="notification-item" data-go="${go}"><strong>${esc(t)}</strong><small>${esc(d)}</small></button>`).join("")
      : `<div class="notification-item"><strong>Tidak ada notifikasi</strong><small>Semua terlihat aman untuk saat ini.</small></div>`;
  },
};

document.addEventListener("DOMContentLoaded", () => App.init());
