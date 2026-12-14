/* Raport perkembangan atlet: penilaian 7 aspek berbobot, predikat A–E, cetak. */
"use strict";

const ReportFilter = { athlete: "", period: "" };

function reportAthletes() {
  const me = Store.me;
  if (me.role === "Admin") return Store.athletes();
  if (me.role === "Pelatih") return Store.myAthletes();
  return [Store.user(me.email) || me];
}

function finalScore(r) {
  return Math.round(APP.aspects.reduce((sum, [key, , w]) => sum + (Number(r[key]) || 0) * w / 100, 0));
}

function reportCardHTML(r, athlete, { actions = "" } = {}) {
  return `<article class="report-card" data-report-id="${esc(r.id)}">
    <div class="report-card-head"><div><h3>${esc(r.period)}</h3><small>${esc(athlete.name)} • Dinilai ${esc(fmtDate(r.date))} • Pelatih: ${esc(r.coachName || "-")}</small></div>
      <div class="report-head-actions">${actions}</div></div>
    <div class="report-result">
      <div class="table-wrapper"><table class="report-score-table"><thead><tr><th>Aspek</th><th>Bobot</th><th>Nilai</th><th>Kontribusi</th></tr></thead><tbody>
        ${APP.aspects.map(([key, label, w]) => {
          const v = Number(r[key]) || 0;
          return `<tr><td>${esc(label)}</td><td>${w}%</td><td><div class="score-cell"><b>${v}</b><span class="score-bar"><i style="width:${v}%"></i></span></div></td><td>${(v * w / 100).toFixed(1)}</td></tr>`;
        }).join("")}
      </tbody></table></div>
      <div class="report-final grade-${grade(r.finalScore)}"><small>Nilai Akhir</small><strong>${Number(r.finalScore) || 0}</strong><b>${grade(r.finalScore)} • ${gradeLabel(r.finalScore)}</b></div>
    </div>
    <div class="report-notes">
      <div class="report-note-box"><strong>Catatan Pelatih</strong><p>${esc(r.notes || "-")}</p></div>
      <div class="report-note-box"><strong>Rekomendasi Latihan</strong><p>${esc(r.recommendation || "-")}</p></div>
    </div>
  </article>`;
}

