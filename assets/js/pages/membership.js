/* Membership (akun Atlet/Pelatih) dan Manajemen Dojang — khusus Admin. */
"use strict";

const MemberFilter = { role: "", status: "" };

const Membership = {
  openForm(user, defaultRole = "Atlet") {
    const edit = !!user;
    const u = user || { role: defaultRole, status: "Aktif", belt: "Putih" };
    UI.modal({
      title: edit ? "Edit Member" : (defaultRole === "Atlet" ? "Tambah Atlet" : "Tambah Member"),
      subtitle: edit ? u.email : "Akun baru langsung dapat dipakai untuk login.",
      body: `
        ${UI.field("Nama", `<input name="name" value="${esc(u.name || "")}" required>`)}
        <div class="form-grid-2">
          ${UI.field("Email", `<input name="email" type="email" value="${esc(u.email || "")}" ${edit ? "disabled" : "required"}>`, edit ? "Email tidak dapat diubah oleh Admin." : "")}
          ${UI.field("No. Telepon", `<input name="phone" type="tel" value="${esc(u.phone || "")}">`)}
        </div>
        <div class="form-grid-2">
          ${UI.field("Role", `<select name="role">${options(edit && u.role === "Admin" ? ["Admin", "Pelatih", "Atlet"] : ["Atlet", "Pelatih"], u.role)}</select>`)}
          ${UI.field("Status", `<select name="status">${options(["Aktif", "Pending", "Tidak Aktif"], u.status || "Aktif")}</select>`)}
        </div>
        ${edit ? "" : UI.field("Password Akun", UI.password("password", { placeholder: "Minimal 6 karakter", required: true }))}
        <div class="form-grid-2">
          ${UI.field("Dojang", `<select name="contingentId">${options(Store.state.dojang.map(d => [d.id, d.name]), u.contingentId, "Belum ditentukan")}</select>`)}
          ${UI.field("Sabuk", `<select name="belt">${options(APP.belts, u.belt || "Putih")}</select>`, "Hanya berlaku untuk atlet.")}
        </div>
        <div class="form-grid-2">
          ${UI.field("Tinggi Badan (cm)", `<input name="height" type="number" min="50" max="250" value="${esc(u.height || "")}">`)}
          ${UI.field("Berat Badan (kg)", `<input name="weight" type="number" min="10" max="250" value="${esc(u.weight || "")}">`)}
        </div>`,
      async onSubmit(form, d) {
        const payload = { user: { name: d.name, email: d.email, phone: d.phone, role: d.role, status: d.status, contingentId: d.contingentId, belt: d.belt, height: d.height, weight: d.weight } };
        if (edit) payload.originalEmail = u.email;
        else payload.password = form.password.value;
        const res = await Store.call("save_member", payload, { quiet: true });
        UI.toast(res.message || "Data member tersimpan.", "success");
      },
    });
  },

  resetPassword(user) {
    UI.modal({
      title: "Reset Password", subtitle: `${user.name} (${user.email})`, submit: "Reset Password",
      body: `${UI.field("Password Baru", UI.password("password", { placeholder: "Minimal 6 karakter", required: true }))}
             <div class="notice">Berikan password baru ini kepada member. Mereka dapat menggantinya di menu Profile.</div>`,
      async onSubmit(form) {
        const res = await Store.call("admin_reset_password", { email: user.email, password: form.password.value }, { quiet: true });
        UI.toast(res.message, "success");
      },
    });
  },

  async remove(user) {
    if (!(await UI.confirm(`Hapus akun ${user.name}? Akun tidak dapat login lagi. Riwayat iuran & raport tetap tersimpan.`, { title: "Hapus Member", ok: "Hapus" }))) return;
    const res = await Store.call("delete_user", { email: user.email }).catch(() => null);
    if (res) UI.toast(res.message, "success");
  },
};

