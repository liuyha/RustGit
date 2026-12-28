<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Klien Git desktop yang dikembangkan dengan Rust</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a><br>
  <strong>Bahasa&nbsp;Indonesia</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#kelola-git-di-satu-tempat">Kelola Git di satu tempat</a> ·
  <a href="#commit-dengan-bantuan-ai">Commit dengan bantuan AI</a> ·
  <a href="#mulai-cepat"><strong>Mulai cepat</strong></a>
</p>

## Kelola Git di satu tempat

Kelola beberapa repositori dalam satu jendela. Pilih cabang di sebelah kiri, periksa riwayat commit dan perbedaan kode di tengah, lalu pilih berkas dan siapkan commit di sebelah kanan. Saat Anda berpindah proyek, RustGit menyimpan daftar berkas yang terbuka, draf pesan commit, dan rencana pembagian commit untuk setiap worktree.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="Jendela RustGit dengan cabang search terpilih di kiri, grafik commit dan perubahan berkas di tengah, serta 5 dari 7 berkas tercentang di kanan.">
</picture>

- **Kelola repositori.** Buat, klon, atau buka repositori. Kembali ke proyek terbaru lewat bar menu macOS atau baki sistem Windows. RustGit tetap berjalan di latar belakang saat Anda menutup jendela. Untuk keluar dari aplikasi, pilih **Quit RustGit**.
- **Baca berkas proyek.** Kode ditampilkan dengan penyorotan sintaks ala IntelliJ IDEA. Berkas Markdown terbuka dalam mode pratinjau dengan daftar isi yang bisa dilipat di sebelah kiri. Pilih **Source + Preview** untuk melihat teks sumber dan pratinjau sekaligus.
- **Telusuri perubahan kode.** Filter commit berdasarkan penulis, tanggal, atau jalur berkas. Lihat siapa yang terakhir mengubah suatu baris dan bandingkan dua versi secara berdampingan.
- **Kelola cabang.** Buat cabang dari commit terdahulu, bandingkan dua cabang, lihat pratinjau hasil penggabungan, dan selesaikan konflik di editor tiga panel.
- **Pilih perubahan.** Mencentang berkas tidak mengubah indeks Git. Untuk berkas bertanda **Index only**, hanya versi yang sudah masuk ke staging area yang disertakan dalam commit. Perubahan setelahnya tetap ada di direktori kerja.
- **Periksa sebelum melakukan push.** Buka daftar commit yang akan dikirim, lalu periksa remote dan cabang tujuan. Jika push gagal, commit lokal tetap tersimpan. Anda cukup mengulangi push.

## Commit dengan bantuan AI