function trendChart(list) {
  if (list.length < 2) return "";
  const pts = [...list].sort((a, b) => String(a.date).localeCompare(b.date));
  const W = 720, H = 220, P = 34;
  const lo = Math.max(0, Math.min(50, ...pts.map(r => Number(r.finalScore) || 0)) - 10);
  const x = i => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = v => H - P - (((Number(v) || 0) - lo) / (100 - lo)) * (H - 2 * P);
  const ticks = [];
  for (let v = Math.ceil(lo / 10) * 10; v <= 100; v += 10) ticks.push(v);
  const path = pts.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r.finalScore).toFixed(1)}`).join(" ");
  return `<div class="card"><div class="section-title">Tren Nilai Akhir</div>
    <svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik tren nilai raport">
      ${ticks.map(v => `<line x1="${P}" x2="${W - P}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="4" y="${y(v) + 4}" class="axis">${v}</text>`).join("")}
      <path d="${path}" class="line"/>
      ${pts.map((r, i) => `<g><circle cx="${x(i)}" cy="${y(r.finalScore)}" r="5" class="dot"/><text x="${x(i)}" y="${y(r.finalScore) - 10}" class="val">${r.finalScore}</text>
        <text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${esc(r.period.replace("Triwulan ", "TW").replace("Semester ", "S"))}</text><title>${esc(r.period)} (${esc(fmtDate(r.date))}): ${r.finalScore}</title></g>`).join("")}
    </svg></div>`;
}

Pages.report = {
  render(root) {
    const me = Store.me;
    const canEdit = me.role !== "Atlet";
    const athletes = reportAthletes();
    if (!athletes.some(a => lc(a.email) === lc(ReportFilter.athlete))) ReportFilter.athlete = athletes[0] ? lc(athletes[0].email) : "";
    const athlete = athletes.find(a => lc(a.email) === ReportFilter.athlete);
    // Raport dimuat per atlet saat dibutuhkan.
    const entry = athlete ? Remote.load("rpt:" + lc(athlete.email), "assessments_list", { athlete: lc(athlete.email) }) : null;
    const all = entry && entry.data ? entry.data.items : [];
    const loading = entry && !entry.data;
    const list = all.filter(r => !ReportFilter.period || r.period === ReportFilter.period).sort((a, b) => String(b.date).localeCompare(a.date));
    const avg = all.length ? Math.round(all.reduce((x, r) => x + (Number(r.finalScore) || 0), 0) / all.length) : 0;
    const editable = canEdit && athlete && (me.role === "Admin" || Store.coachAthleteEmails().includes(lc(athlete.email)));

    root.innerHTML = `
      <div class="hero"><div><div class="eyebrow">Raport Atlet</div><h1>Raport Perkembangan Atlet</h1>
        <p>Penilaian berkala untuk memantau teknik, fisik, taktik, disiplin, mental, dan perkembangan atlet.</p></div>
        ${editable ? `<button class="btn btn-primary" id="newReport">+ Buat Raport</button>` : ""}</div>
      <div class="cards">
        ${statCard(me.role === "Atlet" ? "Atlet" : "Atlet", athletes.length, { note: "Dalam daftar penilaian" })}
        ${statCard("Raport Tersimpan", all.length, { note: "Semua periode" })}
        ${statCard("Rata-rata", avg, { note: "Nilai raport" })}
        ${statCard("Predikat", avg ? grade(avg) : "-", { note: avg ? gradeLabel(avg) : "Hasil penilaian" })}
      </div>
      <div class="card filter-card">
        ${me.role === "Atlet" ? "" : UI.field("Atlet", `<select id="rAthlete">${athletes.length ? options(athletes.map(a => [lc(a.email), `${a.name} - ${a.email}`]), ReportFilter.athlete) : '<option value="">Belum ada atlet</option>'}</select>`)}
        ${UI.field("Periode", `<select id="rPeriod">${options(APP.periods, ReportFilter.period, "Semua Periode")}</select>`)}
        <div class="filter-actions"><button class="btn btn-secondary" id="printReport" ${list.length ? "" : "disabled"}>Cetak Raport</button></div>
      </div>
      ${trendChart(all)}
      ${loading ? `<div class="card"><div class="empty-state big">${entry.error ? esc(entry.error) : '<span class="mini-spinner"></span> Memuat raport...'}</div></div>` : list.length ? list.map(r => reportCardHTML(r, athlete, {
        actions: `${editable ? `<button class="btn btn-secondary btn-small" data-edit="${esc(r.id)}">Edit</button><button class="btn btn-danger btn-small" data-del="${esc(r.id)}">Hapus</button>` : ""}
          <button class="btn btn-secondary btn-small" data-print="${esc(r.id)}">Cetak</button>`,
      })).join("") : `<div class="card"><div class="empty-state big">${athletes.length ? "Belum ada raport untuk atlet yang dipilih." : me.role === "Pelatih" ? "Belum ada atlet binaan. Pilih atlet di menu Atlet Binaan." : "Belum ada atlet."}</div></div>`}`;

    const ra = $("#rAthlete", root);
    if (ra) ra.onchange = e => { ReportFilter.athlete = e.target.value; App.render(); };
    $("#rPeriod", root).onchange = e => { ReportFilter.period = e.target.value; App.render(); };
    $("#printReport", root).onclick = () => this.print(list, athlete);
    const nr = $("#newReport", root);
    if (nr) nr.onclick = () => this.form(athlete);
    const find = id => all.find(r => r.id === id);
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.form(athlete, find(b.dataset.edit))));
    $$("[data-print]", root).forEach(b => (b.onclick = () => this.print([find(b.dataset.print)], athlete)));
    $$("[data-del]", root).forEach(b => (b.onclick = async () => {
      if (!(await UI.confirm("Hapus raport ini?", { ok: "Hapus" }))) return;
      const r = find(b.dataset.del);
      Store.run("assessment_delete", { id: r.id, version: r.version }, "Raport dihapus.");
    }));
  },

  form(athlete, r) {
    const cached = Remote.cache["rpt:" + lc(athlete.email)];
    const existing = cached && cached.data ? cached.data.items : [];
    const rate = Store.attendanceRate(athlete.email);
    const v = key => r ? (Number(r[key]) || 0) : key === "attendance" ? (rate ?? 0) : 70;
    UI.modal({
      title: r ? "Edit Raport" : "Penilaian Atlet", subtitle: `${athlete.name} • ${athlete.belt || "Putih"} • ${Store.dojangName(athlete.contingentId)}`,
      wide: true, submit: "Simpan Raport",
      body: `<div class="form-grid-2">
          ${UI.field("Periode", `<select name="period" required>${options(APP.periods, r?.period || "Semester 1")}</select>`)}
          ${UI.field("Tanggal Penilaian", `<input name="date" type="date" value="${esc(r?.date || today())}" required>`)}
        </div>
        <div class="score-grid">
          ${APP.aspects.map(([key, label, w, hint]) => `<div class="score-field"><label>${esc(label)} <b>${w}%</b></label>
            <div class="score-input"><input type="range" min="0" max="100" value="${v(key)}" data-range="${key}"><input name="${key}" type="number" min="0" max="100" value="${v(key)}" required></div>
            <small>${esc(key === "attendance" && rate !== null ? `Data absensi: ${rate}% hadir.` : hint)}</small></div>`).join("")}
          <div class="score-summary"><span>Nilai Akhir</span><strong id="liveScore">0</strong><b id="liveGrade">E</b></div>
        </div>
        ${UI.field("Catatan Pelatih", `<textarea name="notes" rows="4" placeholder="Contoh: Teknik tendangan sudah baik, tetapi perlu meningkatkan kecepatan kombinasi..." required>${esc(r?.notes || "")}</textarea>`)}
        ${UI.field("Rekomendasi Latihan", `<textarea name="recommendation" rows="3" placeholder="Contoh: Tambahkan latihan footwork dan sparring ringan 2 kali per minggu...">${esc(r?.recommendation || "")}</textarea>`)}`,
      onOpen(form) {
        const update = () => {
          const vals = {};
          APP.aspects.forEach(([k]) => (vals[k] = Math.max(0, Math.min(100, Number(form[k].value) || 0))));
          const s = finalScore(vals);
          $("#liveScore", form).textContent = s;
          $("#liveGrade", form).textContent = `${grade(s)} • ${gradeLabel(s)}`;
        };
        $$("[data-range]", form).forEach(range => {
          const num = form[range.dataset.range];
          range.oninput = () => { num.value = range.value; update(); };
          num.oninput = () => { range.value = num.value; update(); };
        });
        update();
      },
      async onSubmit(form, d) {
        const dup = existing.find(x => lc(x.athleteEmail) === lc(athlete.email) && x.period === d.period && String(x.date).slice(0, 4) === d.date.slice(0, 4) && x.id !== r?.id);
        if (dup && !(await UI.confirm(`Sudah ada raport ${d.period} tahun ${d.date.slice(0, 4)} untuk atlet ini. Tetap simpan sebagai raport baru?`, { ok: "Tetap simpan", danger: false }))) return false;
        const data = { athleteEmail: lc(athlete.email), period: d.period, date: d.date, notes: d.notes, recommendation: d.recommendation };
        APP.aspects.forEach(([k]) => (data[k] = Math.max(0, Math.min(100, Number(d[k]) || 0))));
        // Nilai akhir dihitung ulang oleh server dengan bobot yang sama.
        await Store.mutate("assessment_save", { ...data, id: r?.id || "", version: r?.version }, { message: "Raport tersimpan." });
        ReportFilter.period = "";
        App.render();
      },
    });
  },

  print(list, athlete) {
    if (!list.length || !athlete) return UI.toast("Belum ada raport yang dapat dicetak.", "warning", "Raport");
    const w = window.open("", "_blank", "width=900,height=800");
    if (!w) return UI.toast("Izinkan pop-up untuk mencetak raport.", "warning", "Raport");
    // Kop raport memakai logo academy (bila ada).
    const logo = Store.academy?.logo ? new URL(Store.academy.logo, location.href).href : "";
    w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Raport ${esc(athlete.name)}</title><style>
      body{font-family:Arial,sans-serif;padding:28px;color:#111}header{display:flex;gap:16px;align-items:center;border-bottom:3px solid #c1121f;padding-bottom:14px;margin-bottom:18px}
      header img{width:64px;height:64px}h1{margin:0;font-size:22px}.sub{color:#666}.who{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px;font-size:13px}
      .who div{border:1px solid #ddd;border-radius:8px;padding:8px}.who b{display:block;font-size:14px}.report-card{border:1px solid #ddd;border-radius:12px;overflow:hidden;margin-bottom:22px;page-break-inside:avoid}
      .report-card-head{padding:14px 18px;background:#f7f7f7}.report-card-head h3{margin:0}.report-head-actions{display:none}.report-result{display:grid;grid-template-columns:1fr 150px;gap:18px;padding:18px}
      table{width:100%;border-collapse:collapse}th{background:#111;color:#fff}th,td{padding:8px;border:1px solid #ddd;text-align:left;font-size:13px}.score-bar{display:none}
      .report-final{text-align:center;border:2px solid #c1121f;border-radius:12px;padding:18px}.report-final strong{display:block;font-size:44px;color:#c1121f}.report-final small{display:block}
      .report-notes{display:grid;grid-template-columns:1fr 1fr;gap:14px;padding:0 18px 18px}.report-note-box{border:1px solid #ddd;border-radius:10px;padding:12px}.report-note-box p{white-space:pre-wrap;line-height:1.5;margin:6px 0 0}
      .sign{display:flex;justify-content:space-between;margin-top:40px;font-size:13px}.sign div{text-align:center;width:200px}.sign span{display:block;margin-top:60px;border-top:1px solid #111;padding-top:4px}
    </style></head><body>
      <header>${logo ? `<img src="${esc(logo)}" alt="">` : ""}<div><h1>${esc(APP.name)}</h1><div class="sub">Raport Perkembangan Atlet</div></div></header>
      <div class="who"><div>Nama<b>${esc(athlete.name)}</b></div><div>Sabuk<b>${esc(athlete.belt || "Putih")}</b></div><div>Dojang<b>${esc(Store.dojangName(athlete.contingentId))}</b></div><div>Dicetak<b>${esc(fmtDate(today()))}</b></div></div>
      ${list.map(r => reportCardHTML(r, athlete)).join("")}
      <div class="sign"><div>Atlet / Orang Tua<span>${esc(athlete.name)}</span></div><div>Pelatih<span>${esc(list[0].coachName || "")}</span></div></div>
    </body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 400);
  },
};
