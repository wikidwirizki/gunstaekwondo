/* Keuangan: Admin (iuran & transaksi), Pelatih (iuran atlet binaan), Atlet (tagihan saya). */
"use strict";

const FinanceFilter = { status: "", period: "", page: 1, txType: "", txMonth: "", txPage: 1 };

function proofLink(fee) {
  if (!fee.proof) return '<span class="muted">-</span>';
  return `<button type="button" class="link-btn" data-proof="${esc(fee.id)}">Lihat bukti</button>`;
}

function showProof(fee) {
  const src = fee.proof.startsWith("data:") ? fee.proof : `${APP.api}?action=proof&path=${encodeURIComponent(fee.proof)}`;
  const isPdf = /\.pdf$/i.test(fee.proof) || fee.proof.startsWith("data:application/pdf");
  UI.modal({
    title: "Bukti Pembayaran", subtitle: `${Store.userName(fee.memberEmail)} • ${fee.period} • ${rupiah(fee.amount)}`,
    wide: true, submit: null, cancel: "Tutup",
    body: `<div class="proof-view">${isPdf ? `<iframe src="${esc(src)}" title="Bukti pembayaran"></iframe>` : `<img src="${esc(src)}" alt="Bukti pembayaran">`}</div>
      <p class="muted">Metode: ${esc(fee.paymentMethod || "-")}${fee.submittedAt ? " • Dikirim " + esc(fmtDate(fee.submittedAt)) : ""}</p>
      ${!fee.proof.startsWith("data:") ? `<a class="btn btn-secondary btn-small" href="${esc(src)}" target="_blank" rel="noopener">Buka di tab baru</a>` : ""}`,
  });
}

function bindProof(root, list) {
  $$("[data-proof]", root).forEach(b => (b.onclick = () => showProof(list.find(f => f.id === b.dataset.proof))));
}

/** Daftar iuran berhalaman dari server (semua peran; server membatasi cakupannya). */
function feeEntry(extra = {}) {
  const f = FinanceFilter;
  const params = { status: f.status, period: f.period, page: f.page, ...extra };
  return Remote.load("fees:" + JSON.stringify(params), "fees_list", params);
}

const feeRow = {
  member: x => `<strong>${esc(Store.userName(x.memberEmail))}</strong>`,
  overdue: x => (x.status === "Belum Lunas" && x.dueDate && x.dueDate < today() ? ' <span class="badge badge-red">Lewat</span>' : ""),
};

