/* Dashboard — berbeda untuk Admin, Pelatih, dan Atlet. */
"use strict";

function scheduleList(list, empty, { showCoach = true } = {}) {
  if (!list.length) return `<div class="empty-state">${esc(empty)}</div>`;
  return list.map(s => `<div class="list-item">
      <div class="date-chip"><b>${parseDate(s.date)?.getDate() ?? "-"}</b><span>${MONTHS[parseDate(s.date)?.getMonth()] ?? ""}</span></div>
      <div><strong>${esc(dayName(s.date))} • ${esc(s.time || "-")}</strong>
      <small>${esc(s.type || "Latihan")} | ${esc(s.className || "Semua Member")}${showCoach ? " | " + esc(s.coach || Store.userName(s.coachEmail)) : ""}${s.contingentId ? " | " + esc(Store.dojangName(s.contingentId)) : ""}</small></div>
    </div>`).join("");
}

function tournamentList(list, empty) {
  if (!list.length) return `<div class="empty-state">${esc(empty)}</div>`;
  return list.map(t => `<div class="list-item">
      <div class="date-chip red"><b>${parseDate(t.date)?.getDate() ?? "-"}</b><span>${MONTHS[parseDate(t.date)?.getMonth()] ?? ""}</span></div>
      <div><strong>${esc(t.name)}</strong><small>${esc(fmtDate(t.date))} | ${esc(t.location || "-")} | ${(t.participants || []).length} atlet</small></div>
      <div class="list-end">${badge(t.status)}</div>
    </div>`).join("");
}

