/* Turnamen: manajemen (Admin), atlet binaan (Pelatih), turnamen saya (Atlet). */
"use strict";

Pages.tournament = {
  render(root) {
    const role = Store.me.role;
    if (role === "Admin") return this.admin(root);
    return this.participantView(root, role);
  },

  admin(root) {
    const list = [...Store.state.tournaments].sort((a, b) => String(b.date).localeCompare(a.date));
    root.innerHTML = tableCard({
      title: "Tournament Management",
      actions: `<button class="btn btn-primary" id="addTournament">+ Tambah Turnamen</button>`,
      head: ["Nama Turnamen", "Tanggal", "Lokasi", "Status", "Peserta", "Hasil", "Aksi"],
      body: list.length ? list.map(t => {
        const p = t.participants || [];
        const wins = p.filter(x => x.status === "Menang").length;
        return `<tr><td><strong>${esc(t.name)}</strong></td><td>${esc(fmtDate(t.date))}</td><td>${esc(t.location || "-")}</td>
          <td>${badge(t.status)}</td><td>${p.length} atlet</td><td>${wins ? `${wins} menang` : '<span class="muted">-</span>'}</td>
          <td class="col-actions nowrap"><button class="btn btn-success btn-small" data-people="${esc(t.id)}">Atlet</button>
            <button class="btn btn-secondary btn-small" data-edit="${esc(t.id)}">Edit</button>
            <button class="btn btn-danger btn-small" data-del="${esc(t.id)}">Hapus</button></td></tr>`;
      }).join("") : emptyRow(7, "Belum ada turnamen."),
    });
    const find = id => Store.state.tournaments.find(t => t.id === id);
    $("#addTournament", root).onclick = () => this.form();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.form(find(b.dataset.edit))));
    $$("[data-people]", root).forEach(b => (b.onclick = () => this.participants(b.dataset.people)));
    $$("[data-del]", root).forEach(b => (b.onclick = async () => {
      const t = find(b.dataset.del);
      if (!(await UI.confirm(`Hapus turnamen ${t.name} beserta daftar pesertanya?`, { ok: "Hapus" }))) return;
      Store.state.tournaments = Store.state.tournaments.filter(x => x.id !== t.id);
      Store.save("tournaments", "Turnamen dihapus.");
    }));
  },

  form(t) {
    UI.modal({
      title: t ? "Edit Turnamen" : "Tambah Turnamen",
      body: `${UI.field("Nama Turnamen", `<input name="name" value="${esc(t?.name || "")}" placeholder="Contoh: Kejurda Banten 2027" required>`)}
        <div class="form-grid-2">
          ${UI.field("Tanggal", `<input name="date" type="date" value="${esc(t?.date || "")}" required>`)}
          ${UI.field("Status", `<select name="status">${options(APP.tournamentStatus, t?.status || "Pendaftaran")}</select>`)}
        </div>
        ${UI.field("Lokasi", `<input name="location" value="${esc(t?.location || "")}" placeholder="Kota / GOR">`)}
        ${UI.field("Keterangan", `<textarea name="description" rows="3" placeholder="Biaya pendaftaran, batas waktu, kategori yang dibuka...">${esc(t?.description || "")}</textarea>`)}`,
      async onSubmit(form, d) {
        if (t) Object.assign(t, d);
        else Store.state.tournaments.push({ id: "trn-" + uid(), ...d, participants: [] });
        if (!(await Store.save("tournaments", t ? "Turnamen diperbarui." : "Turnamen ditambahkan."))) return false;
      },
    });
  },

  participants(id) {
    const t = Store.state.tournaments.find(x => x.id === id);
    if (!t) return;
    t.participants = t.participants || [];
    let editing = -1;

    const modal = UI.modal({
      title: "Atlet Turnamen", subtitle: `${t.name} • ${fmtDate(t.date)} • ${t.location || "-"}`,
      wide: true, submit: null, cancel: "Tutup",
      body: `<div id="pInner"></div>`,
    });

    const draw = () => {
      const inner = $("#pInner", modal.el);
      const taken = t.participants.map((p, i) => i !== editing && lc(p.email));
      const athletes = Store.athletes().filter(a => !taken.includes(lc(a.email)));
      const cur = t.participants[editing] || {};
      inner.innerHTML = `
        <div class="participant-form">
          ${UI.field("Atlet", `<select id="pAthlete">${options(athletes.map(a => [lc(a.email), `${a.name} — ${a.belt || "Putih"}`]), lc(cur.email), "Pilih atlet")}</select>`)}
          ${UI.field("Kategori yang Diikuti", `<input id="pCategory" placeholder="Contoh: Kyorugi Senior Putra -68 kg" value="${esc(cur.category || "")}">`)}
          ${UI.field("Status", `<select id="pStatus">${options(APP.participantStatus, cur.status || "Terdaftar")}</select>`)}
          <div class="participant-actions">
            ${editing >= 0 ? `<button type="button" class="btn btn-secondary" id="pCancel">Batal</button>` : ""}
            <button type="button" class="btn btn-primary" id="pSave">${editing >= 0 ? "Simpan Perubahan" : "+ Tambah Atlet"}</button>
          </div>
        </div>
        <div class="table-wrapper"><table><thead><tr><th>Atlet</th><th>Dojang</th><th>Kategori</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
        ${t.participants.length ? t.participants.map((p, i) => {
          const a = Store.user(p.email);
          return `<tr${i === editing ? ' class="row-editing"' : ""}><td><strong>${esc(a ? a.name : p.email)}</strong></td><td>${esc(a ? Store.dojangName(a.contingentId) : "-")}</td>
            <td>${esc(p.category)}</td><td>${badge(p.status)}</td>
            <td class="nowrap"><button type="button" class="btn btn-secondary btn-small" data-pedit="${i}">Edit</button>
              <button type="button" class="btn btn-danger btn-small" data-pdel="${i}">Hapus</button></td></tr>`;
        }).join("") : emptyRow(5, "Belum ada atlet terdaftar.")}
        </tbody></table></div>`;

      $("#pSave", inner).onclick = async () => {
        const email = $("#pAthlete", inner).value, category = $("#pCategory", inner).value.trim(), status = $("#pStatus", inner).value;
        if (!email || !category) return UI.toast("Pilih atlet dan isi kategori.", "warning");
        const data = { email, category, status };
        if (editing >= 0) t.participants[editing] = data; else t.participants.push(data);
        editing = -1;
        if (await Store.save("tournaments", "Daftar peserta diperbarui.")) {
          const fresh = Store.state.tournaments.find(x => x.id === id);
          if (fresh) t.participants = fresh.participants || [];
        }
        draw();
      };
      const cancel = $("#pCancel", inner);
      if (cancel) cancel.onclick = () => { editing = -1; draw(); };
      $$("[data-pedit]", inner).forEach(b => (b.onclick = () => { editing = Number(b.dataset.pedit); draw(); }));
      $$("[data-pdel]", inner).forEach(b => (b.onclick = async () => {
        const p = t.participants[Number(b.dataset.pdel)];
        if (!(await UI.confirm(`Hapus ${Store.userName(p.email)} dari turnamen ini?`, { ok: "Hapus" }))) return;
        t.participants.splice(Number(b.dataset.pdel), 1);
        editing = -1;
        await Store.save("tournaments", "Peserta dihapus.");
        const fresh = Store.state.tournaments.find(x => x.id === id);
        if (fresh) t.participants = fresh.participants || [];
        draw();
      }));
    };
    // Simpan menimpa Store.state, jadi rujukan `t` diperbarui setelah setiap penyimpanan.
    draw();
  },

  participantView(root, role) {
    const emails = role === "Pelatih" ? Store.coachAthleteEmails() : [lc(Store.me.email)];
    const rows = [];
    Store.state.tournaments.forEach(t => (t.participants || []).forEach(p => {
      if (emails.includes(lc(p.email))) rows.push({ t, p });
    }));
    rows.sort((a, b) => String(b.t.date).localeCompare(a.t.date));
    const open = Store.state.tournaments.filter(t => t.status === "Pendaftaran");
    const head = role === "Pelatih" ? ["Nama Turnamen", "Tanggal", "Lokasi", "Atlet Binaan", "Kategori", "Status Turnamen", "Hasil"]
      : ["Nama Turnamen", "Tanggal", "Lokasi", "Kategori", "Status Turnamen", "Status Saya"];

    root.innerHTML = `
      ${tableCard({
        title: role === "Pelatih" ? "Turnamen Atlet Binaan" : "Turnamen Saya",
        head,
        body: rows.length ? rows.map(({ t, p }) => `<tr><td><strong>${esc(t.name)}</strong></td><td>${esc(fmtDate(t.date))}</td><td>${esc(t.location || "-")}</td>
          ${role === "Pelatih" ? `<td>${esc(Store.userName(p.email))}</td>` : ""}<td>${esc(p.category)}</td><td>${badge(t.status)}</td><td>${badge(p.status)}</td></tr>`).join("")
          : emptyRow(head.length, role === "Pelatih" ? "Belum ada atlet binaan yang terdaftar di turnamen." : "Anda belum terdaftar di turnamen."),
      })}
      <div class="card"><div class="section-title">Turnamen Membuka Pendaftaran</div>
        ${open.length ? open.map(t => `<div class="list-item"><div class="date-chip red"><b>${parseDate(t.date)?.getDate() ?? "-"}</b><span>${MONTHS[parseDate(t.date)?.getMonth()] ?? ""}</span></div>
          <div><strong>${esc(t.name)}</strong><small>${esc(fmtDate(t.date))} | ${esc(t.location || "-")}${t.description ? " | " + esc(t.description) : ""}</small></div></div>`).join("")
          : '<div class="empty-state">Tidak ada turnamen yang sedang membuka pendaftaran.</div>'}
        <small class="muted">Pendaftaran atlet ke turnamen dilakukan oleh Admin. Hubungi pelatih Anda untuk ikut serta.</small>
      </div>`;
  },
};
