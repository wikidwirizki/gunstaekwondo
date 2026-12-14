/* Atlet Center (Admin) & Atlet Binaan (Pelatih), termasuk detail perkembangan atlet. */
"use strict";

const AthleteFilter = { q: "", dojang: "", belt: "", status: "", coachDojang: "" };

function physical(a) {
  const h = Number(a.height), w = Number(a.weight);
  if (!h && !w) return '<span class="muted">-</span>';
  const bmi = h && w ? (w / ((h / 100) ** 2)).toFixed(1) : null;
  return `${h ? h + " cm" : "-"} / ${w ? w + " kg" : "-"}${bmi ? `<small class="muted d-block">BMI ${bmi}</small>` : ""}`;
}

function attendanceCell(email) {
  const r = Store.attendanceRate(email);
  if (r === null) return '<span class="muted">-</span>';
  const tone = r >= 80 ? "green" : r >= 60 ? "amber" : "red";
  return `<div class="progress progress-${tone}"><i style="width:${r}%"></i></div><small>${r}%</small>`;
}

Pages.athletes = {
  render(root) {
    if (Store.me.role === "Admin") return this.admin(root);
    return this.coach(root);
  },

  admin(root) {
    const all = Store.athletes();
    const f = AthleteFilter;
    const list = all.filter(a =>
      (!f.q || lc(a.name + " " + a.email).includes(lc(f.q))) &&
      (!f.dojang || a.contingentId === f.dojang) &&
      (!f.belt || (a.belt || "Putih") === f.belt) &&
      (!f.status || (a.status || "Aktif") === f.status));
    const rates = all.map(a => Store.attendanceRate(a.email)).filter(r => r !== null);
    const avg = rates.length ? Math.round(rates.reduce((x, y) => x + y, 0) / rates.length) : 0;
    const upcomingT = Store.state.tournaments.filter(t => !["Selesai", "Dibatalkan"].includes(t.status)).length;

    root.innerHTML = `
      <div class="hero"><div><div class="eyebrow">Data Atlet</div><h1>Manajemen Atlet</h1><p>Pusat pengelolaan profil, kesiapan latihan, kehadiran, dan perkembangan atlet.</p></div>
        <button class="btn btn-primary" id="addAthlete">+ Tambah Atlet</button></div>
      <div class="cards">
        ${statCard("Total Atlet", all.length, { note: "Terdaftar di sistem" })}
        ${statCard("Atlet Aktif", all.filter(a => (a.status || "Aktif") === "Aktif").length, { note: "Keanggotaan aktif" })}
        ${statCard("Kehadiran Rata-rata", avg + "%", { note: "Berdasarkan catatan kehadiran" })}
        ${statCard("Agenda Turnamen", upcomingT, { note: "Belum selesai", go: "tournament" })}
      </div>
      ${tableCard({
        title: "Daftar Atlet", subtitle: "Pilih atlet untuk melihat ringkasan dan perkembangan.",
        actions: `<button class="btn btn-secondary" id="exportAthletes">Export Atlet</button>`,
        filters: `
          ${UI.field("Cari atlet", `<input id="acSearch" type="search" placeholder="Nama atau email..." value="${esc(f.q)}">`)}
          ${UI.field("Dojang", `<select id="acDojang">${options(Store.state.dojang.map(d => [d.id, d.name]), f.dojang, "Semua Dojang")}</select>`)}
          ${UI.field("Sabuk", `<select id="acBelt">${options(APP.belts, f.belt, "Semua Sabuk")}</select>`)}
          ${UI.field("Status", `<select id="acStatus">${options(["Aktif", "Pending", "Tidak Aktif"], f.status, "Semua Status")}</select>`)}`,
        head: ["Atlet", "Sabuk", "Dojang", "Fisik", "Kehadiran", "Turnamen", "Status", "Aksi"],
        body: list.length ? list.map(a => `<tr>
            <td><div class="person"><span class="avatar-sm">${esc(initials(a.name))}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></div></div></td>
            <td>${esc(a.belt || "Putih")}</td><td>${esc(Store.dojangName(a.contingentId))}</td>
            <td>${physical(a)}</td><td>${attendanceCell(a.email)}</td>
            <td>${Store.tournamentsOf(a.email).length}</td><td>${badge(a.status || "Aktif")}</td>
            <td class="col-actions"><button class="btn btn-secondary btn-small" data-detail="${esc(a.email)}">Detail</button>
              <button class="btn btn-secondary btn-small" data-edit="${esc(a.email)}">Edit</button></td></tr>`).join("")
          : emptyRow(8, all.length ? "Tidak ada atlet yang cocok dengan filter." : "Belum ada atlet terdaftar."),
      })}`;

    const bind = (id, key) => $("#" + id, root).addEventListener(id === "acSearch" ? "input" : "change", e => { AthleteFilter[key] = e.target.value; App.render(); });
    bind("acSearch", "q"); bind("acDojang", "dojang"); bind("acBelt", "belt"); bind("acStatus", "status");
    $("#addAthlete", root).onclick = () => Membership.openForm(null, "Atlet");
    $("#exportAthletes", root).onclick = () => UI.downloadCSV(`atlet-${today()}.csv`, [
      ["Nama", "Email", "Telepon", "Sabuk", "Dojang", "Tinggi", "Berat", "Kehadiran", "Turnamen", "Status"],
      ...list.map(a => [a.name, a.email, a.phone, a.belt || "Putih", Store.dojangName(a.contingentId), a.height, a.weight,
        Store.attendanceRate(a.email) ?? "", Store.tournamentsOf(a.email).length, a.status || "Aktif"]),
    ]);
    $$("[data-detail]", root).forEach(b => (b.onclick = () => this.detail(b.dataset.detail)));
    $$("[data-edit]", root).forEach(b => (b.onclick = () => Membership.openForm(Store.user(b.dataset.edit))));
  },

  coach(root) {
    const f = AthleteFilter;
    const mine = Store.myAthletes();
    const list = mine.filter(a => !f.coachDojang || a.contingentId === f.coachDojang);
    root.innerHTML = tableCard({
      title: "Atlet Binaan Saya",
      actions: `<button class="btn btn-primary" id="pickAthletes">+ Pilih Atlet</button>`,
      filters: UI.field("Filter Dojang", `<select id="cDojang">${options(Store.state.dojang.map(d => [d.id, d.name]), f.coachDojang, "Semua Dojang")}</select>`),
      head: ["Nama", "Sabuk", "Tinggi", "Berat", "Dojang", "Status Anggota", "Kehadiran", "Aksi"],
      body: list.length ? list.map(a => `<tr>
          <td><div class="person"><span class="avatar-sm">${esc(initials(a.name))}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></div></div></td>
          <td>${esc(a.belt || "Putih")}</td><td>${a.height ? esc(a.height) + " cm" : "-"}</td><td>${a.weight ? esc(a.weight) + " kg" : "-"}</td>
          <td>${esc(Store.dojangName(a.contingentId))}</td><td>${badge(a.status || "Aktif")}</td><td>${attendanceCell(a.email)}</td>
          <td class="col-actions"><button class="btn btn-secondary btn-small" data-detail="${esc(a.email)}">Detail</button>
            <button class="btn btn-danger btn-small" data-remove="${esc(a.email)}">Lepas</button></td></tr>`).join("")
        : emptyRow(8, mine.length ? "Tidak ada atlet pada dojang ini." : "Belum ada atlet binaan. Klik \"+ Pilih Atlet\"."),
    });
    $("#cDojang", root).onchange = e => { AthleteFilter.coachDojang = e.target.value; App.render(); };
    $("#pickAthletes", root).onclick = () => this.picker();
    $$("[data-detail]", root).forEach(b => (b.onclick = () => this.detail(b.dataset.detail)));
    $$("[data-remove]", root).forEach(b => (b.onclick = async () => {
      const a = Store.user(b.dataset.remove);
      if (!(await UI.confirm(`Lepas ${a ? a.name : "atlet"} dari daftar atlet binaan Anda?`, { ok: "Lepas" }))) return;
      const athletes = Store.coachAthleteEmails().filter(e => e !== lc(b.dataset.remove));
      Store.run("coach_athletes_set", { athletes }, "Atlet dilepas dari daftar binaan.");
    }));
  },

  picker() {
    const chosen = new Set(Store.coachAthleteEmails());
    const row = a => `<label class="pick-item" data-dojang="${esc(a.contingentId || "")}">
        <input type="checkbox" name="athletes" value="${esc(lc(a.email))}" ${chosen.has(lc(a.email)) ? "checked" : ""}>
        <span class="avatar-sm">${esc(initials(a.name))}</span>
        <span><strong>${esc(a.name)}</strong><small>${esc(a.belt || "Putih")} • ${esc(Store.dojangName(a.contingentId))}</small></span></label>`;
    const athletes = Store.athletes();
    UI.modal({
      title: "Pilih Atlet Binaan",
      subtitle: "Centang atlet yang Anda bina.",
      body: `${UI.field("Filter Dojang", `<select id="pickerDojang">${options(Store.state.dojang.map(d => [d.id, d.name]), "", "Semua Dojang")}</select>`)}
        <input type="search" id="pickerSearch" class="mb" placeholder="Cari nama...">
        <div class="pick-list">${athletes.length ? athletes.map(row).join("") : '<div class="empty-state">Belum ada atlet terdaftar.</div>'}</div>`,
      submit: "Simpan",
      onOpen(form) {
        const apply = () => {
          const d = $("#pickerDojang", form).value, q = lc($("#pickerSearch", form).value);
          $$(".pick-item", form).forEach(el => { el.style.display = (!d || el.dataset.dojang === d) && (!q || lc(el.textContent).includes(q)) ? "" : "none"; });
        };
        $("#pickerDojang", form).onchange = apply;
        $("#pickerSearch", form).oninput = apply;
      },
      async onSubmit(form, data) {
        await Store.mutate("coach_athletes_set", { athletes: data.athletes || [] }, { message: "Daftar atlet binaan diperbarui." });
      },
    });
  },

  detail(email) {
    const a = Store.user(email);
    if (!a) return;
    const note = (Store.state.athlete_notes || {})[lc(email)] || {};
    const rate = Store.attendanceRate(email);
    const ready = (a.status || "Aktif") !== "Aktif" ? ["BELUM AKTIF", "gray"] : rate === null ? ["SIAP LATIHAN", "green"] : rate >= 75 ? ["SIAP TANDING", "green"] : rate >= 50 ? ["PERLU KONSISTENSI", "amber"] : ["PERLU PERHATIAN", "red"];
    const tournaments = Store.tournamentsOf(email).map(t => ({ date: t.date, text: `Turnamen ${t.name} — ${(t.participants.find(p => lc(p.email) === lc(email)) || {}).status || ""}` }));
    const timeline = list => {
      const items = list.sort((x, y) => String(y.date).localeCompare(x.date)).slice(0, 8);
      return items.length ? items.map(x => `<div class="timeline-item"><b>${esc(fmtDate(x.date))}</b><span>${esc(x.text)}</span></div>`).join("") : '<div class="empty-state">Belum ada aktivitas.</div>';
    };
    const canEdit = Store.me.role === "Admin" || Store.coachAthleteEmails().includes(lc(email));

    UI.modal({
      title: "Detail Atlet", subtitle: "Profil dan perkembangan atlet", wide: true,
      submit: canEdit ? "Simpan Perkembangan" : null, cancel: "Tutup",
      body: `
        <div class="profile-banner">
          <div class="avatar-xl">${esc(initials(a.name))}</div>
          <div><strong>${esc(a.name)}</strong><span>${esc(a.email)}</span><span>${esc(Store.dojangName(a.contingentId))}</span></div>
          <div class="readiness readiness-${ready[1]}">${ready[0]}</div>
        </div>
        <div class="detail-grid">
          <div class="detail-stat"><small>Sabuk</small><strong>${esc(a.belt || "Putih")}</strong></div>
          <div class="detail-stat"><small>Tinggi</small><strong>${a.height ? esc(a.height) + " cm" : "-"}</strong></div>
          <div class="detail-stat"><small>Berat</small><strong>${a.weight ? esc(a.weight) + " kg" : "-"}</strong></div>
          <div class="detail-stat"><small>Kehadiran</small><strong>${rate === null ? "-" : rate + "%"}</strong></div>
          <div class="detail-stat"><small>Turnamen</small><strong>${Store.tournamentsOf(email).length}</strong></div>
          <div class="detail-stat"><small>Status</small><strong>${esc(a.status || "Aktif")}</strong></div>
        </div>
        <h3 class="sub-title">Target &amp; Fokus Latihan</h3>
        <div class="form-grid-2">
          ${UI.field("Kategori", `<input name="category" placeholder="Contoh: Senior / -68 kg" value="${esc(note.category || "")}" ${canEdit ? "" : "disabled"}>`)}
          ${UI.field("Target", `<input name="target" placeholder="Contoh: Kejuaraan tingkat nasional" value="${esc(note.target || "")}" ${canEdit ? "" : "disabled"}>`)}
        </div>
        ${UI.field("Catatan Pelatih", `<textarea name="note" rows="4" placeholder="Fokus teknik, disiplin latihan, evaluasi, dan perkembangan..." ${canEdit ? "" : "disabled"}>${esc(note.note || "")}</textarea>`)}
        ${note.updatedAt ? `<small class="muted">Terakhir diperbarui ${esc(fmtDate(note.updatedAt))}${note.by ? " oleh " + esc(note.by) : ""}</small>` : ""}
        <h3 class="sub-title">Aktivitas Terbaru</h3>
        <div class="timeline" id="athleteTimeline"><div class="empty-state"><span class="mini-spinner"></span> Memuat aktivitas...</div></div>`,
      onOpen(form) {
        // Riwayat absensi & raport diambil langsung dari server (tidak disimpan di state).
        const opt = { loading: false, quiet: true };
        Promise.all([
          Store.call("attendance_list", { athlete: lc(email), limit: 10 }, opt),
          Store.call("assessments_list", { athlete: lc(email) }, opt),
        ]).then(([att, rpt]) => {
          const el = $("#athleteTimeline", form);
          if (!el) return;
          el.innerHTML = timeline([
            ...att.items.map(r => ({ date: r.date, text: `Kehadiran: ${r.status}` })),
            ...tournaments,
            ...rpt.items.map(r => ({ date: r.date, text: `Raport ${r.period}: ${r.finalScore} (${grade(r.finalScore)})` })),
          ]);
        }).catch(e => { const el = $("#athleteTimeline", form); if (el) el.innerHTML = `<div class="empty-state">${esc(e.message)}</div>`; });
      },
      async onSubmit(form, data) {
        await Store.mutate("note_save", { email: lc(email), category: data.category, target: data.target, note: data.note, version: note.version },
          { message: "Perkembangan atlet tersimpan." });
      },
    });
  },
};
