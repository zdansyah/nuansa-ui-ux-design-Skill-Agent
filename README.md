# Nuansa UI/UX Design — Claude Skill

Panduan desain UI/UX untuk Claude (Claude Code / Claude.ai) yang bisa dipakai untuk
**semua jenis website**, baik **membuat baru** maupun **merapikan yang sudah ada**.
Hasilnya **bersih, rapi, tidak kebanyakan teks, modern, responsive**, dan **mudah
diganti temanya**, tanpa merusak fitur yang sudah berjalan.

**Cocok untuk:** company profile, landing page/SaaS, toko online, blog/berita/dokumentasi,
portfolio, booking/jasa, kursus online, admin panel/dashboard, layanan publik/formulir,
halaman login, tool satu fungsi, web app mobile, tampilan tablet, dan aplikasi yang bisa
dipasang di HP (PWA).

## Satu standar kualitas, wajah berbeda untuk tiap web

Skill ini menjaga **logika**: rapi, sejajar, sedikit teks, hierarki jelas, aksesibel,
responsive. **Tampilannya bebas dan kreatif**, mengikuti brand dan karakter masing-masing
web. "Nuansa" hanya contoh standar kualitas, bukan template yang ditiru. Buktinya, halaman
yang sama (HTML identik) dalam 6 gaya warna: solid, pastel, senada, dua warna,
hitam-putih + logo, dan gelap. Semuanya lolos uji kontras WCAG AA:

![Satu halaman enam gaya warna](docs/screenshots/enam-gaya-warna.jpg)

## Isi

