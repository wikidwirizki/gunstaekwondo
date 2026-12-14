/* Keuangan: Admin (iuran & transaksi), Pelatih (iuran atlet binaan), Atlet (tagihan saya). */
"use strict";

const FinanceFilter = { status: "", period: "", txType: "", txMonth: "" };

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

function bindProof(root) {
  $$("[data-proof]", root).forEach(b => (b.onclick = () => showProof(Store.state.fees.find(f => f.id === b.dataset.proof))));
}

Pages.finance = {
  render(root) {
    const role = Store.me.role;
    if (role === "Admin") return this.admin(root);
    if (role === "Pelatih") return this.coach(root);
    return this.athlete(root);
  },

  /* ------------------------------------------------------------ admin */
  admin(root) {
    const s = Store.state;
    const f = FinanceFilter;
    const sum = list => list.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    const income = sum(s.transactions.filter(t => t.type === "Pemasukan"));
    const expense = sum(s.transactions.filter(t => t.type === "Pengeluaran"));
    const unpaid = s.fees.filter(x => x.status !== "Lunas");
    const fees = s.fees.filter(x => (!f.status || x.status === f.status) && (!f.period || lc(x.period).includes(lc(f.period))))
      .sort((a, b) => ({ "Menunggu Verifikasi": 0, "Belum Lunas": 1, Lunas: 2 }[a.status] - { "Menunggu Verifikasi": 0, "Belum Lunas": 1, Lunas: 2 }[b.status]) || String(b.dueDate).localeCompare(a.dueDate));
    const tx = s.transactions.filter(t => (!f.txType || t.type === f.txType) && (!f.txMonth || String(t.date).startsWith(f.txMonth)))
      .sort((a, b) => String(b.date).localeCompare(a.date));
    const months = [...new Set(s.transactions.map(t => String(t.date).slice(0, 7)).filter(Boolean))].sort().reverse();

    root.innerHTML = `
      <div class="welcome"><h1>Manajemen Keuangan</h1><p>Kelola iuran member, pemasukan, pengeluaran, dan saldo Gun's Taekwondo.</p></div>
      <div class="cards">
        ${statCard("Total Pemasukan", rupiah(income), { note: "Seluruh pemasukan tercatat", tone: "green" })}
        ${statCard("Total Pengeluaran", rupiah(expense), { note: "Seluruh pengeluaran tercatat", tone: "red" })}
        ${statCard("Saldo", rupiah(income - expense), { note: "Pemasukan dikurangi pengeluaran" })}
        ${statCard("Iuran Belum Lunas", rupiah(sum(unpaid)), { note: `${unpaid.length} data belum lunas`, tone: "amber" })}
      </div>
      ${tableCard({
        title: "Iuran Member",
        actions: `<button class="btn btn-secondary" id="bulkFee">Buat Iuran Massal</button><button class="btn btn-primary" id="addFee">+ Tambah Iuran</button>`,
        filters: `${UI.field("Status", `<select id="fStatus">${options(APP.feeStatus, f.status, "Semua Status")}</select>`)}
          ${UI.field("Periode", `<input id="fPeriod" type="text" placeholder="Contoh: Desember 2026" value="${esc(f.period)}">`)}`,
        head: ["Member", "Periode", "Nominal", "Jatuh Tempo", "Tanggal Bayar", "Bukti", "Status", "Aksi"],
        body: fees.length ? fees.map(x => `<tr${x.status === "Menunggu Verifikasi" ? ' class="row-highlight"' : ""}>
            <td><strong>${esc(Store.userName(x.memberEmail))}</strong></td><td>${esc(x.period)}</td><td>${rupiah(x.amount)}</td>
            <td>${esc(fmtDate(x.dueDate))}</td><td>${esc(fmtDate(x.date))}</td><td>${proofLink(x)}</td><td>${badge(x.status)}</td>
            <td class="col-actions nowrap">
              ${x.status === "Menunggu Verifikasi" ? `<button class="btn btn-success btn-small" data-ok="${esc(x.id)}">Konfirmasi</button><button class="btn btn-warning btn-small" data-reject="${esc(x.id)}">Tolak</button>` : ""}
              <button class="btn btn-secondary btn-small" data-edit="${esc(x.id)}">Edit</button>
              <button class="btn btn-danger btn-small" data-del="${esc(x.id)}">Hapus</button></td></tr>`).join("")
          : emptyRow(8, "Belum ada data iuran."),
      })}
      ${tableCard({
        title: "Riwayat Transaksi",
        actions: `<button class="btn btn-primary" id="addTx">+ Tambah Transaksi</button>`,
        filters: `${UI.field("Jenis", `<select id="tType">${options(["Pemasukan", "Pengeluaran"], f.txType, "Semua Jenis")}</select>`)}
          ${UI.field("Bulan", `<select id="tMonth">${options(months.map(m => [m, `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`]), f.txMonth, "Semua Bulan")}</select>`)}`,
        head: ["Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal", "Aksi"],
        body: tx.length ? tx.map(t => `<tr><td>${esc(fmtDate(t.date))}</td><td>${badge(t.type, t.type === "Pemasukan" ? "green" : "red")}</td>
            <td>${esc(t.category)}</td><td>${esc(t.description || "-")}</td>
            <td class="${t.type === "Pemasukan" ? "text-green" : "text-red"}"><b>${t.type === "Pemasukan" ? "+" : "−"}${rupiah(t.amount)}</b></td>
            <td class="col-actions"><button class="btn btn-danger btn-small" data-tdel="${esc(t.id)}">Hapus</button></td></tr>`).join("")
          : emptyRow(6, "Belum ada transaksi."),
      })}`;

    const rerender = (id, key, ev = "change") => $("#" + id, root).addEventListener(ev, e => { FinanceFilter[key] = e.target.value; App.render(); });
    rerender("fStatus", "status"); rerender("fPeriod", "period", "input"); rerender("tType", "txType"); rerender("tMonth", "txMonth");
    const fee = id => s.fees.find(x => x.id === id);
    $("#addFee", root).onclick = () => this.feeForm();
    $("#bulkFee", root).onclick = () => this.bulkForm();
    $("#addTx", root).onclick = () => this.txForm();
    $$("[data-edit]", root).forEach(b => (b.onclick = () => this.feeForm(fee(b.dataset.edit))));
    $$("[data-ok]", root).forEach(b => (b.onclick = async () => {
      const x = fee(b.dataset.ok);
      if (!(await UI.confirm(`Konfirmasi pembayaran ${Store.userName(x.memberEmail)} (${x.period}) sebagai Lunas? Pemasukan akan tercatat otomatis.`, { ok: "Konfirmasi", danger: false }))) return;
      x.status = "Lunas"; x.date = today(); x.verifiedBy = Store.me.email;
      Store.save("fees", "Pembayaran dikonfirmasi.");
    }));
    $$("[data-reject]", root).forEach(b => (b.onclick = async () => {
      const x = fee(b.dataset.reject);
      if (!(await UI.confirm("Tolak bukti pembayaran ini? Atlet perlu mengirim ulang bukti.", { ok: "Tolak" }))) return;
      Object.assign(x, { status: "Belum Lunas", proof: "", paymentMethod: "" });
      Store.save("fees", "Bukti pembayaran ditolak.");
    }));
    $$("[data-del]", root).forEach(b => (b.onclick = async () => {
      if (!(await UI.confirm("Hapus data iuran ini?", { ok: "Hapus" }))) return;
      s.fees = s.fees.filter(x => x.id !== b.dataset.del);
      Store.save("fees", "Iuran dihapus.");
    }));
    $$("[data-tdel]", root).forEach(b => (b.onclick = async () => {
      if (!(await UI.confirm("Hapus transaksi ini?", { ok: "Hapus" }))) return;
      s.transactions = s.transactions.filter(x => x.id !== b.dataset.tdel);
      Store.save("transactions", "Transaksi dihapus.");
    }));
    bindProof(root);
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
        const data = { memberEmail: d.memberEmail, period: d.period, amount: Number(d.amount), dueDate: d.dueDate, date: d.date, status: d.status };
        if (data.status === "Lunas" && !data.date) data.date = today();
        if (data.status !== "Lunas" && !fee) data.date = "";
        if (fee) Object.assign(fee, data);
        else Store.state.fees.push({ id: "fee-" + uid(), ...data, paymentMethod: "", proof: "" });
        if (!(await Store.save("fees", fee ? "Iuran diperbarui." : "Iuran ditambahkan."))) return false;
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
        let n = 0;
        athletes.filter(a => !d.dojang || a.contingentId === d.dojang).forEach(a => {
          if (Store.state.fees.some(x => lc(x.memberEmail) === lc(a.email) && lc(x.period) === lc(d.period))) return;
          Store.state.fees.push({ id: "fee-" + uid(), memberEmail: lc(a.email), period: d.period, amount: Number(d.amount), dueDate: d.dueDate, date: "", status: "Belum Lunas", paymentMethod: "", proof: "" });
          n++;
        });
        if (!n) throw new Error("Tidak ada tagihan baru yang dibuat (semua atlet sudah memiliki tagihan periode ini).");
        if (!(await Store.save("fees", `${n} tagihan iuran dibuat.`))) return false;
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
        Store.state.transactions.push({ id: "tx-" + uid(), ...d, amount: Number(d.amount) });
        if (!(await Store.save("transactions", "Transaksi ditambahkan."))) return false;
      },
    });
  },

  /* ------------------------------------------------------------ coach */
  coach(root) {
    const fees = [...Store.state.fees].sort((a, b) => (a.status === "Lunas") - (b.status === "Lunas") || String(b.dueDate).localeCompare(a.dueDate));
    const unpaid = fees.filter(x => x.status !== "Lunas");
    root.innerHTML = `
      <div class="welcome"><h1>Keuangan Atlet Binaan</h1><p>Pantau status iuran atlet yang Anda bina dan tandai pembayaran tunai.</p></div>
      <div class="cards cards-3">
        ${statCard("Total Tagihan", fees.length)}
        ${statCard("Belum Lunas", unpaid.length, { tone: "red" })}
        ${statCard("Nominal Belum Lunas", rupiah(unpaid.reduce((a, x) => a + Number(x.amount || 0), 0)), { tone: "amber" })}
      </div>
      ${tableCard({
        title: "Status Iuran Atlet",
        head: ["Atlet", "Periode", "Nominal", "Jatuh Tempo", "Status", "Tanggal Bayar", "Bukti", "Aksi"],
        body: fees.length ? fees.map(x => `<tr><td><strong>${esc(Store.userName(x.memberEmail))}</strong></td><td>${esc(x.period)}</td><td>${rupiah(x.amount)}</td>
          <td>${esc(fmtDate(x.dueDate))}</td><td>${badge(x.status)}</td><td>${esc(fmtDate(x.date))}</td><td>${proofLink(x)}</td>
          <td class="col-actions">${x.status === "Lunas" ? '<span class="muted">Sudah bayar</span>' : `<button class="btn btn-success btn-small" data-paid="${esc(x.id)}">Tandai Bayar</button>`}</td></tr>`).join("")
          : emptyRow(8, "Belum ada data iuran atlet binaan."),
      })}`;
    $$("[data-paid]", root).forEach(b => (b.onclick = async () => {
      const x = Store.state.fees.find(f => f.id === b.dataset.paid);
      if (!(await UI.confirm(`Tandai iuran ${Store.userName(x.memberEmail)} (${x.period}) sebagai Lunas? Gunakan untuk pembayaran tunai yang Anda terima.`, { ok: "Tandai Lunas", danger: false }))) return;
      x.status = "Lunas"; x.date = today();
      Store.save("fees", "Iuran ditandai lunas.");
    }));
    bindProof(root);
  },

  /* ---------------------------------------------------------- athlete */
  athlete(root) {
    const fees = [...Store.state.fees].sort((a, b) => (a.status === "Lunas") - (b.status === "Lunas") || String(b.dueDate).localeCompare(a.dueDate));
    const unpaid = fees.filter(x => x.status === "Belum Lunas");
    const pending = fees.filter(x => x.status === "Menunggu Verifikasi");
    const overdue = unpaid.filter(x => x.dueDate && x.dueDate < today());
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
        body: fees.length ? fees.map(x => `<tr><td><strong>${esc(x.period)}</strong></td><td>${rupiah(x.amount)}</td>
          <td>${esc(fmtDate(x.dueDate))}${x.status === "Belum Lunas" && x.dueDate && x.dueDate < today() ? ' <span class="badge badge-red">Lewat</span>' : ""}</td>
          <td>${esc(fmtDate(x.date))}</td><td>${badge(x.status)}</td>
          <td class="col-actions">${x.status === "Belum Lunas" ? `<button class="btn btn-primary btn-small" data-pay="${esc(x.id)}">Bayar</button>`
            : x.status === "Menunggu Verifikasi" ? proofLink(x) : '<span class="text-green">✓ Lunas</span>'}</td></tr>`).join("")
          : emptyRow(6, "Belum ada tagihan iuran."),
      })}`;
    $$("[data-pay]", root).forEach(b => (b.onclick = () => this.payForm(Store.state.fees.find(f => f.id === b.dataset.pay))));
    bindProof(root);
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
        Object.assign(fee, { status: "Menunggu Verifikasi", paymentMethod: d.paymentMethod, proof: up.path });
        if (!(await Store.save("fees"))) return false;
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