Pages.dashboard = {
  render(root) {
    const me = Store.me;
    if (me.role === "Admin") return this.admin(root, me);
    if (me.role === "Pelatih") return this.coach(root, me);
    return this.athlete(root, me);
  },

  admin(root, me) {
    const s = Store.state;
    const members = s.users.filter(u => u.role !== "Admin");
    const active = members.filter(u => u.status === "Aktif").length;
    const pending = members.filter(u => u.status === "Pending").length;
    const waiting = s.fees.filter(f => f.status === "Menunggu Verifikasi").length;
    const income = s.transactions.filter(t => t.type === "Pemasukan").reduce((a, t) => a + Number(t.amount || 0), 0);
    const expense = s.transactions.filter(t => t.type === "Pengeluaran").reduce((a, t) => a + Number(t.amount || 0), 0);
    const upcomingT = s.tournaments.filter(t => !["Selesai", "Dibatalkan"].includes(t.status)).sort((a, b) => String(a.date).localeCompare(b.date));

    root.innerHTML = `
      <div class="welcome"><h1>Selamat datang, ${esc(me.name)}</h1><p>Kelola kegiatan Gun's Taekwondo melalui sistem ini.</p></div>
      <div class="cards">
        ${statCard("Total Member", members.length, { note: `<span class="card-link">Lihat Anggota →</span>`, go: "membership" })}
        ${statCard("Member Aktif", active, { note: pending ? `${pending} menunggu aktivasi` : "Semua akun terverifikasi" })}
        ${statCard("Dojang", s.dojang.length, { go: "dojang", note: "Klub & kontingen" })}
        ${statCard("Turnamen", s.tournaments.length, { go: "tournament", note: `${upcomingT.length} akan datang` })}
      </div>
      ${waiting ? `<div class="alert alert-warning" data-go="finance" role="button" tabindex="0"><b>${waiting} pembayaran</b> menunggu verifikasi. Buka Keuangan →</div>` : ""}
      <div class="grid-2">
        <div class="card"><div class="section-title">Jadwal Latihan Terdekat</div>${scheduleList(Store.upcoming(s.schedules).slice(0, 5), "Belum ada jadwal.")}</div>
        <div class="card"><div class="section-title">Turnamen</div>${tournamentList(upcomingT.slice(0, 5), "Belum ada turnamen.")}</div>
      </div>
      <div class="grid-2">
        <div class="card"><div class="section-title">Ringkasan Keuangan</div>
          <div class="mini-stats">
            <div><small>Pemasukan</small><b class="text-green">${rupiah(income)}</b></div>
            <div><small>Pengeluaran</small><b class="text-red">${rupiah(expense)}</b></div>
            <div><small>Saldo</small><b>${rupiah(income - expense)}</b></div>
          </div>
        </div>
        <div class="card"><div class="section-title">Sebaran Sabuk Atlet</div>${this.beltChart(Store.athletes())}</div>
      </div>`;
  },

  beltChart(athletes) {
    if (!athletes.length) return `<div class="empty-state">Belum ada atlet.</div>`;
    const counts = APP.belts.map(b => [b, athletes.filter(a => (a.belt || "Putih") === b).length]);
    const max = Math.max(1, ...counts.map(c => c[1]));
    return `<div class="belt-chart">${counts.map(([b, n]) => `
      <div class="belt-row"><span class="belt-dot belt-${esc(lc(b).replace(/\s+/g, "-"))}"></span><span class="belt-name">${esc(b)}</span>
      <div class="belt-bar"><i style="width:${(n / max) * 100}%"></i></div><b>${n}</b></div>`).join("")}</div>`;
  },

  coach(root, me) {
    const athletes = Store.myAthletes();
    const mySchedules = Store.schedulesFor(me);
    const weekEnd = new Date(); weekEnd.setDate(weekEnd.getDate() + 7);
    const thisWeek = Store.upcoming(mySchedules).filter(x => parseDate(x.date) <= weekEnd);
    const emails = athletes.map(a => lc(a.email));
    const tournaments = Store.state.tournaments.filter(t => (t.participants || []).some(p => emails.includes(lc(p.email))));
    const dojangCount = new Set(athletes.map(a => a.contingentId).filter(Boolean)).size;

    root.innerHTML = `
      <div class="welcome"><h1>Selamat datang, Coach ${esc(me.name)}</h1><p>Kelola atlet, dojang, jadwal, dan kegiatan latihan Anda.</p></div>
      <div class="cards">
        ${statCard("Atlet Binaan", athletes.length, { go: "athletes" })}
        ${statCard("Dojang Atlet", dojangCount)}
        ${statCard("Jadwal Minggu Ini", thisWeek.length, { go: "schedule" })}
        ${statCard("Turnamen", tournaments.length, { go: "tournament" })}
      </div>
      <div class="grid-2">
        <div class="card"><div class="section-title">Atlet Binaan</div>
          ${athletes.length ? athletes.slice(0, 8).map(a => {
            const rate = Store.attendanceRate(a.email);
            return `<div class="list-item"><span class="avatar-sm">${esc(initials(a.name))}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.belt || "Putih")} | ${esc(Store.dojangName(a.contingentId))}</small></div><div class="list-end">${rate === null ? '<span class="muted">-</span>' : `<b>${rate}%</b><small>hadir</small>`}</div></div>`;
          }).join("") : `<div class="empty-state">Belum ada atlet binaan. <a href="#" data-go="athletes">Pilih atlet →</a></div>`}
        </div>
        <div class="card"><div class="section-title">Jadwal Mengajar</div>${scheduleList(Store.upcoming(mySchedules).slice(0, 6), "Belum ada jadwal mengajar.", { showCoach: false })}</div>
      </div>`;
  },

  athlete(root, me) {
    const s = Store.state;
    const next = Store.upcoming(Store.schedulesFor(me));
    const unpaid = s.fees.filter(f => f.status === "Belum Lunas");
    const rate = Store.attendanceRate(me.email);
    const coaches = Store.coachesOf(me.email).map(c => Store.userName(c));
    const last = [...s.assessments].sort((a, b) => String(b.date).localeCompare(a.date))[0];
    const status = me.status || "Aktif";

    root.innerHTML = `
      <div class="welcome"><h1>Selamat datang, ${esc(me.name)}</h1><p>Selamat berlatih dan tetap konsisten bersama Gun's Taekwondo.</p></div>
      ${unpaid.length ? `<div class="alert alert-danger" data-go="finance" role="button" tabindex="0">Anda memiliki <b>${unpaid.length} tagihan</b> belum lunas (${rupiah(unpaid.reduce((a, f) => a + Number(f.amount || 0), 0))}). Bayar sekarang →</div>` : ""}
      <div class="cards">
        ${statCard("Status Membership", `<span class="stat-text">${esc(status.toUpperCase())}</span>`, { tone: status === "Aktif" ? "green" : "amber" })}
        ${statCard("Sabuk", `<span class="stat-text">${esc(me.belt || "Putih")}</span>`)}
        ${statCard("Dojang", `<span class="stat-text sm">${esc(Store.dojangName(me.contingentId))}</span>`)}
        ${statCard("Turnamen Diikuti", Store.tournamentsOf(me.email).length, { go: "tournament" })}
      </div>
      <div class="grid-2">
        <div class="card"><div class="section-title">Latihan Berikutnya</div>${scheduleList(next.slice(0, 5), "Belum ada jadwal latihan.")}</div>
        <div class="card"><div class="section-title">Informasi Saya</div>
          <div class="list-item"><div><strong>${esc(me.name)}</strong><small>${esc(me.email)}</small></div></div>
          <div class="list-item"><div><strong>Dojang</strong><small>${esc(me.contingentId ? Store.dojangName(me.contingentId) : "Belum ditentukan")}</small></div></div>
          <div class="list-item"><div><strong>Pelatih</strong><small>${esc(coaches.join(", ") || "Belum ditentukan")}</small></div></div>
          <div class="list-item"><div><strong>Kehadiran</strong><small>${rate === null ? "Belum ada catatan" : rate + "% hadir"}</small></div></div>
          <div class="list-item" data-go="report" role="button" tabindex="0"><div><strong>Raport Terakhir</strong><small>${last ? `${esc(last.period)} • Nilai ${last.finalScore} (${grade(last.finalScore)})` : "Belum ada raport"}</small></div></div>
        </div>
      </div>`;
  },
};
