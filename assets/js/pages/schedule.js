/* Jadwal latihan (semua peran) dan Kehadiran (Pelatih). */
"use strict";

const ScheduleFilter = { when: "upcoming", page: 1, attSchedule: "", attDate: "" };

function scheduleParticipants(s) {
  const pool = Store.me.role === "Pelatih" ? Store.myAthletes() : Store.athletes();
  return pool.filter(a => !s.contingentId || a.contingentId === s.contingentId);
}

Pages.schedule = {
  render(root) {
    const me = Store.me;
    const role = me.role;
    const f = ScheduleFilter;
    // Jadwal mendatang sudah ada di state; riwayat dimuat per halaman dari server.
    let list, remote = null;
    if (f.when === "upcoming") {
      const t = today();
      list = Store.schedulesFor(me).filter(s => (s.date || "") >= t);
    } else {
      remote = Remote.load(`schedules:${f.when}:${f.page}`, "schedules_list", { when: f.when, page: f.page });
      list = remote.data ? remote.data.items : [];
    }

    const canEdit = role !== "Atlet";
    const head = role === "Admin" ? ["Tanggal", "Hari", "Waktu", "Kegiatan", "Pelatih", "Kelas", "Dojang", "Status", "Aksi"]
      : role === "Pelatih" ? ["Tanggal", "Hari", "Waktu", "Kegiatan", "Kelas", "Dojang", "Peserta", "Status", "Aksi"]
      : ["Tanggal", "Hari", "Waktu", "Kegiatan", "Pelatih", "Kelas", "Dojang", "Status"];

    const rows = list.map(s => {
      const cells = [
        `<strong>${esc(fmtDate(s.date))}</strong>`, esc(dayName(s.date)), esc(s.time || "-"), esc(s.type || "Latihan Reguler"),
      ];
      if (role !== "Pelatih") cells.push(esc(Store.userName(s.coachEmail)));
      cells.push(esc(s.className || "Semua Member"), esc(s.contingentId ? Store.dojangName(s.contingentId) : "Semua Dojang"));
      if (role === "Pelatih") cells.push(`${scheduleParticipants(s).length} atlet`);
      cells.push(badge(s.status || "Terjadwal"));
      if (canEdit) {
        cells.push(`<span class="nowrap">
          ${role === "Pelatih" ? `<button class="btn btn-success btn-small" data-att="${esc(s.id)}">Absen</button>` : ""}
          <button class="btn btn-secondary btn-small" data-edit="${esc(s.id)}">Edit</button>
          <button class="btn btn-danger btn-small" data-del="${esc(s.id)}">Hapus</button></span>`);
      }
      return `<tr>${cells.map((c, i) => `<td${canEdit && i === cells.length - 1 ? ' class="col-actions"' : ""}>${c}</td>`).join("")}</tr>`;
    }).join("");

    root.innerHTML = tableCard({
      title: role === "Admin" ? "Training Scheduling" : "Jadwal Latihan Saya",
      actions: canEdit ? `<button class="btn btn-primary" id="addSchedule">+ Tambah Jadwal</button>` : "",
      filters: UI.field("Tampilkan", `<select id="sWhen">${options([["upcoming", "Akan datang"], ["past", "Sudah lewat"], ["all", "Semua"]], ScheduleFilter.when)}</select>`),
      head,
      body: (remote && remoteRows(remote, head.length, "Belum ada jadwal.")) || rows
        || emptyRow(head.length, "Belum ada jadwal yang akan datang."),
    }) + (remote ? pager(remote.data, "sched") : "");

    $("#sWhen", root).onchange = e => { f.when = e.target.value; f.page = 1; App.render(); };
    bindPager(root, "sched", p => { f.page = p; App.render(); });
    const findS = id => list.find(s => s.id === id);
    if (!canEdit) return;
    $("#addSchedule", root).onclick = () => this.form();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.form(findS(b.dataset.edit))));
    $$("[data-del]", root).forEach(b => (b.onclick = () => this.remove(findS(b.dataset.del))));
    $$("[data-att]", root).forEach(b => (b.onclick = () => {
      const s = findS(b.dataset.att);
      ScheduleFilter.attSchedule = s.id;
      ScheduleFilter.attDate = s.date || today();
      App.go("attendance");
    }));
  },

  form(s) {
    const me = Store.me;
    const isCoach = me.role === "Pelatih";
    const coaches = Store.coaches();
    UI.modal({
      title: s ? "Edit Jadwal" : "Tambah Jadwal",
      body: `
        ${UI.field("Jenis Kegiatan", `<select name="type">${options(APP.scheduleTypes, s?.type || "Latihan Reguler")}</select>`)}
        <div class="form-grid-2">
          ${UI.field("Tanggal", `<input name="date" type="date" value="${esc(s?.date || today())}" required>`)}
          ${UI.field("Waktu", `<input name="time" placeholder="16:00 - 18:00" value="${esc(s?.time || "")}" required>`)}
        </div>
        ${isCoach ? "" : UI.field("Pelatih", `<select name="coachEmail" required>${options(coaches.map(c => [lc(c.email), c.name]), lc(s?.coachEmail), "Pilih pelatih")}</select>`, coaches.length ? "" : "Belum ada akun pelatih. Tambahkan lewat Membership.")}
        <div class="form-grid-2">
          ${UI.field("Kelas", `<input name="className" placeholder="Atlet / Pemula / Menengah" value="${esc(s?.className || "")}">`)}
          ${UI.field("Dojang", `<select name="contingentId">${options(Store.state.dojang.map(d => [d.id, d.name]), s?.contingentId, "Semua Dojang")}</select>`)}
        </div>
        ${UI.field("Status", `<select name="status">${options(APP.scheduleStatus, s?.status || "Terjadwal")}</select>`)}
        ${s ? "" : `<label class="check"><input type="checkbox" name="repeat" value="weekly"> Ulangi setiap minggu selama</label>
          <select name="weeks" class="inline-select">${options([2, 4, 8, 12].map(n => [n, n + " minggu"]), 4)}</select>`}`,
      async onSubmit(form, d) {
        const payload = {
          id: s?.id || "", version: s?.version, type: d.type, date: d.date, time: d.time,
          coachEmail: isCoach ? lc(me.email) : d.coachEmail, className: d.className || "Semua Member",
          contingentId: d.contingentId, status: d.status,
          repeatWeeks: !s && d.repeat && d.repeat.length ? Number(d.weeks) : 1,
        };
        await Store.mutate("schedule_save", payload, { message: s ? "Jadwal diperbarui." : "Jadwal ditambahkan." });
      },
    });
  },

  async remove(s) {
    if (!(await UI.confirm("Hapus jadwal ini? Data kehadiran pada jadwal ini juga akan dihapus.", { ok: "Hapus" }))) return;
    Store.run("schedule_delete", { id: s.id, version: s.version }, "Jadwal dihapus.");
  },
};