```
nuansa-ui-ux-design/
├── SKILL.md                     # Alur kerja utama (5 fase) + prinsip desain
├── references/
│   ├── ux-flows.md              # Alur & struktur menu dulu: tugas utama, hitung langkah, sitemap, penamaan
│   ├── heuristics.md            # Evaluasi 10 heuristik Nielsen dengan skor 0–4
│   ├── states-and-edge-cases.md # Matriks state komponen, empty/error/loading, konten ekstrem
│   ├── responsive.md            # Tiap perangkat punya susunan sendiri (HP, tablet, laptop): anti-luber, bukan desktop dipaksakan
│   ├── accessibility.md         # WCAG 2.2 AA: cek otomatis + manual 10 menit
│   ├── performance.md           # Core Web Vitals: LCP, CLS, gambar, font, script
│   ├── discovery-questions.md   # Pertanyaan selera singkat (bisa dilewati): gaya warna, logo, kesan, referensi
│   ├── design-direction.md      # Cara menentukan identitas visual unik per web + "sameness check"
│   ├── data-dashboards.md       # Halaman statistik: kartu KPI, warna delta, grafik, format angka Indonesia
│   ├── site-types.md            # Panduan per jenis web: halaman, komponen, kadar teks, preset
│   ├── audit-checklist.md       # Checklist audit per halaman + QA akhir
│   ├── design-tokens.md         # Template token (CSS vars / Tailwind / Bootstrap) + dark mode
│   ├── components.md            # Button, form, card, table responsif, modal, toast, chip pill, stat, dll.
│   ├── admin-panel.md           # Layout sidebar/topbar, grup menu, dashboard bento, tabel, filter
│   ├── style-presets.md         # 7 gaya: Clean Pro, Soft Bento, Mono + Accent, Status Pastel, Editorial Neutral, Soft Glass, Pastel Blocks
│   ├── standards.md             # Lembar standar: angka default semua elemen (spacing, tipografi, ikon, card, tombol, form, modal, tabel, state) dalam 6 bagian
│   ├── composition.md           # Komposisi jarak: dekat = satu kelompok, tanpa celah mati/nempel, sisa ruang layar, tumpukan bawah (bar, FAB, nav), pinggir sejajar
│   ├── visual-fundamentals.md   # 5 dasar desain: grid + kelipatan 4/8, whitespace, hierarki, warna 60-30-10, maks 2 font
│   ├── frameworks-and-libraries.md # Bootstrap, AdminLTE/Stisla/Mazer, Tailwind, shadcn, MUI, Ant, Vuetify, Element Plus, Filament, library ikon
│   ├── reference-images.md      # Gambar referensi user: ambil "rasa"-nya, buang ramainya, tetap menarik
│   ├── layout-system.md         # Logika tata letak rapi: grid, garis sejajar, split header, ritme spacing, anatomi kartu
│   ├── landing-page.md          # Formula landing page: hero, stat strip, langkah, bento fitur + mini-demo, CTA, copywriting
│   ├── mobile-app.md            # Bottom nav, app bar, bottom sheet, onboarding, safe area
│   ├── tablet-layout.md         # Tablet & layar besar: kelas ukuran, rail menu, daftar+detail, batas lebar, rotasi, HP lipat
│   ├── pwa.md                   # Aplikasi yang bisa dipasang: manifest, ikon, service worker, offline, tombol pasang, update
│   ├── theming.md               # Ganti warna seluruh web dari satu tempat + mode gelap
│   └── native-ui.md             # Hilangkan semua tampilan bawaan browser/Windows (popup, balon validasi, kontrol)
├── assets/
│   ├── starter/nuansa.css       # Mekanik siap pakai (layout, komponen, state) + 1 contoh skin; ganti skin per project
│   ├── examples/                # admin-produk.html & admin-statistik.html (patokan kualitas, ?skin=editorial|tech|playful), skins.css, styleguide.html
│   ├── ui-feedback.js / .css    # Pengganti semua popup bawaan: alert/confirm/prompt, balon validasi, "Leave site?", tooltip
│   ├── charts.js                # Grafik bar & area tanpa library: satu data disorot, tooltip, aksesibel
│   ├── ui-controls.css          # Checkbox, radio, select, file input, scrollbar, autofill ikut design system
│   ├── ui-scroll.js             # Baris chip/tab yang di-scroll: chip aktif selalu kelihatan, fade di sisi yang tersembunyi
│   ├── ui-screen.css            # Layar aplikasi: satu elemen menyerap sisa tinggi, kontrol berkumpul di bawah, tumpukan bawah satu ritme
│   ├── ui-adaptive.css          # Mekanik tablet: rail menu, daftar+detail, panel samping, grid, batas lebar, form & sheet adaptif
│   ├── pwa/                     # Template PWA: manifest, sw.js, offline.html, pwa.js/.css (banner offline & update, tombol pasang, panduan iOS)
│   └── theme.js / .css          # Engine tema runtime + panel pemilih warna (Theme.apply, Theme.mountPicker)
├── scripts/
│   ├── check_all.js             # SATU perintah untuk semua cek → LULUS/GAGAL (cakupan halaman, alert, responsif, desain, tombol antar halaman)
│   ├── state_check.js           # Cek kondisi di luar "semua lancar": form kosong, modal, data kosong/error/lambat, hover & fokus
│   ├── login_state.js           # Login sekali, simpan sesi → halaman dashboard di balik login ikut dicek
│   ├── find_pages.py            # Daftar SEMUA halaman (auth, sub-halaman dashboard, modal, tab, 404) → REDESIGN-CHECKLIST.md + cek akhir --verify
│   ├── find_native_dialogs.py   # Cari semua alert/confirm/prompt di project
│   ├── style_audit.py           # Ukur kekacauan styling (warna, font-size, inline style, !important)
│   ├── composition_check.js     # Celah mati, permukaan nempel, tumpukan bawah tabrakan/tidak rata, pinggir meleset; 3 tinggi HP + tablet + desktop, screenshot bertanda
│   ├── device_check.js          # Emulasi HP & tablet asli (potret + lanskap): target sentuh, tablet melar, dua menu, keyboard, rotasi, --standalone
│   ├── pwa_check.js             # Cek PWA: manifest, ikon (zona aman maskable), tag di semua halaman, service worker, offline, tombol pasang/update
│   ├── responsive_check.js      # Screenshot 5 ukuran (375/768/1024/1280/1440) + overflow/layout desktop dipaksakan/tabrakan/meleset/kebanyakan teks + disiplin desain (font, spacing, 60-30-10, hierarki) + aksesibilitas (axe) + performa + stress test
│   ├── extract_colors.py        # Ambil palet warna dari logo / gambar referensi
│   ├── analyze_references.py    # Ukur gambar referensi (warna, ramai/tenang) dan sarankan apa yang diambil
│   ├── extract_design.js        # Pelajari design system web referensi dari URL-nya
│   ├── before_after.js          # Laporan sebelum/sesudah untuk klien (screenshot berdampingan + skor)
│   └── make_styleguide.py       # Halaman style guide otomatis dari token + CSS komponen
└── evals/                       # Test case (format `claude plugin eval`)
```

