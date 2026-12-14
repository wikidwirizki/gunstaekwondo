/* Jadwal latihan (semua peran) dan Kehadiran (Pelatih). */
"use strict";

const ScheduleFilter = { when: "upcoming", attSchedule: "", attDate: "" };

function scheduleParticipants(s) {
  const pool = Store.me.role === "Pelatih" ? Store.myAthletes() : Store.athletes();
  return pool.filter(a => !s.contingentId || a.contingentId === s.contingentId);
}

Pages.schedule = {
  render(root) {
    const me = Store.me;
    const role = me.role;
    const t = today();
    let list = Store.schedulesFor(me);
    if (ScheduleFilter.when === "upcoming") list = list.filter(s => (s.date || "") >= t);
    if (ScheduleFilter.when === "past") list = list.filter(s => (s.date || "") < t);
    list = [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) * (ScheduleFilter.when === "past" ? -1 : 1));

    const canEdit = role !== "Atlet";
    const head = role === "Admin" ? ["Tanggal", "Hari", "Waktu", "Kegiatan", "Pelatih", "Kelas", "Dojang", "Status", "Aksi"]
      : role === "Pelatih" ? ["Tanggal", "Hari", "Waktu", "Kegiatan", "Kelas", "Dojang", "Peserta", "Status", "Aksi"]
      : ["Tanggal", "Hari", "Waktu", "Kegiatan", "Pelatih", "Kelas", "Dojang", "Status"];

    const rows = list.map(s => {
      const cells = [
        `<strong>${esc(fmtDate(s.date))}</strong>`, esc(dayName(s.date)), esc(s.time || "-"), esc(s.type || "Latihan Reguler"),
      ];
      if (role !== "Pelatih") cells.push(esc(s.coach || Store.userName(s.coachEmail)));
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
      body: rows || emptyRow(head.length, ScheduleFilter.when === "upcoming" ? "Belum ada jadwal yang akan datang." : "Belum ada jadwal."),
    });

    $("#sWhen", root).onchange = e => { ScheduleFilter.when = e.target.value; App.render(); };
    if (!canEdit) return;
    $("#addSchedule", root).onclick = () => this.form();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.form(Store.state.schedules.find(s => s.id === b.dataset.edit))));
    $$("[data-del]", root).forEach(b => (b.onclick = () => this.remove(b.dataset.del)));
    $$("[data-att]", root).forEach(b => (b.onclick = () => {
      const s = Store.state.schedules.find(x => x.id === b.dataset.att);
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
        const coachEmail = isCoach ? lc(me.email) : d.coachEmail;
        const coach = isCoach ? me.name : Store.userName(coachEmail);
        const base = { type: d.type, time: d.time, coachEmail, coach, className: d.className || "Semua Member", contingentId: d.contingentId, status: d.status };
        if (s) {
          Object.assign(s, base, { date: d.date });
        } else {
          const n = d.repeat && d.repeat.length ? Number(d.weeks) : 1;
          const start = parseDate(d.date);
          for (let i = 0; i < n; i++) {
            const dt = new Date(start); dt.setDate(dt.getDate() + i * 7);
            const iso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            Store.state.schedules.push({ id: "sch-" + uid(), ...base, date: iso });
          }
        }
        if (!(await Store.save("schedules", s ? "Jadwal diperbarui." : "Jadwal ditambahkan."))) return false;
      },
    });
  },

  async remove(id) {
    if (!(await UI.confirm("Hapus jadwal ini? Data kehadiran pada jadwal ini juga akan dihapus.", { ok: "Hapus" }))) return;
    Store.state.schedules = Store.state.schedules.filter(s => s.id !== id);
    const before = Store.state.attendance.length;
    Store.state.attendance = Store.state.attendance.filter(a => a.scheduleId !== id);
    await Store.save("schedules", "Jadwal dihapus.");
    if (Store.state.attendance.length !== before) Store.save("attendance");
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
    const rec = email => Store.state.attendance.find(r => r.scheduleId === f.attSchedule && r.date === f.attDate && lc(r.athleteEmail) === lc(email));
    const filled = athletes.filter(a => rec(a.email)).length;

    let body;
    if (!mine.length) body = emptyRow(6, "Belum ada jadwal. Buat jadwal latihan terlebih dahulu.");
    else if (!athletes.length) body = emptyRow(6, "Belum ada atlet binaan untuk jadwal ini.");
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

  set(emails, status) {
    if (!emails.length) return UI.toast("Semua atlet sudah diabsen.", "info");
    const f = ScheduleFilter;
    const list = Store.state.attendance;
    emails.forEach(email => {
      const r = list.find(x => x.scheduleId === f.attSchedule && x.date === f.attDate && lc(x.athleteEmail) === lc(email));
      const data = { scheduleId: f.attSchedule, athleteEmail: lc(email), date: f.attDate, status, updatedAt: new Date().toISOString(), by: Store.me.email };
      if (r) Object.assign(r, data);
      else list.push({ id: "att-" + uid(), ...data });
    });
    App.render();
    Store.save("attendance");
  },
};
