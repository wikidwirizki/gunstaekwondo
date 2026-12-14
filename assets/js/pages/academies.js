/* Panel Super Admin (daftar academy & admin) dan halaman Profil Academy untuk Admin academy. */
"use strict";

const Platform = {
  /** Panggil aksi Super Admin; server mengembalikan {platform} terbaru. */
  async save(action, payload) {
    const res = await Store.call(action, payload, { quiet: true });
    UI.toast(res.message || "Tersimpan.", "success");
    return res;
  },

  academy(id) { return Store.platform.academies.find(a => a.id === id); },
  academyName(id) { const a = this.academy(id); return a ? a.name : "-"; },

  logo(a, cls = "academy-logo") {
    return a.logo
      ? `<img class="${cls}" src="${esc(a.logo)}" alt="">`
      : `<span class="${cls} initials">${esc(initials(a.name))}</span>`;
  },

  /** Tautan khusus academy: halaman login (atau formulir daftar, bila dibuka) memakai nama & logo academy ini. */
  registerLink(a) {
    const url = new URL(location.href);
    url.hash = "";
    url.search = `?a=${encodeURIComponent(a.slug)}` + (Store.info?.allowRegister ? "&daftar" : "");
    return url.toString();
  },

  slugify(text) {
    return lc(text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  },

  academyForm(a) {
    const edit = !!a;
    const v = a || { status: "Aktif" };
    UI.modal({
      title: edit ? "Edit Academy" : "Tambah Academy",
      subtitle: edit ? v.name : "Academy baru langsung bisa dipakai oleh admin yang Anda buat di bawah.",
      wide: !edit,
      body: `
        <div class="form-grid-2">
          ${UI.field("Nama Academy", `<input name="name" value="${esc(v.name || "")}" maxlength="160" required>`)}
          ${UI.field("Kode (untuk tautan)", `<input name="slug" value="${esc(v.slug || "")}" pattern="[a-z0-9][a-z0-9\\-]{1,38}[a-z0-9]" maxlength="40" required>`, "Huruf kecil, angka, dan tanda hubung. Contoh: gunstaekwondo")}
        </div>
        <div class="form-grid-3">
          ${UI.field("Kota", `<input name="city" value="${esc(v.city || "")}" maxlength="120">`)}
          ${UI.field("No. Telepon", `<input name="phone" type="tel" value="${esc(v.phone || "")}" maxlength="40">`)}
          ${UI.field("Status", `<select name="status">${options(["Aktif", "Nonaktif"], v.status)}</select>`, "Nonaktif = semua akun academy ini tidak bisa login.")}
        </div>
        ${edit ? "" : `
        <h3 class="sub-title">Admin Pertama</h3>
        <div class="notice">Admin mengelola anggota, jadwal, iuran, dan data lain di academy ini. Berikan email &amp; password ini kepada admin; mereka bisa menggantinya di menu Profil.</div>
        <div class="form-grid-2">
          ${UI.field("Nama Admin", `<input name="adminName" maxlength="120" required>`)}
          ${UI.field("No. Telepon Admin", `<input name="adminPhone" type="tel" maxlength="30">`)}
        </div>
        <div class="form-grid-2">
          ${UI.field("Email Admin", `<input name="adminEmail" type="email" required>`)}
          ${UI.field("Password Admin", UI.password("adminPassword", { placeholder: "Minimal 8 karakter", required: true, minlength: 8 }))}
        </div>`}`,
      onOpen(form) {
        if (edit) return;
        let touched = false;
        form.slug.addEventListener("input", () => { touched = true; });
        form.name.addEventListener("input", () => { if (!touched) form.slug.value = Platform.slugify(form.name.value); });
      },
      async onSubmit(form, d) {
        const payload = { name: d.name, slug: lc(d.slug), city: d.city, phone: d.phone, status: d.status };
        if (edit) Object.assign(payload, { id: v.id, version: v.version });
        else payload.admin = { name: d.adminName, email: d.adminEmail, phone: d.adminPhone, password: form.adminPassword.value };
        await Platform.save("academy_save", payload);
      },
    });
  },

  /** Unggah/hapus logo. Super Admin menyertakan id academy; Admin selalu academy-nya sendiri. */
  logoForm(a) {
    const send = fd => { if (Store.isSuper) fd.append("id", a.id); return Platform.save("academy_logo", fd); };
    UI.modal({
      title: "Logo Academy", subtitle: a.name, submit: "Unggah",
      body: `<div class="academy-cell" style="margin-bottom:14px">${this.logo(a)}<small>Logo saat ini${a.logo ? "" : ": belum ada (memakai inisial)"}</small>
          ${a.logo ? `<button type="button" class="btn btn-small btn-danger" data-remove-logo style="margin-left:auto">Hapus Logo</button>` : ""}</div>
        ${UI.field("File Logo Baru", `<input name="file" type="file" accept="image/png,image/jpeg,image/webp" required>`, "PNG/JPG/WEBP, maksimal 1 MB. Sebaiknya persegi dengan latar transparan.")}`,
      onOpen(form, wrap) {
        const btn = $("[data-remove-logo]", wrap);
        if (!btn) return;
        btn.onclick = async () => {
          if (!(await UI.confirm("Hapus logo academy? Inisial nama akan dipakai sebagai gantinya.", { title: "Hapus Logo", ok: "Hapus" }))) return;
          const fd = new FormData();
          fd.append("remove", "1");
          try { await send(fd); $("[data-close]", wrap).click(); } catch (e) { UI.toast(e.message, "error"); }
        };
      },
      async onSubmit(form) {
        const file = form.file.files[0];
        if (!file) throw new Error("Pilih file logo.");
        if (file.size > 1024 * 1024) throw new Error("Ukuran logo maksimal 1 MB.");
        const fd = new FormData();
        fd.append("file", file);
        await send(fd);
      },
    });
  },

  async toggleAcademy(a) {
    const off = a.status === "Aktif";
    const ok = await UI.confirm(off
      ? `Nonaktifkan ${a.name}? Semua admin, pelatih, dan atlet academy ini tidak bisa login sampai diaktifkan lagi. Data tetap tersimpan.`
      : `Aktifkan kembali ${a.name}?`, { title: off ? "Nonaktifkan Academy" : "Aktifkan Academy", ok: off ? "Nonaktifkan" : "Aktifkan", danger: off });
    if (!ok) return;
    await this.save("academy_save", { id: a.id, version: a.version, name: a.name, slug: a.slug, city: a.city, phone: a.phone, status: off ? "Nonaktif" : "Aktif" }).catch(e => UI.toast(e.message, "error"));
  },

  async removeAcademy(a) {
    if (!(await UI.confirm(`Hapus academy ${a.name}? Hanya bisa bila academy sudah tidak memiliki akun.`, { title: "Hapus Academy", ok: "Hapus" }))) return;
    await this.save("academy_delete", { id: a.id }).catch(e => UI.toast(e.message, "error"));
  },

  copyLink(a) {
    const link = this.registerLink(a);
    const done = () => UI.toast("Tautan disalin. Bagikan ke atlet & pelatih academy ini.", "success", "Tersalin");
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => UI.toast(link, "info", "Tautan pendaftaran"));
    else UI.toast(link, "info", "Tautan pendaftaran");
  },

  adminForm(admin, academyId = "") {
    const edit = !!admin;
    const list = Store.platform.academies;
    if (!edit && !list.length) return UI.toast("Buat academy terlebih dahulu.", "warning");
    UI.modal({
      title: edit ? "Edit Admin" : "Tambah Admin",
      subtitle: edit ? `${admin.email} • ${this.academyName(admin.academyId)}` : "Admin baru langsung dapat login ke academy yang dipilih.",
      body: edit ? `
        ${UI.field("Nama", `<input name="name" value="${esc(admin.name)}" maxlength="120" required>`)}
        <div class="form-grid-2">
          ${UI.field("No. Telepon", `<input name="phone" type="tel" value="${esc(admin.phone || "")}" maxlength="30">`)}
          ${UI.field("Status", `<select name="status">${options(["Aktif", "Tidak Aktif"], admin.status === "Tidak Aktif" ? "Tidak Aktif" : "Aktif")}</select>`)}
        </div>` : `
        ${UI.field("Academy", `<select name="academyId" required>${options(list.map(a => [a.id, a.name]), academyId || (list.length === 1 ? list[0].id : ""), "Pilih academy")}</select>`)}
        <div class="form-grid-2">
          ${UI.field("Nama", `<input name="name" maxlength="120" required>`)}
          ${UI.field("No. Telepon", `<input name="phone" type="tel" maxlength="30">`)}
        </div>
        <div class="form-grid-2">
          ${UI.field("Email", `<input name="email" type="email" required>`)}
          ${UI.field("Password", UI.password("password", { placeholder: "Minimal 8 karakter", required: true, minlength: 8 }))}
        </div>`,
      async onSubmit(form, d) {
        const payload = edit
          ? { originalEmail: admin.email, name: d.name, phone: d.phone, status: d.status }
          : { academyId: d.academyId, name: d.name, phone: d.phone, email: d.email, password: form.password.value };
        await Platform.save("admin_save", payload);
      },
    });
  },

  resetAdmin(admin) {
    UI.modal({
      title: "Reset Password Admin", subtitle: `${admin.name} (${admin.email})`, submit: "Reset Password",
      body: `${UI.field("Password Baru", UI.password("password", { placeholder: "Minimal 8 karakter", required: true, minlength: 8 }))}
             <div class="notice">Berikan password baru ini kepada admin. Mereka dapat menggantinya di menu Profil.</div>`,
      async onSubmit(form) { await Platform.save("admin_reset", { email: admin.email, password: form.password.value }); },
    });
  },

  async removeAdmin(admin) {
    if (!(await UI.confirm(`Hapus akun admin ${admin.name}? Akun ini tidak bisa login lagi.`, { title: "Hapus Admin", ok: "Hapus" }))) return;
    await this.save("admin_delete", { email: admin.email }).catch(e => UI.toast(e.message, "error"));
  },
};