## Cara pakai

**Claude Code:** salin folder `nuansa-ui-ux-design/` ke `~/.claude/skills/` (untuk semua
project) atau `.claude/skills/` di project Anda. Lalu cukup minta, misalnya:

> Rapikan tampilan admin panel ini biar modern dan minimalis, responsive, dan ganti semua alert() jadi modal.

Contoh perintah lengkap (isi bagian dalam kurung):

> Periksa dan rapikan tampilan web saya sampai nyaman di HP, tablet, dan desktop. Jangan ubah
> fungsi yang sudah jalan. Web: [jenis web]. Teknologi: [React / Vue / HTML]. Gaya: [mis. hitam
> putih, minimalis]. Pengguna utama: [mis. HP Android]. Di akhir, laporkan yang diperbaiki,
> ukuran layar yang diuji, dan yang belum diuji.

**Claude.ai:** upload file `.skill` hasil packaging di Settings → Capabilities → Skills.

Skill otomatis aktif untuk permintaan seperti "redesign", "rapikan tampilan", "biar tidak
jadul", "responsive", "ganti alert jadi modal", "bikin mirip referensi ini", atau "warna
web bisa diganti".

## Fitur utama

- **Prinsip utama: bersih, rapi, tidak kebanyakan teks.** Informasi dipindah dari kalimat ke angka, chip, badge, ikon,
  dan warna. Jumlah teks diukur otomatis (kata per layar, paragraf, tombol, judul).
- **UX dulu, baru visual**: tugas utama user, alur dengan jumlah langkah, sitemap, dan evaluasi heuristik Nielsen.
- **Dashboard & statistik**: kartu KPI dengan pembanding, warna delta sesuai makna, grafik dengan satu data disorot, format angka Indonesia (cek otomatis angka rusak).
- **Kualitas terukur**: aksesibilitas WCAG 2.2 (axe-core), performa (LCP/CLS/TBT, `--slow`), stress test konten ekstrem (`--stress`).
- **Siap diserahkan ke klien**: laporan sebelum/sesudah otomatis dan halaman style guide.
- **Audit dulu, baru ubah**: inventaris fitur dibuat sebelum redesign agar tidak ada yang hilang.
- **Tidak ada halaman yang kelewat**: `find_pages.py` memindai seluruh proyek (Next.js, Nuxt, SvelteKit, React/Vue/Angular
  router, Laravel, Django, Flask, Express, Rails, HTML/PHP biasa) dan membuat `REDESIGN-CHECKLIST.md` berisi semua
  halaman: login, register, lupa password, setiap sub-halaman dashboard beserta modal dan tab-nya, pengaturan, dan 404.
  Komponen dasar (tombol, input, card) wajib dibuat dulu sebelum halaman. Redesign baru dianggap selesai kalau
  `find_pages.py --verify` lolos (tidak ada yang belum dicentang, tidak ada halaman yang terlewat) dan tombol
  terlihat sama di semua halaman.
- **Design tokens**: satu sumber untuk warna, spacing, radius, dan tipografi.
- **Gaya dari gambar referensi**: user menaruh screenshot yang disukai di folder `design-references/`.
  `analyze_references.py` mengukur tiap gambar (warna, bidang kosong, detail halus, warna aksen yang bersaing →
  tenang/seimbang/ramai). Yang diambil hanya "rasa"-nya (warna aksen, bentuk, karakter huruf, satu detail khas),
  ramainya ditinggal (warna berlebih, teks panjang, dekorasi), jadi hasilnya tetap bersih tapi menarik.
- **Sesuai selera user**: sebelum mendesain, AI bertanya singkat soal gaya warna (solid, pastel, senada,
  dua warna, hitam-putih + logo, gelap), warna logo, kesan, dan contoh web/gambar yang disukai.
  Semua bisa dilewati, dan AI akan memakai rekomendasi sesuai jenis web.
- **Custom color selalu ada**: `Theme.apply({ primary: '#d4ff3a', palette: 'tonal', mode: 'dark' })` dan panel
  "Tampilan" siap pakai. Warna hover, tint, dan teks yang aman kontras dihitung otomatis.
- **Tanpa tampilan bawaan browser/Windows**: `UI.confirm()` berbasis Promise, `data-confirm` untuk link/form,
  pesan validasi inline otomatis (tanpa balon "Please fill out this field"), modal "Tinggalkan halaman?" untuk form
  yang belum disimpan, tooltip custom, dan kontrol form yang ikut gaya desain. Cek dengan `find_native_dialogs.py --all`.
