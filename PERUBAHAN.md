# Perubahan versi final

Tanggal pengerjaan: 9 Desember 2026.

## Desain

- Portal karier menggunakan palet krem, merah, arang, dan aksen kuning yang mengikuti logo asli.
- Navigasi responsif, judul utama, daftar lowongan, panduan melamar, FAQ, dan footer diperbarui.
- Pencarian, filter divisi/jenis pekerjaan, pengurutan, pemuatan hasil tambahan, dan tautan berbagi lowongan berfungsi.
- Dialog detail lowongan dan lamaran mendukung keyboard, tombol Escape, pemulihan fokus, dan penguncian gulir latar.
- Login HRD dan dashboard menggunakan desain yang seragam, termasuk sidebar desktop dan navigasi ringkas pada HP.
- Ditambahkan tampilan pemuatan, kesalahan, halaman tidak ditemukan, dan kondisi daftar kosong.

## Lamaran WhatsApp

- Nama lengkap dan jurusan menjadi isian wajib.
- Posisi mengikuti lowongan yang dipilih.
- Pesan lamaran formal disusun dan di-URL-encode di server.
- Nomor tujuan mengikuti konfigurasi HRD yang sudah ada; nomor lokal `08…` dinormalisasi ke `628…`.
- Isian tidak valid, konfigurasi yang belum tersedia, serta kegagalan permintaan ditampilkan sebagai pesan yang jelas.
- Tombol tidak mengirim pesan otomatis. Pelamar tetap menekan Kirim dan melampirkan CV di WhatsApp.
- Tidak ada penambahan baris `applications` pada alur baru; dashboard tetap menampilkan arsip pelamar yang sudah tersimpan.

## Perbaikan fungsi

- `/admin` dan `/hrd` memakai pembacaan data dashboard yang sama.
- Pembacaan arsip pelamar menyesuaikan `phone`/`whatsapp_number`, judul lowongan, dan kelompok status tanpa mengubah skema database.
- Diperbaiki ketidaksesuaian tipe pada action pengelolaan lowongan lama; entry point lama tetap diteruskan ke implementasi yang tervalidasi.
- Validasi server mencakup ID, tanggal kalender yang valid, kualifikasi lowongan, nama, jurusan, dan posisi.
- Status pelamar yang ditawarkan mengikuti model data asalnya, sehingga enum standar dan status format lama tidak tercampur.
- Mutasi memeriksa keberadaan data dan memperbarui cache halaman terkait.
- Login memeriksa admin aktif dan role yang diizinkan. Tujuan setelah login dibatasi ke jalur dashboard internal.
- Middleware utama mencakup kedua jalur admin; pemeriksaan akses pada server tetap diterapkan.
- Pesan error yang dikirim ke client tidak memuat rincian internal database.
- Ekspor arsip menggunakan CSV UTF-8 dengan pengutipan nilai dan mitigasi formula spreadsheet.
- Perintah development diperbaiki agar tidak bergantung pada sintaks environment khusus shell Unix.
- Perintah produksi menjalankan output standalone, membaca environment lama dari akar proyek, dan menyiapkan aset statis.
- Konfigurasi ESLint ditambahkan, disertai unit test yang bisa dijalankan kembali.
- Dependensi validasi diperbarui, PostCSS versi perbaikan diterapkan pada dependensi Next.js, dan dependensi XLSX yang tidak lagi digunakan dihapus.

## Hasil pemeriksaan

| Pemeriksaan | Hasil |
| --- | --- |
| TypeScript | Lulus |
| ESLint | Lulus tanpa warning |
| Unit test backend | 15 pengujian lulus |
| Build produksi | Lulus |
| Instalasi bersih dari lockfile (`npm ci`) | Lulus |
| Alur publik desktop/HP | 12 kelompok pemeriksaan lulus |
| Alur admin desktop/HP | 17 kelompok pemeriksaan lulus |
| Pemeriksaan akhir login responsif | 4 pemeriksaan lulus; tombol login terlihat pada layar 390 × 844 |
| Audit dependensi produksi | 0 temuan pada saat pemeriksaan |
| Integritas environment, konfigurasi koneksi, dan SQL | 7 berkas identik dengan arsip awal |

Pemeriksaan browser menggunakan build produksi, browser headless, dan server Supabase simulasi. Pemeriksaan mencakup hasil URL WhatsApp, formulir wajib, pencarian/filter, dialog keyboard, login, akses dashboard, CRUD lowongan sementara, status pelamar, unduhan CSV, serta logout. Navigasi WhatsApp/email dicegat selama pengujian, sehingga tidak ada pesan eksternal yang dikirim.

Pengujian tidak menggunakan database atau kredensial produksi Anda. Nomor HRD dan akun Supabase asli tetap berasal dari konfigurasi instalasi lama.

## Berkas yang dipertahankan

`.env.example`, `next.config.ts`, `supabase/schema.sql`, serta seluruh berkas `src/lib/supabase/` dipertahankan byte demi byte. Daftar checksum tersedia pada `PRESERVED_FILES.sha256`.

Tidak ada migrasi SQL yang perlu dijalankan. Arsip awal tidak berisi `.env` produksi; gunakan file environment yang selama ini dipakai oleh instalasi Anda.

## Isi ZIP final

Source lengkap, logo asli, konfigurasi, lockfile, dokumentasi, dan unit test disertakan. Dependensi hasil instalasi, hasil build, cache, log, server/data simulasi, dan skrip patch/stage lama dikeluarkan dari paket final.