Pages.academies = {
  render(root) {
    const list = Store.platform.academies;
    const total = k => list.reduce((n, a) => n + (a[k] || 0), 0);
    const active = list.filter(a => a.status === "Aktif").length;

    root.innerHTML = `
      <div class="cards">
        ${statCard("Academy", list.length, { note: `${active} aktif` })}
        ${statCard("Admin", total("admins"), { go: "admins" })}
        ${statCard("Pelatih", total("coaches"))}
        ${statCard("Atlet", total("athletes"))}
      </div>
      ${list.length ? "" : `<div class="alert alert-warning">Belum ada academy. Klik <b>+ Tambah Academy</b> untuk membuat academy pertama beserta admin-nya.</div>`}
      ${tableCard({
        title: "Daftar Academy",
        subtitle: "Setiap academy memiliki data anggota, jadwal, iuran, dan keuangan yang terpisah.",
        actions: `<button class="btn btn-primary" id="addAcademy">+ Tambah Academy</button>`,
        head: ["Academy", "Kode", "Admin", "Pelatih", "Atlet", "Status", "Aksi"],
        body: list.length ? list.map(a => `<tr>
            <td><div class="academy-cell">${Platform.logo(a)}<div><strong>${esc(a.name)}</strong><small>${esc([a.city, a.phone].filter(Boolean).join(" • ") || "-")}</small></div></div></td>
            <td><code>${esc(a.slug)}</code></td>
            <td>${a.admins}</td><td>${a.coaches}</td><td>${a.athletes}</td>
            <td>${badge(a.status, a.status === "Aktif" ? "green" : "red")}</td>
            <td class="col-actions"><div class="action-buttons">
              <button class="btn btn-small btn-secondary" data-edit="${esc(a.id)}">Edit</button>
              <button class="btn btn-small btn-secondary" data-logo="${esc(a.id)}">Logo</button>
              <button class="btn btn-small btn-secondary" data-link="${esc(a.id)}" title="Salin tautan login academy ini">Salin Tautan</button>
              <button class="btn btn-small btn-secondary" data-add-admin="${esc(a.id)}">+ Admin</button>
              <button class="btn btn-small ${a.status === "Aktif" ? "btn-danger" : "btn-success"}" data-toggle="${esc(a.id)}">${a.status === "Aktif" ? "Nonaktifkan" : "Aktifkan"}</button>
              ${a.admins + a.coaches + a.athletes === 0 ? `<button class="btn btn-small btn-danger" data-del="${esc(a.id)}">Hapus</button>` : ""}
            </div></td>
          </tr>`).join("") : emptyRow(7, "Belum ada academy."),
      })}`;

    $("#addAcademy", root).onclick = () => Platform.academyForm(null);
    const by = (attr, fn) => $$(`[${attr}]`, root).forEach(b => (b.onclick = () => fn(Platform.academy(b.getAttribute(attr)))));
    by("data-edit", a => Platform.academyForm(a));
    by("data-logo", a => Platform.logoForm(a));
    by("data-link", a => Platform.copyLink(a));
    by("data-add-admin", a => Platform.adminForm(null, a.id));
    by("data-toggle", a => Platform.toggleAcademy(a));
    by("data-del", a => Platform.removeAcademy(a));
  },
};