- **Belajar dari web referensi**: `extract_design.js --url https://...` mengukur font, skala tipografi, palet, radius, tombol, urutan section, dan grid.
- **Tata letak rapi yang terukur**: aturan grid dan garis sejajar, plus deteksi elemen yang meleset 2–6px dari garis sejajarnya.
- **5 dasar desain yang diukur, bukan cuma ditulis**: spacing kelipatan 4/8, whitespace, hierarki visual
  (satu tombol utama, judul bertingkat), warna 60-30-10, dan maksimal 2 font dengan satu skala ukuran.
  `responsive_check.js` melaporkan misalnya "6 font family", "aksen menutupi 76% layar", atau
  "4 tombol utama bersaing", lengkap dengan contoh elemennya.
- **Satu lembar standar**: `references/standards.md` merangkum nilai default setiap elemen (spacing 4–48, body 14–16px,
  ikon 16/20/24, radius card 8–12px, tombol 40/32px, form, modal, tabel, responsive, state) dalam 6 bagian:
  filosofi desain, fondasi visual, sistem komponen, logika UX, responsive & aksesibilitas, audit & quality gate.
- **Satu perintah, semua cek**: `check_all.js` menjalankan cek cakupan halaman, alert bawaan, responsif + desain di semua
  route (halaman login/publik tanpa sesi, dashboard dengan sesi dari `login_state.js`), dan kesamaan tombol antar halaman,
  lalu menampilkan LULUS/GAGAL. Situs HTML biasa langsung dijalankan otomatis.
- **Pakai framework/template yang ada**: panduan mengubah tema Bootstrap, AdminLTE, Stisla, Mazer, Tailwind, shadcn/ui,
  MUI, Ant Design, Vuetify, Element Plus, dan Filament dari sumber temanya, bukan menimpa style per halaman.
- **Semua kondisi dicek, bukan cuma saat semuanya lancar**: `state_check.js` mengirim form kosong (tanpa benar-benar
  mengirim), membuka setiap modal di layar HP (muat? bisa ditutup Esc? fokus pindah?), memalsukan data kosong, API gagal,
  dan API lambat untuk halaman yang mengambil data JSON, serta mengecek setiap tombol bereaksi saat disorot mouse dan
  dipilih lewat keyboard. Request selain GET diblokir supaya aman.
- **Hierarki dan ruang kosong terukur**: `responsive_check.js` menampilkan 3 elemen yang "pertama terlihat", memastikan judul
  dan tombol utama ada di layar pertama, dan mengukur persentase ruang kosong dari screenshot (di bawah 35% = terlalu padat).
- **Ikon seragam**: satu set ikon, ukuran 16/20/24, ketebalan garis sama, tanpa emoji sebagai ikon. Dicek otomatis.
- **Jalur cepat**: perbaikan kecil, satu halaman, redesign penuh, atau web baru punya langkahnya masing-masing,
  jadi tugas kecil tidak melewati proses panjang.
- **Detail kecil ikut rapi**: label tombol tidak mepet ke border, tombol berdampingan sama tinggi, pasangan
  "Keranjang + Beli" di kartu sempit otomatis jadi ikon + tombol utama, baris chip yang di-scroll tidak
  kepotong di pinggir dan chip aktif selalu kelihatan. Semuanya dicek otomatis oleh `responsive_check.js`.
- **HP, tablet, dan laptop punya susunan sendiri**: bukan tampilan desktop yang dipaksakan mengecil. Sidebar jadi
  drawer/rail di bawah 1024px, grid 3–4 kolom turun ke 2 lalu 1, tombol header ditumpuk atau diringkas, tabel
  di-scroll di dalam kartunya. `responsive.md` berisi baseline CSS anti-luber dan tabel "penyebab → perbaikan";
  `responsive_check.js` menandai **layout desktop dipaksakan** (kalimat di kolom sempit, teks < 12px di HP,
  sidebar masih makan tempat di HP).