Pages.attendance = {
  render(root) {
    const mine = Store.schedulesFor(Store.me).sort((a, b) => String(b.date).localeCompare(a.date));
    const f = ScheduleFilter;
    if (!mine.some(s => s.id === f.attSchedule)) {
      const next = Store.upcoming(mine)[0] || mine[0];
      f.attSchedule = next ? next.id : "";
      f.attDate = next ? next.date : today();
    }
    if (!f.attDate) f.attDate = today();
    const schedule = mine.find(s => s.id === f.attSchedule);
    const athletes = schedule ? scheduleParticipants(schedule) : [];
    const entry = schedule ? this.entry() : { data: { items: [] } };
    const items = entry.data ? entry.data.items : [];
    const rec = email => items.find(r => lc(r.athleteEmail) === lc(email));
    const filled = athletes.filter(a => rec(a.email)).length;

    let body;
    if (!mine.length) body = emptyRow(6, "Belum ada jadwal. Buat jadwal latihan terlebih dahulu.");
    else if (!athletes.length) body = emptyRow(6, "Belum ada atlet binaan untuk jadwal ini.");
    else if (!entry.data) body = remoteRows(entry, 6, "");
    else body = athletes.map(a => {
      const r = rec(a.email);
      return `<tr><td><div class="person"><span class="avatar-sm">${esc(initials(a.name))}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></div></div></td>
        <td>${esc(Store.dojangName(a.contingentId))}</td><td>${esc(a.belt || "Putih")}</td>
        <td>${Store.attendanceRate(a.email) ?? "-"}${Store.attendanceRate(a.email) === null ? "" : "%"}</td>
        <td><div class="seg" role="group" aria-label="Status kehadiran ${esc(a.name)}">${APP.attendanceStatus.map(st =>
          `<button type="button" class="seg-btn seg-${lc(st)}${r?.status === st ? " active" : ""}" data-email="${esc(a.email)}" data-status="${st}">${st}</button>`).join("")}</div></td>
        <td>${r ? `<small class="muted">Tersimpan ${new Date(r.updatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</small>` : '<span class="badge badge-gray">Belum diisi</span>'}</td></tr>`;
    }).join("");

    root.innerHTML = `
      <div class="cards cards-3">
        ${statCard("Atlet pada jadwal", athletes.length)}
        ${statCard("Sudah diabsen", `${filled}/${athletes.length}`)}
        ${statCard("Hadir", athletes.filter(a => rec(a.email)?.status === "Hadir").length, { tone: "green" })}
      </div>
      ${tableCard({
        title: "Kehadiran Atlet Binaan", subtitle: "Klik status untuk menyimpan otomatis.",
        actions: athletes.length ? `<button class="btn btn-success" id="allPresent">Tandai semua Hadir</button>` : "",
        filters: `${UI.field("Jadwal", `<select id="attSchedule">${options(mine.map(s => [s.id, `${fmtDate(s.date)} | ${s.time} | ${s.className || s.type}`]), f.attSchedule, mine.length ? undefined : "Belum ada jadwal")}</select>`)}
          ${UI.field("Tanggal", `<input id="attDate" type="date" value="${esc(f.attDate)}">`)}`,
        head: ["Nama Atlet", "Dojang", "Sabuk", "Kehadiran", "Status", "Keterangan"],
        body,
      })}`;

    $("#attSchedule", root).onchange = e => {
      f.attSchedule = e.target.value;
      f.attDate = (mine.find(s => s.id === f.attSchedule) || {}).date || today();
      App.render();
    };
    $("#attDate", root).onchange = e => { f.attDate = e.target.value || today(); App.render(); };
    $$("[data-status]", root).forEach(b => (b.onclick = () => this.set([b.dataset.email], b.dataset.status)));
    const all = $("#allPresent", root);
    if (all) all.onclick = () => this.set(athletes.filter(a => !rec(a.email)).map(a => a.email), "Hadir");
  },

  /** Absensi jadwal + tanggal terpilih (dimuat dari server, disimpan di cache). */
  entry() {
    const f = ScheduleFilter;
    return Remote.load(`att:${f.attSchedule}:${f.attDate}`, "attendance_list", { scheduleId: f.attSchedule, date: f.attDate });
  },

  async set(emails, status) {
    if (!emails.length) return UI.toast("Semua atlet sudah diabsen.", "info");
    const f = ScheduleFilter;
    const entry = this.entry();
    if (!entry.data) return;
    // Tampilkan langsung (optimistis), lalu simpan ke server.
    const prev = entry.data.items;
    const next = prev.filter(r => !emails.map(lc).includes(lc(r.athleteEmail)));
    emails.forEach(e => next.push({ ...(prev.find(r => lc(r.athleteEmail) === lc(e)) || {}), athleteEmail: lc(e), status, updatedAt: new Date().toISOString() }));
    entry.data = { items: next };
    App.render();
    try {
      const res = await Store.call("attendance_set", { scheduleId: f.attSchedule, date: f.attDate, entries: emails.map(email => ({ email, status })) }, { loading: false });
      const saved = res.items || [];
      entry.data = { items: next.filter(r => !saved.some(x => x.athleteEmail === r.athleteEmail)).concat(saved) };
    } catch {
      entry.data = { items: prev };
    }
    App.render();
  },
};