Hubungkan [Codex CLI, Claude Code, Ollama, atau klien lain](#ai-dan-privasi) agar AI menyusun pesan commit dari perubahan yang dipilih atau mengelompokkan berkas berdasarkan tujuan perubahan terlebih dahulu. Anda bisa menyunting kelompok dan pesannya. Di jendela utama, **Commit** langsung membuat commit lokal. Sebelum push, periksa tujuan dan daftar commit yang akan dikirim.

Di menu baki sistem, **Commit** dan **Commit and Push** membuat pesan baru dari perubahan yang dicentang dan otomatis membuat commit lokal dalam mode **Normal** maupun **Aggregate**. **One-Click Batch Commit** membuat pesan dan commit lokal untuk setiap kelompok tanpa melakukan push. Ketiga tindakan ini berjalan di latar belakang tanpa membuka jendela utama.

Periksa remote, cabang tujuan, dan daftar commit yang belum dikirim di menu tersebut. Dengan memilih **Commit and Push**, Anda menyetujui pengiriman commit baru beserta semua commit dalam daftar. RustGit langsung mengirimkannya tanpa meminta konfirmasi lagi.

Anda menambahkan navigasi keyboard ke hasil pencarian sekaligus memperbarui nomor versi dan catatan rilis. Bagaimana Anda akan membagi perubahan pada **7 berkas** ini ke dalam commit?

| Mode | Hasil commit dalam contoh ini |
| --- | --- |
| [Mode normal](#mode-normal) | Buat commit untuk 5 berkas fitur saja. Perubahan untuk rilis tetap di direktori kerja. |
| [Mode gabungan](#mode-gabungan) | Gabungkan 7 berkas dalam satu commit dengan dua butir penjelasan di isi pesan. |
| [Mode pengelompokan cerdas](#mode-pengelompokan-cerdas) | Buat dua commit, satu untuk fitur dan satu untuk rilis. Anda bisa meninjau atau membatalkan masing-masing secara terpisah. |

### Mode normal

Dalam mode **Normal**, centang 5 berkas yang berkaitan dengan navigasi keyboard saja, lalu klik **Generate message**. Templat bawaan **Conventional commits** menghasilkan judul satu baris. Periksa berkas dan perubahannya, sesuaikan judul jika perlu, lalu klik **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Jendela lengkap RustGit dengan mode normal disorot di kanan bawah. Judul yang dihasilkan untuk 5 berkas terpilih adalah “💥 feat(search): navigate results with arrow keys”.">
</picture>

### Mode gabungan

Centang semua 7 berkas, pilih **Aggregate**, lalu klik **Generate message**. AI merangkum perubahan dalam satu judul dan menjelaskan navigasi keyboard serta persiapan rilis 1.4.0 dalam dua butir terpisah. Klik **Commit** untuk menambahkan satu commit ke riwayat Git.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Jendela lengkap RustGit dengan mode gabungan disorot di kanan bawah. Ketujuh berkas terpilih. Di bawah judul “Add keyboard navigation and prepare 1.4.0” ada dua butir tentang fitur pencarian dan pembaruan versi.">
</picture>

> Mode normal dan gabungan juga mendukung commit per blok perubahan (hunk). Jika satu berkas teks berisi beberapa perubahan terpisah yang belum masuk ke staging area, centang bagian yang diperlukan saja di tampilan diff.

### Mode pengelompokan cerdas

#### Langkah 1. Buat rencana commit

Centang ketujuh berkas dan pilih **Smart batches → Suggest batches**. AI mengelompokkan berkas secara utuh. Kelompok pertama berisi kode fitur, pengujian, dan dokumentasi. Kelompok kedua berisi nomor versi dan catatan rilis. Periksa isi dan urutan kelompok sebelum membuat pesan di sebelah kanan.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Jendela lengkap RustGit dengan dua kelompok disorot di kiri rencana commit. Kelompok pertama berisi 5 berkas navigasi keyboard, sedangkan kelompok kedua berisi package.json dan CHANGELOG.md.">
</picture>

RustGit mengingatkan Anda untuk memeriksa `package.json`. Kali ini hanya nomor versi yang berubah, jadi Anda bisa menundanya bersama `CHANGELOG.md` hingga hari rilis. Jika berkas itu juga menambahkan dependensi yang dibutuhkan fitur baru, seret ke kelompok pertama atau gabungkan kedua kelompok.

#### Langkah 2. Buat pesan untuk setiap kelompok

Klik **Generate all messages**. RustGit memproses kelompok tercentang yang belum memiliki judul secara berurutan. Setiap kali, hanya diff kelompok tersebut yang dikirim. Anda bisa menyunting atau membuat ulang satu pesan saja. Jika proses terhenti, pesan yang sudah selesai tetap tersimpan. Klik lagi untuk melanjutkan sisanya.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Jendela lengkap RustGit dengan dua pesan disorot di kanan rencana commit. Pesan pertama adalah “💥 feat(search): navigate results with arrow keys” dan pesan kedua adalah “🏰 chore(release): bump to 1.4.0 and add notes”.">
</picture>

- **Buat kedua commit sekarang.** Periksa perubahan, lalu klik **Commit 2 groups**. Dua commit baru muncul di riwayat Git sesuai urutan yang ditampilkan.
- **Commit fitur hari ini, rilis hari Jumat.** Hapus centang pada kelompok kedua, lalu klik **Commit 1 group**. Perubahan pada `package.json` dan `CHANGELOG.md` tetap ada di direktori kerja.

## Mulai cepat

Gunakan [aplikasi desktop](#aplikasi-desktop) untuk mengelola repositori lokal atau coba bagi perubahan menjadi beberapa commit dengan data contoh di [demo peramban](#demo-peramban).

Instal Git, Node.js 22.13 atau yang lebih baru, dan npm, lalu klon repositori. Jika kode sumber sudah tersedia, buka direktori utama proyek dan pilih salah satu cara di bawah ini.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Aplikasi desktop

RustGit mendukung Mac dengan Apple silicon dan Windows x64. Instal Rust versi stabil dan ikuti [panduan prasyarat Tauri 2](https://v2.tauri.app/start/prerequisites/) untuk memasang dependensi sistem. Windows juga memerlukan WebView2.

Jalankan perintah berikut dari direktori utama proyek.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

Aplikasi desktop menjalankan perintah Git sungguhan. Untuk percobaan pertama, buka repositori uji. Tekan `⌘K` di macOS atau `Ctrl+K` di Windows untuk beralih ke panel commit. Tulis pesan sendiri atau [siapkan asisten commit](#ai-dan-privasi).

Tekan `Shift` dua kali untuk membuka **Search Everywhere**. Anda bisa mencari berkas, simbol, teks, riwayat Git, dan tindakan. Tekan `Tab` untuk berpindah kategori dan `Enter` untuk membuka hasil yang dipilih atau menjalankan tindakan.

Di **Settings → Appearance & Behavior → Appearance & Layout → Interface language**, pilih bahasa Inggris, bahasa Mandarin dengan aksara sederhana, atau bahasa sistem. Anda bisa mengatur bahasa keluaran AI secara terpisah.

Pull memerlukan worktree yang bersih dan hanya mendukung penggabungan fast-forward. RustGit tidak pernah melakukan force push. [Pelajari operasi dan perlindungan Git](../../rust-git-desktop/README.md#git-操作与保护).

### Demo peramban

Demo ini memakai repositori contoh di memori. Pengelompokan dan pembuatan pesan disimulasikan berdasarkan jalur berkas. Anda tidak perlu menginstal Rust atau menyiapkan AI. Demo tidak menjalankan Git, mengakses repositori jarak jauh, atau memanggil model.

Jalankan perintah berikut dari direktori utama proyek.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Buka alamat lokal yang ditampilkan Vite dan coba tunda satu kelompok perubahan.

1. Di `iccs-admin-web`, biarkan lima berkas awal tetap terpilih dan centang juga `SampleList.tsx`.
2. Pilih **Smart batches → Generate commit plan**. Periksa ketiga kelompok beserta pesan yang dihasilkan untuk setiap kelompok.
3. Hapus centang pada kelompok yang berisi `.env.test` lalu klik **Commit 2 batches**. Riwayat akan menampilkan dua commit baru. `.env.test` dan `.openidea/.gitignore` tetap berada di direktori kerja.

Muat ulang halaman untuk mengembalikan contoh ke kondisi awal. Untuk mencobanya secara luring, jalankan `npm run build` di `rust-git-prototype/`, lalu buka `dist/RustGit.html`.

## AI dan privasi

1. **Siapkan klien.** Untuk Codex CLI atau Claude Code, masuk terlebih dahulu di komputer Anda. Untuk Ollama, API yang kompatibel dengan OpenAI, Azure OpenAI, atau Anthropic, tambahkan atau sunting koneksi di **Settings → AI → LLM Clients**. Jika klien memerlukan kunci, masukkan nama variabel lingkungan yang menyimpan kunci tersebut.
2. **Pilih templat commit.** Di **Settings → AI → Commit Assistant**, pilih klien, bahasa keluaran, dan prompt secara global atau khusus untuk worktree saat ini. Mode normal, mode gabungan, rencana pengelompokan, dan pesan tiap kelompok bisa menggunakan templat yang berbeda.
3. **Periksa data yang akan dikirim.** Buka menu di samping tombol pembuatan pesan atau rencana dan pilih **Preview current input… → Review actual diff…** untuk melihat isi dan tujuan pengiriman. Pratinjau tidak memanggil model.

> **Saat Anda membuat pesan atau rencana, RustGit langsung mengirim diff yang dipilih ke klien yang dikonfigurasi.** CLI lokal juga bisa menggunakan layanan cloud. Draf commit disimpan sebagai teks biasa di `~/.rust-git/rust-git.sqlite3`. Cadangan basis data juga tidak dienkripsi.

## Pengembangan dan dokumentasi

Aplikasi desktop menggunakan Tauri 2, Rust, React, dan TypeScript. Di `rust-git-desktop/`, jalankan `npm test` dan `npm run test:rust` untuk menguji aplikasi. Perintah `npm run desktop:build` menghasilkan berkas eksekusi versi rilis. Lihat [panduan build](../../rust-git-desktop/README.md#运行与构建) untuk membuat paket aplikasi macOS atau arsip ZIP Windows.

Saat [melaporkan masalah](https://github.com/liuyha/RustGit/issues), sertakan sistem operasi, versi Git, dan langkah untuk mereproduksi masalah tersebut.

[Aplikasi desktop](../../rust-git-desktop/README.md) · [Demo peramban](../../rust-git-prototype/README.md) · [Desain produk](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Penyimpanan lokal](../../docs/RustGit-工作空间持久化设计.md) · [Uji penerimaan](../../docs/RustGit-桌面版验收.md) · [Panduan kontribusi](../../AGENTS.md)