- **Verifikasi otomatis**: cek overflow, elemen bertabrakan, teks terpotong, touch target kecil di 375/768/1024/1280/1440px.
- **Tablet punya tata letak sendiri**: bukan kolom HP yang dilebarkan. Bottom nav berubah jadi rail menu di samping
  (≥ 640px), daftar + detail berdampingan (≥ 1024px), teks maksimal ~70 karakter per baris, form maksimal 640px,
  aksi yang muncul saat hover tetap bisa dijangkau di layar sentuh, dan orientasi tidak dikunci.
  `device_check.js` mengecek di HP dan tablet asli yang diemulasi (iPhone, Pixel, iPad mini/Air/Pro, Galaxy Tab),
  potret dan lanskap, termasuk keyboard di layar yang menutupi kolom isian dan isian yang hilang saat layar diputar.
- **Bisa dipasang di HP (PWA)**: template manifest, ikon, service worker (halaman: jaringan dulu → offline page;
  file statis: cache dulu), halaman offline, banner "Kamu sedang offline", banner "Versi baru tersedia · Muat ulang",
  dan tombol "Pasang aplikasi" buatan sendiri (bukan popup browser), plus panduan khusus iPhone/iPad.
  `pwa_check.js` menguji semuanya, termasuk membuka aplikasi dalam keadaan offline. Ini juga dasar untuk dibungkus
  jadi APK nanti.
- **Jarak yang seimbang, bukan cuma angka yang benar**: jarak harus sesuai hubungan (yang berkaitan dekat, beda
  kelompok jelas terpisah). `composition_check.js` menandai celah mati (misalnya 8px antar baris lalu tiba-tiba
  70px kosong), kartu/tombol yang nempel, bar Bayar + tombol bulat + bottom nav yang jaraknya tidak rata atau
  bertabrakan, dan pinggir yang meleset 1–6px dari garis tepi. Dicek di 3 tinggi HP, jadi celah yang makin lebar
  di HP tinggi ikut ketahuan, lalu disimpan screenshot dengan tanda merah di setiap masalah. Ikut berjalan di
  `check_all.js` (lewati dengan `--no-composition`).
- **Sapuan layar dan tema gelap**: `check_all.js --matrix --dark` mengecek 320, 360, 390, 768, 1024,
  1366, 1920 px dan HP miring 844×390, lalu sekali lagi dalam mode gelap.
- **Data jelek dan keadaan sulit**: teks "null/undefined/NaN", gambar rusak, `console.error`, `overflow: hidden`
  yang menyembunyikan luberan, tombol utama dialog yang tak terjangkau (layar 320px, HP miring, judul 200 huruf),
  offline, izin ditolak (403), dan tombol "Coba lagi" yang hilang.
- **Menu, daftar panjang, dan buka-tutup**: `state_check.js` membuka setiap menu dropdown di layar HP (keluar layar?
  terpotong? tertutup dengan Esc dan ketukan di luar?), mencoba data 1 item dan 2.000 item (rusak? macet? dirender
  semua sekaligus?), dan memastikan posisi scroll benar setelah dialog ditutup lalu dibuka lagi.
- **Opsional di cek akhir**: `check_all.js --devices --pwa` menambahkan cek HP/tablet dan PWA. Tanpa flag ini,
  `check_all.js` berjalan persis seperti sebelumnya (kalau ada manifest, hanya muncul info).

## Uji cepat script

```bash
python nuansa-ui-ux-design/scripts/find_native_dialogs.py path/ke/project
python nuansa-ui-ux-design/scripts/style_audit.py path/ke/project
npm i -D axe-core   # opsional, untuk cek aksesibilitas
node   nuansa-ui-ux-design/scripts/responsive_check.js --url http://localhost:8000 --paths / /admin --stress --slow
node   nuansa-ui-ux-design/scripts/composition_check.js --url http://localhost:8000 --paths / /kasir
node   nuansa-ui-ux-design/scripts/device_check.js --url http://localhost:8000 --paths / /pesanan --devices tablets
node   nuansa-ui-ux-design/scripts/pwa_check.js --url http://localhost:8000 --paths / /pesanan --root public
node   nuansa-ui-ux-design/scripts/check_all.js --root . --url http://localhost:8000 --devices --pwa
node   nuansa-ui-ux-design/scripts/check_all.js --root . --url http://localhost:8000 --matrix --dark
node   nuansa-ui-ux-design/scripts/before_after.js --before ui-before --after ui-after --out ui-report
python nuansa-ui-ux-design/scripts/make_styleguide.py --tokens css/tokens.css --css css/components.css --out styleguide.html
```