Pages.finance = {
  render(root) {
    const role = Store.me.role;
    if (role === "Admin") return this.admin(root);
    if (role === "Pelatih") return this.coach(root);
    return this.athlete(root);
  },

  /** Filter iuran (status & periode) + navigasi halaman. */
  bindFeeFilters(root) {
    const f = FinanceFilter;
    const st = $("#fStatus", root);
    if (st) st.onchange = e => { f.status = e.target.value; f.page = 1; App.render(); };
    const pe = $("#fPeriod", root);
    if (pe) pe.addEventListener("input", debounce(e => { f.period = e.target.value.trim(); f.page = 1; App.render(); }, 300));
    bindPager(root, "fees", p => { f.page = p; App.render(); });
  },

  feeFilters() {
    const f = FinanceFilter;
    return `${UI.field("Status", `<select id="fStatus">${options(APP.feeStatus, f.status, "Semua Status")}</select>`)}
      ${UI.field("Periode", `<input id="fPeriod" type="text" placeholder="Contoh: Desember 2026" value="${esc(f.period)}">`)}`;
  },

  /* ------------------------------------------------------------ admin */
  admin(root) {
    const f = FinanceFilter;
    const fin = Store.state.finance || { income: 0, expense: 0, unpaidCount: 0, unpaidAmount: 0 };
    const feeE = feeEntry();
    const fees = feeE.data ? feeE.data.items : [];
    const txParams = { type: f.txType, month: f.txMonth, page: f.txPage };
    const txE = Remote.load("tx:" + JSON.stringify(txParams), "transactions_list", txParams);
    const tx = txE.data ? txE.data.items : [];
    const months = txE.data ? txE.data.months : (f.txMonth ? [f.txMonth] : []);

    root.innerHTML = `
      <div class="welcome"><h1>Manajemen Keuangan</h1><p>Kelola iuran member, pemasukan, pengeluaran, dan saldo ${esc(Store.academy?.name || "academy")}.</p></div>
      <div class="cards">
        ${statCard("Total Pemasukan", rupiah(fin.income), { note: "Seluruh pemasukan tercatat", tone: "green" })}
        ${statCard("Total Pengeluaran", rupiah(fin.expense), { note: "Seluruh pengeluaran tercatat", tone: "red" })}
        ${statCard("Saldo", rupiah(fin.income - fin.expense), { note: "Pemasukan dikurangi pengeluaran" })}
        ${statCard("Iuran Belum Lunas", rupiah(fin.unpaidAmount), { note: `${fin.unpaidCount} data belum lunas`, tone: "amber" })}
      </div>
      ${tableCard({
        title: "Iuran Member",
        actions: `<button class="btn btn-secondary" id="bulkFee">Buat Iuran Massal</button><button class="btn btn-primary" id="addFee">+ Tambah Iuran</button>`,
        filters: this.feeFilters(),
        head: ["Member", "Periode", "Nominal", "Jatuh Tempo", "Tanggal Bayar", "Bukti", "Status", "Aksi"],
        body: remoteRows(feeE, 8, "Belum ada data iuran.") || fees.map(x => `<tr${x.status === "Menunggu Verifikasi" ? ' class="row-highlight"' : ""}>
            <td>${feeRow.member(x)}</td><td>${esc(x.period)}</td><td>${rupiah(x.amount)}</td>
            <td>${esc(fmtDate(x.dueDate))}</td><td>${esc(fmtDate(x.date))}</td><td>${proofLink(x)}</td><td>${badge(x.status)}</td>
            <td class="col-actions nowrap">
              ${x.status === "Menunggu Verifikasi" ? `<button class="btn btn-success btn-small" data-ok="${esc(x.id)}">Konfirmasi</button><button class="btn btn-warning btn-small" data-reject="${esc(x.id)}">Tolak</button>` : ""}
              <button class="btn btn-secondary btn-small" data-edit="${esc(x.id)}">Edit</button>
              <button class="btn btn-danger btn-small" data-del="${esc(x.id)}">Hapus</button></td></tr>`).join(""),
      })}
      ${pager(feeE.data, "fees")}
      ${tableCard({
        title: "Riwayat Transaksi",
        subtitle: txE.data && (f.txType || f.txMonth) ? `Saldo hasil filter: ${rupiah(txE.data.net)}` : "",
        actions: `<button class="btn btn-primary" id="addTx">+ Tambah Transaksi</button>`,
        filters: `${UI.field("Jenis", `<select id="tType">${options(["Pemasukan", "Pengeluaran"], f.txType, "Semua Jenis")}</select>`)}
          ${UI.field("Bulan", `<select id="tMonth">${options(months.map(m => [m, `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`]), f.txMonth, "Semua Bulan")}</select>`)}`,
        head: ["Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal", "Aksi"],
        body: remoteRows(txE, 6, "Belum ada transaksi.") || tx.map(t => `<tr><td>${esc(fmtDate(t.date))}</td><td>${badge(t.type, t.type === "Pemasukan" ? "green" : "red")}</td>
            <td>${esc(t.category)}</td><td>${esc(t.description || "-")}</td>
            <td class="${t.type === "Pemasukan" ? "text-green" : "text-red"}"><b>${t.type === "Pemasukan" ? "+" : "−"}${rupiah(t.amount)}</b></td>
            <td class="col-actions"><button class="btn btn-danger btn-small" data-tdel="${esc(t.id)}">Hapus</button></td></tr>`).join(""),
      })}
      ${pager(txE.data, "tx")}`;

    this.bindFeeFilters(root);
    $("#tType", root).onchange = e => { f.txType = e.target.value; f.txPage = 1; App.render(); };
    $("#tMonth", root).onchange = e => { f.txMonth = e.target.value; f.txPage = 1; App.render(); };
    bindPager(root, "tx", p => { f.txPage = p; App.render(); });
    const fee = id => fees.find(x => x.id === id);
    $("#addFee", root).onclick = () => this.feeForm();
    $("#bulkFee", root).onclick = () => this.bulkForm();
    $("#addTx", root).onclick = () => this.txForm();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.feeForm(fee(b.dataset.edit))));
    $$("[data-ok]", root).forEach(b => (b.onclick = async () => {
      const x = fee(b.dataset.ok);
      if (!(await UI.confirm(`Konfirmasi pembayaran ${Store.userName(x.memberEmail)} (${x.period}) sebagai Lunas? Pemasukan akan tercatat otomatis.`, { ok: "Konfirmasi", danger: false }))) return;
      Store.run("fee_verify", { id: x.id, decision: "paid", version: x.version }, "Pembayaran dikonfirmasi.");
    }));
    $$("[data-reject]", root).forEach(b => (b.onclick = async () => {
      const x = fee(b.dataset.reject);
      if (!(await UI.confirm("Tolak bukti pembayaran ini? Atlet perlu mengirim ulang bukti.", { ok: "Tolak" }))) return;
      Store.run("fee_verify", { id: x.id, decision: "reject", version: x.version }, "Bukti pembayaran ditolak.");
    }));
    $$("[data-del]", root).forEach(b => (b.onclick = async () => {
      const x = fee(b.dataset.del);
      if (!(await UI.confirm("Hapus data iuran ini?" + (x.status === "Lunas" ? " Pemasukan otomatis dari iuran ini juga dihapus." : ""), { ok: "Hapus" }))) return;
      Store.run("fee_delete", { id: x.id, version: x.version }, "Iuran dihapus.");
    }));
    $$("[data-tdel]", root).forEach(b => (b.onclick = async () => {
      const t = tx.find(x => x.id === b.dataset.tdel);
      if (!(await UI.confirm("Hapus transaksi ini?", { ok: "Hapus" }))) return;
      Store.run("transaction_delete", { id: t.id, version: t.version }, "Transaksi dihapus.");
    }));
    bindProof(root, fees);
  },

  feeForm(fee) {
    const members = Store.state.users.filter(u => u.role !== "Admin");
    UI.modal({
      title: fee ? "Edit Iuran" : "Tambah Iuran",
      body: `${UI.field("Member", `<select name="memberEmail" required>${options(members.map(m => [lc(m.email), `${m.name} (${m.role})`]), lc(fee?.memberEmail), "Pilih member")}</select>`)}
        <div class="form-grid-2">
          ${UI.field("Periode", `<input name="period" placeholder="Contoh: Desember 2026" value="${esc(fee?.period || defaultPeriod())}" required>`)}
          ${UI.field("Nominal", `<input name="amount" type="number" min="0" step="1000" placeholder="150000" value="${esc(fee?.amount ?? "")}" required>`)}
        </div>
        <div class="form-grid-2">
          ${UI.field("Jatuh Tempo", `<input name="dueDate" type="date" value="${esc(fee?.dueDate || today())}">`)}
          ${UI.field("Tanggal Bayar", `<input name="date" type="date" value="${esc(fee?.date || "")}">`)}
        </div>
        ${UI.field("Status", `<select name="status">${options(APP.feeStatus, fee?.status || "Belum Lunas")}</select>`)}`,
      async onSubmit(form, d) {
        const data = { memberEmail: d.memberEmail, period: d.period, amount: Number(d.amount), dueDate: d.dueDate, date: d.status === "Lunas" ? d.date || today() : d.date, status: d.status };
        await Store.mutate("fee_save", { ...data, id: fee?.id || "", version: fee?.version }, { message: fee ? "Iuran diperbarui." : "Iuran ditambahkan." });
      },
    });
  },

  bulkForm() {
    const athletes = Store.athletes().filter(a => (a.status || "Aktif") === "Aktif");
    UI.modal({
      title: "Buat Iuran Massal", subtitle: `Tagihan dibuat untuk ${athletes.length} atlet aktif.`,
      body: `<div class="form-grid-2">
          ${UI.field("Periode", `<input name="period" value="${esc(defaultPeriod())}" required>`)}
          ${UI.field("Nominal", `<input name="amount" type="number" min="0" step="1000" placeholder="150000" required>`)}
        </div>
        ${UI.field("Dojang", `<select name="dojang">${options(Store.state.dojang.map(d => [d.id, d.name]), "", "Semua Dojang")}</select>`)}
        ${UI.field("Jatuh Tempo", `<input name="dueDate" type="date" value="${esc(today())}" required>`)}
        <div class="notice">Atlet yang sudah memiliki tagihan dengan periode yang sama dilewati.</div>`,
      submit: "Buat Tagihan",
      async onSubmit(form, d) {
        const res = await Store.mutate("fee_bulk", { period: d.period, amount: Number(d.amount), dueDate: d.dueDate, dojang: d.dojang });
        UI.toast(`${res.created} tagihan iuran dibuat.`, "success");
      },
    });
  },

  txForm() {
    UI.modal({
      title: "Tambah Transaksi",
      body: `<div class="form-grid-2">
          ${UI.field("Tanggal", `<input name="date" type="date" value="${esc(today())}" required>`)}
          ${UI.field("Jenis Transaksi", `<select name="type">${options(["Pemasukan", "Pengeluaran"], "Pemasukan")}</select>`)}
        </div>
        ${UI.field("Kategori", `<select name="category">${options(APP.txCategories, "Lainnya")}</select>`)}
        ${UI.field("Keterangan", `<input name="description" placeholder="Contoh: Pembelian target latihan" required>`)}
        ${UI.field("Nominal", `<input name="amount" type="number" min="1" step="any" placeholder="250000" required>`)}`,
      async onSubmit(form, d) {
        await Store.mutate("transaction_save", { ...d, amount: Number(d.amount) }, { message: "Transaksi ditambahkan." });
      },
    });
  },

  /* ------------------------------------------------------------ coach */
  coach(root) {
    const open = Store.state.fees; // tagihan belum lunas atlet binaan
    const feeE = feeEntry();
    const fees = feeE.data ? feeE.data.items : [];
    root.innerHTML = `
      <div class="welcome"><h1>Keuangan Atlet Binaan</h1><p>Pantau status iuran atlet yang Anda bina dan tandai pembayaran tunai.</p></div>
      <div class="cards cards-3">
        ${statCard("Total Tagihan", feeE.data ? feeE.data.total : "…", { note: FinanceFilter.status || FinanceFilter.period ? "Sesuai filter" : "" })}
        ${statCard("Belum Lunas", open.length, { tone: "red" })}
        ${statCard("Nominal Belum Lunas", rupiah(open.reduce((a, x) => a + Number(x.amount || 0), 0)), { tone: "amber" })}
      </div>
      ${tableCard({
        title: "Status Iuran Atlet",
        filters: this.feeFilters(),
        head: ["Atlet", "Periode", "Nominal", "Jatuh Tempo", "Status", "Tanggal Bayar", "Bukti", "Aksi"],
        body: remoteRows(feeE, 8, "Belum ada data iuran atlet binaan.") || fees.map(x => `<tr><td>${feeRow.member(x)}</td><td>${esc(x.period)}</td><td>${rupiah(x.amount)}</td>
          <td>${esc(fmtDate(x.dueDate))}${feeRow.overdue(x)}</td><td>${badge(x.status)}</td><td>${esc(fmtDate(x.date))}</td><td>${proofLink(x)}</td>
          <td class="col-actions">${x.status === "Lunas" ? '<span class="muted">Sudah bayar</span>' : `<button class="btn btn-success btn-small" data-paid="${esc(x.id)}">Tandai Bayar</button>`}</td></tr>`).join(""),
      })}
      ${pager(feeE.data, "fees")}`;
    this.bindFeeFilters(root);
    $$("[data-paid]", root).forEach(b => (b.onclick = async () => {
      const x = fees.find(f => f.id === b.dataset.paid);
      if (!(await UI.confirm(`Tandai iuran ${Store.userName(x.memberEmail)} (${x.period}) sebagai Lunas? Gunakan untuk pembayaran tunai yang Anda terima.`, { ok: "Tandai Lunas", danger: false }))) return;
      Store.run("fee_verify", { id: x.id, decision: "paid", version: x.version }, "Iuran ditandai lunas.");
    }));
    bindProof(root, fees);
  },

  /* ---------------------------------------------------------- athlete */
  athlete(root) {
    const open = Store.state.fees;
    const unpaid = open.filter(x => x.status === "Belum Lunas");
    const pending = open.filter(x => x.status === "Menunggu Verifikasi");
    const overdue = unpaid.filter(x => x.dueDate && x.dueDate < today());
    const feeE = feeEntry({ status: "", period: "" });
    const fees = feeE.data ? feeE.data.items : [];
    root.innerHTML = `
      <div class="welcome"><h1>Keuangan Saya</h1><p>Melihat tagihan iuran, status pembayaran, dan mengirim bukti pembayaran.</p></div>
      ${overdue.length ? `<div class="alert alert-danger"><b>${overdue.length} tagihan</b> sudah melewati jatuh tempo. Segera lakukan pembayaran.</div>` : ""}
      <div class="cards cards-3">
        ${statCard("Total Tagihan Belum Lunas", rupiah(unpaid.reduce((a, x) => a + Number(x.amount || 0), 0)), { tone: "red" })}
        ${statCard("Tagihan Aktif", unpaid.length)}
        ${statCard("Menunggu Verifikasi", pending.length, { tone: "amber" })}
      </div>
      ${tableCard({
        title: "Tagihan Iuran",
        head: ["Periode", "Nominal", "Jatuh Tempo", "Tanggal Bayar", "Status", "Aksi"],
        body: remoteRows(feeE, 6, "Belum ada tagihan iuran.") || fees.map(x => `<tr><td><strong>${esc(x.period)}</strong></td><td>${rupiah(x.amount)}</td>
          <td>${esc(fmtDate(x.dueDate))}${feeRow.overdue(x)}</td>
          <td>${esc(fmtDate(x.date))}</td><td>${badge(x.status)}</td>
          <td class="col-actions">${x.status === "Belum Lunas" ? `<button class="btn btn-primary btn-small" data-pay="${esc(x.id)}">Bayar</button>`
            : x.status === "Menunggu Verifikasi" ? proofLink(x) : '<span class="text-green">✓ Lunas</span>'}</td></tr>`).join(""),
      })}
      ${pager(feeE.data, "fees")}`;
    bindPager(root, "fees", p => { FinanceFilter.page = p; App.render(); });
    $$("[data-pay]", root).forEach(b => (b.onclick = () => this.payForm(fees.find(f => f.id === b.dataset.pay))));
    bindProof(root, fees);
  },

  payForm(fee) {
    UI.modal({
      title: "Bayar Iuran", submit: "Kirim Bukti",
      body: `<div class="pay-info"><strong>${esc(fee.period)}</strong><p>Nominal: <b>${rupiah(fee.amount)}</b></p><p>Jatuh tempo: ${esc(fmtDate(fee.dueDate))}</p></div>
        ${UI.field("Metode Pembayaran", `<select name="paymentMethod">${options(["Transfer Bank", "QRIS"], "Transfer Bank")}</select>`)}
        ${UI.field("Bukti Pembayaran", `<input name="proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required>`, "Format JPG, PNG, WEBP, atau PDF. Maksimal 2 MB.")}
        <div class="notice">Setelah dikirim, Admin akan memverifikasi pembayaran Anda.</div>`,
      async onSubmit(form, d) {
        if (!d.proof) throw new Error("Pilih file bukti pembayaran.");
        const fd = new FormData();
        fd.append("file", d.proof);
        const up = await Store.call("upload_proof", fd, { quiet: true });
        await Store.mutate("fee_pay", { id: fee.id, paymentMethod: d.paymentMethod, proof: up.path });
        UI.toast("Bukti pembayaran terkirim dan menunggu verifikasi Admin.", "success", "Terkirim");
      },
    });
  },
};

function defaultPeriod() {
  const full = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const d = new Date();
  return `${full[d.getMonth()]} ${d.getFullYear()}`;
}
