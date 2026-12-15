/* =========================================================
   Halaman depan Gun's Taekwondo Academy
   ========================================================= */
"use strict";

/* ---- GANTI bagian ini sesuai data academy ------------------------- */
const LANDING = {
  // Kode academy Gun's di aplikasi (menu Academy → kolom "Kode").
  // Tombol Daftar/Masuk akan langsung memilih academy ini.
  academySlug: "gunstaekwondo",
  // Nomor WhatsApp admin, format internasional tanpa + dan spasi. Contoh: "6281234567890".
  // Kosongkan ("") untuk menyembunyikan tombol WhatsApp.
  whatsapp: "6285811492290",
  whatsappMessage: "Halo Gun's Taekwondo Academy, saya ingin bertanya tentang kelas taekwondo.",
  // Pesan otomatis untuk tombol Daftar (pendaftaran lewat WhatsApp admin).
  registerMessage: "Halo Gun's Taekwondo Academy, saya ingin mendaftar menjadi anggota.\nNama:\nUsia:\nKelas yang diminati:",
  // Username Instagram tanpa @. Kosongkan untuk menyembunyikan.
  instagram: "gunstaekwondo",
  // Alamat lengkap dojang (dipakai untuk teks & tautan Google Maps).
  address: "Tangerang Selatan, Banten",
  // Tautan lokasi di Google Maps (tombol "Buka di Google Maps"). Kosongkan untuk mencari dari alamat.
  mapsUrl: "https://share.google/RcwbkcZigYwIhsU09",
  // GALERI: tautan postingan Instagram yang ingin ditampilkan (buka postingan → ⋯ → Salin tautan).
  // Contoh: "https://www.instagram.com/p/AbC123xyz/". Disarankan 3 atau 6 postingan.
  // Kosongkan [] untuk menampilkan foto kelas saja.
  instagramPosts: [
  ],
};
/* ------------------------------------------------------------------- */

// Tautan lama ke aplikasi (?a=kode, ?daftar, #/halaman) diteruskan ke app.html.
(function forwardAppLinks() {
  const q = new URLSearchParams(location.search);
  if (q.has("a") || q.has("daftar") || /^#\//.test(location.hash)) {
    location.replace("app.html" + location.search + location.hash);
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const $$ = sel => [...document.querySelectorAll(sel)];
  const slug = encodeURIComponent(LANDING.academySlug || "");

  // Tombol Daftar membuka WhatsApp admin; akun aplikasi dibuatkan oleh admin.
  const waNum = (LANDING.whatsapp || "").replace(/\D/g, "");
  $$("[data-register]").forEach(a => {
    if (waNum) {
      a.href = `https://wa.me/${waNum}?text=${encodeURIComponent(LANDING.registerMessage)}`;
      a.target = "_blank"; a.rel = "noopener";
    } else a.href = "#kontak";
  });
  // Tombol Masuk langsung memakai nama & logo academy Gun's.
  $$("[data-login]").forEach(a => { a.href = slug ? `app.html?a=${slug}` : "app.html"; });

  // WhatsApp, Instagram, alamat.
  const wa = (LANDING.whatsapp || "").replace(/\D/g, "");
  $$("[data-wa]").forEach(a => {
    if (!wa) { a.remove(); return; }
    a.href = `https://wa.me/${wa}?text=${encodeURIComponent(LANDING.whatsappMessage)}`;
  });
  $$("[data-wa-label]").forEach(el => { el.textContent = wa ? "+" + wa.replace(/^(\d{2})(\d{3})(\d{4})(\d+)$/, "$1 $2-$3-$4") : ""; });
  const ig = (LANDING.instagram || "").replace(/^@/, "");
  $$("[data-ig]").forEach(a => { if (!ig) a.remove(); else a.href = `https://instagram.com/${encodeURIComponent(ig)}`; });
  $$("[data-ig-label]").forEach(el => { el.textContent = "@" + ig; });
  $$("[data-address]").forEach(el => { el.textContent = LANDING.address; });
  $$("[data-maps]").forEach(a => {
    a.href = LANDING.mapsUrl || "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Gun's Taekwondo Academy " + LANDING.address);
  });

  // Galeri: tampilkan postingan Instagram resmi (embed) bila tautannya diisi.
  const posts = (LANDING.instagramPosts || []).map(u => String(u).trim())
    .filter(u => /^https:\/\/(www\.)?instagram\.com\/(p|reel|tv)\/[\w-]+/.test(u))
    .map(u => u.split("?")[0].replace(/\/?$/, "/"));
  const gallery = document.getElementById("igGallery");
  if (gallery && posts.length) {
    gallery.classList.add("gallery-ig");
    gallery.replaceChildren(...posts.map(u => {
      const q = document.createElement("blockquote");
      q.className = "instagram-media";
      q.dataset.instgrmPermalink = u + "?utm_source=ig_embed";
      q.dataset.instgrmVersion = "14";
      const a = document.createElement("a");
      a.href = u; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Lihat postingan ini di Instagram";
      q.append(a);
      return q;
    }));
    // Skrip embed Instagram baru dimuat saat galeri hampir terlihat (halaman tetap cepat).
    const load = () => {
      if (document.getElementById("igEmbedJs")) return;
      const sc = document.createElement("script");
      sc.id = "igEmbedJs"; sc.async = true; sc.src = "https://www.instagram.com/embed.js";
      document.body.append(sc);
    };
    if ("IntersectionObserver" in window) {
      const gio = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { load(); gio.disconnect(); } }, { rootMargin: "600px" });
      gio.observe(gallery);
    } else load();
  }

  // Menu HP.
  const nav = document.getElementById("nav");
  const toggle = document.getElementById("navToggle");
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });
  $$("#navLinks a").forEach(a => a.addEventListener("click", () => { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }));

  // Bayangan navbar saat digulir.
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Animasi muncul saat digulir.
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { threshold: 0.12 });
    $$(".perk, .pc, .about-copy, .about-photo, .about-why, .schedule, .app-card, .g-item").forEach(el => { el.classList.add("reveal"); io.observe(el); });
  }

  // Tandai menu sesuai bagian yang sedang dilihat.
  const links = $$("#navLinks a[href^='#']");
  const secs = links.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  const spy = () => {
    const y = window.scrollY + 120;
    let cur = secs[0];
    secs.forEach(s => { if (s.offsetTop <= y) cur = s; });
    links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + cur.id));
  };
  window.addEventListener("scroll", spy, { passive: true });
  spy();

  document.getElementById("year").textContent = new Date().getFullYear();

  // Sudah login? Ganti tombol Masuk menjadi Buka Aplikasi.
  fetch("api.php?action=ping", { credentials: "same-origin", headers: { Accept: "application/json" } })
    .then(r => r.json())
    .then(res => {
      if (!res.loggedIn) return;
      $$("[data-login]").forEach(a => { a.textContent = "Buka Aplikasi"; a.href = "app.html"; });
      $$(".nav-cta [data-register]").forEach(a => { a.style.display = "none"; });
    })
    .catch(() => { /* halaman depan tetap tampil walau server sedang tidak tersedia */ });
});