Pages.membership = {
  render(root) {
    const f = MemberFilter;
    const all = Store.state.users.filter(u => lc(u.email) !== lc(Store.me.email));
    const list = all.filter(u => (!f.role || u.role === f.role) && (!f.status || (u.status || "Aktif") === f.status));
    const pending = all.filter(u => u.status === "Pending").length;

    root.innerHTML = `
      ${pending ? `<div class="alert alert-warning">${pending} akun baru menunggu aktivasi. Klik <b>Aktifkan</b> untuk menyetujui.</div>` : ""}
      ${tableCard({
        title: "Data Membership",
        actions: `<button class="btn btn-primary" id="addMember">+ Tambah Member</button>`,
        filters: `<div class="notice wide">Data membership diambil dari akun yang terdaftar di sistem. Member baru yang mendaftar sebagai Atlet atau Pelatih otomatis muncul di sini.</div>
          ${UI.field("Role", `<select id="mRole">${options(["Atlet", "Pelatih", "Admin"], f.role, "Semua Role")}</select>`)}
          ${UI.field("Status", `<select id="mStatus">${options(["Aktif", "Pending", "Tidak Aktif"], f.status, "Semua Status")}</select>`)}`,
        head: ["Nama", "Email", "No. Telepon", "Role", "Dojang", "Tinggi", "Berat", "Status", "Aksi"],
        body: list.length ? list.map(u => `<tr>
            <td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td><td>${esc(u.phone || "-")}</td>
            <td>${badge(u.role, u.role === "Admin" ? "red" : u.role === "Pelatih" ? "blue" : "gray")}</td>
            <td>${esc(Store.dojangName(u.contingentId))}</td>
            <td>${u.height ? esc(u.height) + " cm" : "-"}</td><td>${u.weight ? esc(u.weight) + " kg" : "-"}</td>
            <td>${badge(u.status || "Aktif")}</td>
            <td class="col-actions nowrap">
              ${u.status === "Pending" ? `<button class="btn btn-success btn-small" data-activate="${esc(u.email)}">Aktifkan</button>` : ""}
              <button class="btn btn-secondary btn-small" data-edit="${esc(u.email)}">Edit</button>
              <button class="btn btn-warning btn-small" data-reset="${esc(u.email)}">Reset PW</button>
              <button class="btn btn-danger btn-small" data-del="${esc(u.email)}">Hapus</button></td></tr>`).join("")
          : emptyRow(9, "Belum ada member."),
      })}`;

    $("#addMember", root).onclick = () => Membership.openForm(null, "Atlet");
    $("#mRole", root).onchange = e => { MemberFilter.role = e.target.value; App.render(); };
    $("#mStatus", root).onchange = e => { MemberFilter.status = e.target.value; App.render(); };
    $$("[data-edit]", root).forEach(b => (b.onclick = () => Membership.openForm(Store.user(b.dataset.edit))));
    $$("[data-reset]", root).forEach(b => (b.onclick = () => Membership.resetPassword(Store.user(b.dataset.reset))));
    $$("[data-del]", root).forEach(b => (b.onclick = () => Membership.remove(Store.user(b.dataset.del))));
    $$("[data-activate]", root).forEach(b => (b.onclick = async () => {
      const u = Store.user(b.dataset.activate);
      await Store.call("save_member", { originalEmail: u.email, user: { ...u, status: "Aktif" } }).catch(() => null);
      UI.toast(`${u.name} sekarang aktif.`, "success", "Member diaktifkan");
    }));
  },
};

Pages.dojang = {
  render(root) {
    const users = Store.state.users;
    root.innerHTML = tableCard({
      title: "Manajemen Dojang",
      actions: `<button class="btn btn-primary" id="addDojang">+ Tambah Dojang</button>`,
      filters: `<div class="notice wide">Dojang digunakan untuk mengelompokkan atlet berdasarkan daerah, klub, sekolah, atau asal kontingen.</div>`,
      head: ["Nama Dojang", "Daerah/Asal", "Pelatih", "Atlet", "Keterangan", "Aksi"],
      body: Store.state.dojang.length ? Store.state.dojang.map(d => {
        const coaches = users.filter(u => u.role === "Pelatih" && u.contingentId === d.id);
        const athletes = users.filter(u => u.role === "Atlet" && u.contingentId === d.id);
        return `<tr><td><strong>${esc(d.name)}</strong></td><td>${esc(d.region || "-")}</td>
          <td>${coaches.length ? coaches.map(c => esc(c.name)).join(", ") : '<span class="muted">-</span>'}</td>
          <td>${athletes.length}</td><td>${esc(d.description || "-")}</td>
          <td class="col-actions nowrap"><button class="btn btn-secondary btn-small" data-edit="${esc(d.id)}">Edit</button>
            <button class="btn btn-danger btn-small" data-del="${esc(d.id)}">Hapus</button></td></tr>`;
      }).join("") : emptyRow(6, "Belum ada dojang."),
    });
    $("#addDojang", root).onclick = () => this.form();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.form(Store.dojang(b.dataset.edit))));
    $$("[data-del]", root).forEach(b => (b.onclick = () => this.remove(b.dataset.del)));
  },

  form(d) {
    UI.modal({
      title: d ? "Edit Dojang" : "Tambah Dojang",
      body: `${UI.field("Nama Dojang", `<input name="name" placeholder="Contoh: Gun's Taekwondo Bintaro" value="${esc(d?.name || "")}" required>`)}
        ${UI.field("Daerah / Asal", `<input name="region" placeholder="Contoh: Tangerang Selatan" value="${esc(d?.region || "")}">`)}
        ${UI.field("Keterangan", `<textarea name="description" rows="3" placeholder="Alamat, jadwal tetap, atau catatan lain">${esc(d?.description || "")}</textarea>`)}`,
      async onSubmit(form, data) {
        const list = Store.state.dojang;
        if (list.some(x => lc(x.name) === lc(data.name) && x.id !== d?.id)) throw new Error("Nama dojang sudah dipakai.");
        if (d) Object.assign(d, data);
        else list.push({ id: "dojang-" + uid(), ...data });
        if (!(await Store.save("dojang", d ? "Dojang diperbarui." : "Dojang ditambahkan."))) return false;
      },
    });
  },

  async remove(id) {
    const d = Store.dojang(id);
    const used = Store.state.users.filter(u => u.contingentId === id).length;
    const msg = used ? `Dojang ${d.name} masih dipakai ${used} akun. Akun tersebut akan menjadi "Belum ditentukan". Lanjutkan?` : `Hapus dojang ${d.name}?`;
    if (!(await UI.confirm(msg, { title: "Hapus Dojang", ok: "Hapus" }))) return;
    Store.state.dojang = Store.state.dojang.filter(x => x.id !== id);
    Store.save("dojang", "Dojang dihapus.");
  },
};
