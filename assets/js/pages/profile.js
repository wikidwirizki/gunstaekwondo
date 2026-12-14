/* Profil pengguna & edit profil. */
"use strict";

Pages.profile = {
  render(root) {
    const me = Store.user(Store.me.email) || Store.me;
    const athlete = me.role === "Atlet";
    const rows = [
      ["Nama Lengkap", me.name],
      ["Email", me.email],
      ["No. Telepon", me.phone || "-"],
      ["Role", me.role],
    ];
    const member = !["Admin", "Super Admin"].includes(me.role);
    if (Store.academy) rows.push(["Academy", Store.academy.name]);
    if (member) rows.push(["Dojang", me.contingentId ? Store.dojangName(me.contingentId) : "Belum ditentukan"]);
    if (athlete) {
      rows.push(["Sabuk", me.belt || "Putih"], ["Tinggi Badan", me.height ? me.height + " cm" : "-"], ["Berat Badan", me.weight ? me.weight + " kg" : "-"]);
      rows.push(["Pelatih", Store.coachesOf(me.email).map(c => Store.userName(c)).join(", ") || "Belum ditentukan"]);
    }
    if (member) rows.push(["Status Keanggotaan", { html: badge(me.status || "Aktif") }]);
    if (me.createdAt) rows.push(["Terdaftar sejak", fmtDate(me.createdAt)]);

    root.innerHTML = `
      <div class="card profile-card">
        <div class="profile-head">
          <div class="avatar">${esc(initials(me.name))}</div>
          <div><h2>${esc(me.name)}</h2><p>${esc(me.role)}${athlete ? " • Sabuk " + esc(me.belt || "Putih") : ""}</p></div>
          <button class="btn btn-primary" id="editProfile">Edit Profil</button>
        </div>
        <div class="profile-rows">
          ${rows.map(([k, v]) => `<div class="profile-row"><span>${esc(k)}</span><b>${v && v.html ? v.html : esc(v)}</b></div>`).join("")}
        </div>
      </div>`;
    $("#editProfile", root).onclick = () => this.form(me);
  },

  form(me) {
    const athlete = me.role === "Atlet";
    UI.modal({
      title: "Edit Profil",
      body: `${UI.field("Nama Lengkap", `<input name="name" value="${esc(me.name)}" required>`)}
        <div class="form-grid-2">
          ${UI.field("Email", `<input name="email" type="email" value="${esc(me.email)}" required>`, "Mengganti email memerlukan password saat ini.")}
          ${UI.field("No. Telepon", `<input name="phone" type="tel" value="${esc(me.phone || "")}">`, "Dipakai untuk pemulihan akun.")}
        </div>
        ${!["Admin", "Super Admin"].includes(me.role) ? UI.field("Dojang", `<select name="contingentId">${options(Store.state.dojang.map(d => [d.id, d.name]), me.contingentId, "Belum ditentukan")}</select>`) : ""}
        ${athlete ? `<div class="form-grid-3">
          ${UI.field("Sabuk", `<select name="belt">${options(APP.belts, me.belt || "Putih")}</select>`)}
          ${UI.field("Tinggi Badan (cm)", `<input name="height" type="number" min="50" max="250" placeholder="Contoh: 176" value="${esc(me.height || "")}">`)}
          ${UI.field("Berat Badan (kg)", `<input name="weight" type="number" min="10" max="250" placeholder="Contoh: 70" value="${esc(me.weight || "")}">`)}
        </div>` : ""}
        <h3 class="sub-title">Ganti Password</h3>
        ${UI.field("Password Saat Ini", UI.password("currentPassword", { placeholder: "Wajib bila mengganti email/password", autocomplete: "current-password", minlength: 0 }))}
        <div class="form-grid-2">
          ${UI.field("Password Baru", UI.password("newPassword", { placeholder: "Kosongkan jika tidak diganti" }))}
          ${UI.field("Konfirmasi Password Baru", UI.password("confirmPassword", { placeholder: "Ulangi password baru" }))}
        </div>`,
      async onSubmit(form, d) {
        const newPassword = form.newPassword.value;
        if (newPassword && newPassword !== form.confirmPassword.value) throw new Error("Konfirmasi password baru tidak sama.");
        const changingEmail = lc(d.email) !== lc(me.email);
        if ((newPassword || changingEmail) && !form.currentPassword.value) throw new Error("Masukkan password saat ini untuk mengganti email atau password.");
        const payload = { name: d.name, email: d.email, phone: d.phone, currentPassword: form.currentPassword.value, newPassword };
        if (!["Admin", "Super Admin"].includes(me.role)) payload.contingentId = d.contingentId;
        if (athlete) Object.assign(payload, { belt: d.belt, height: d.height, weight: d.weight });
        const res = await Store.call("save_profile", payload, { quiet: true });
        App.buildMenu();
        $$("#menu [data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === App.page));
        UI.toast(res.message || "Profil berhasil diperbarui.", "success");
      },
    });
  },
};