const AdminFilter = { academy: "" };

Pages.admins = {
  render(root) {
    const f = AdminFilter;
    const list = Store.platform.admins.filter(u => !f.academy || u.academyId === f.academy);
    root.innerHTML = tableCard({
      title: "Admin Academy",
      subtitle: "Admin mengelola satu academy dan membuatkan akun pelatih & atlet.",
      actions: `<button class="btn btn-primary" id="addAdmin">+ Tambah Admin</button>`,
      filters: UI.field("Academy", `<select id="adminAcademy">${options(Store.platform.academies.map(a => [a.id, a.name]), f.academy, "Semua Academy")}</select>`),
      head: ["Nama", "Email", "No. Telepon", "Academy", "Status", "Aksi"],
      body: list.length ? list.map(u => `<tr>
          <td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td><td>${esc(u.phone || "-")}</td>
          <td>${esc(Platform.academyName(u.academyId))}</td>
          <td>${badge(u.status === "Tidak Aktif" ? "Tidak Aktif" : "Aktif", u.status === "Tidak Aktif" ? "red" : "green")}</td>
          <td class="col-actions"><div class="action-buttons">
            <button class="btn btn-small btn-secondary" data-edit="${esc(u.email)}">Edit</button>
            <button class="btn btn-small btn-secondary" data-reset="${esc(u.email)}">Reset Password</button>
            <button class="btn btn-small btn-danger" data-del="${esc(u.email)}">Hapus</button>
          </div></td>
        </tr>`).join("") : emptyRow(6, "Belum ada admin."),
    });
    $("#addAdmin", root).onclick = () => Platform.adminForm(null, f.academy);
    $("#adminAcademy", root).onchange = e => { f.academy = e.target.value; App.render(); };
    const find = email => Store.platform.admins.find(u => u.email === email);
    $$("[data-edit]", root).forEach(b => (b.onclick = () => Platform.adminForm(find(b.dataset.edit))));
    $$("[data-reset]", root).forEach(b => (b.onclick = () => Platform.resetAdmin(find(b.dataset.reset))));
    $$("[data-del]", root).forEach(b => (b.onclick = () => Platform.removeAdmin(find(b.dataset.del))));
  },
};

/* ---------------------------------------------------------------- Admin academy */

Pages.academy = {
  render(root) {
    const a = Store.academy;
    if (!a) { root.innerHTML = `<div class="card">Data academy tidak tersedia.</div>`; return; }
    const users = Store.state.users;
    const count = role => users.filter(u => u.role === role).length;
    const link = Platform.registerLink(a);
    root.innerHTML = `
      <div class="card profile-card">
        <div class="profile-head">
          ${Platform.logo(a, "academy-logo academy-logo-lg")}
          <div><h2>${esc(a.name)}</h2><p>${esc(a.city || "Kota belum diisi")}</p></div>
          <div class="action-buttons" style="margin-left:auto">
            <button class="btn btn-secondary" id="editLogo">Ganti Logo</button>
            <button class="btn btn-primary" id="editAcademy">Edit Profil</button>
          </div>
        </div>
        <div class="profile-rows">
          <div class="profile-row"><span>Nama Academy</span><b>${esc(a.name)}</b></div>
          <div class="profile-row"><span>Kota</span><b>${esc(a.city || "-")}</b></div>
          <div class="profile-row"><span>No. Telepon</span><b>${esc(a.phone || "-")}</b></div>
          <div class="profile-row"><span>Kode Academy</span><b><code>${esc(a.slug)}</code></b></div>
          <div class="profile-row"><span>Anggota</span><b>${count("Admin")} admin • ${count("Pelatih")} pelatih • ${count("Atlet")} atlet</b></div>
        </div>
      </div>
      <div class="card">
        <div class="section-title">${Store.info?.allowRegister ? "Tautan Pendaftaran" : "Tautan Login Academy"}</div>
        <p class="muted">${Store.info?.allowRegister
          ? "Bagikan tautan ini ke atlet dan pelatih. Formulir daftar akan langsung memilih academy Anda dan menampilkan logonya. Akun baru muncul di menu <b>Anggota</b> dengan status Pending untuk Anda aktifkan."
          : "Akun atlet dan pelatih dibuat oleh Admin di menu <b>Anggota</b> (Tambah Member). Bagikan tautan ini beserta email & password awalnya; halaman login akan menampilkan nama dan logo academy Anda."}</p>
        <div class="reg-link-box"><input id="regLink" readonly value="${esc(link)}"><button class="btn btn-primary" id="copyLink">Salin</button></div>
      </div>
      <div class="notice">Kode academy dan status aktif diatur oleh pengelola platform (Super Admin).</div>`;
    $("#editAcademy", root).onclick = () => this.form(a);
    $("#editLogo", root).onclick = () => Platform.logoForm(a);
    $("#copyLink", root).onclick = () => Platform.copyLink(a);
    $("#regLink", root).onfocus = e => e.target.select();
  },

  form(a) {
    UI.modal({
      title: "Edit Profil Academy", subtitle: `Kode: ${a.slug}`,
      body: `${UI.field("Nama Academy", `<input name="name" value="${esc(a.name)}" maxlength="160" required>`)}
        <div class="form-grid-2">
          ${UI.field("Kota", `<input name="city" value="${esc(a.city || "")}" maxlength="120">`)}
          ${UI.field("No. Telepon", `<input name="phone" type="tel" value="${esc(a.phone || "")}" maxlength="40">`)}
        </div>`,
      async onSubmit(form, d) {
        await Platform.save("academy_profile", { name: d.name, city: d.city, phone: d.phone, version: a.version });
      },
    });
  },
};
