# Portal Karier & Ruang HR — CV Kunikita Persada

Portal lowongan dan dashboard HRD dengan alur lamaran melalui WhatsApp.

## Menjalankan proyek

Prasyarat: Node.js 22 atau lebih baru dan npm.

1. Ekstrak arsip, lalu buka folder `hrd-main`.
2. Letakkan file `.env` atau `.env.local` yang sudah digunakan oleh instalasi Anda pada akar proyek ini. **Pertahankan nilai konfigurasi yang lama.**
3. Jalankan:

   ```bash
   npm ci
   npm run dev
   ```

4. Buka `http://localhost:3000`.

Arsip sumber yang diterima hanya memuat `.env.example`; tidak ada `.env` produksi di dalamnya. File contoh tersebut tetap disertakan tanpa perubahan. Jangan menimpa konfigurasi aktif dengan contoh ini.

Untuk produksi:

```bash
npm run build
npm start
```

Perintah `npm start` menjalankan output standalone yang sudah dikonfigurasi pada proyek, membaca konfigurasi lingkungan dari akar proyek, dan menyiapkan aset statis secara otomatis.

Gunakan variabel lingkungan yang sama pada layanan hosting Anda sebelum melakukan build. Tidak ada nomor HRD cadangan di source: tujuan WhatsApp mengikuti `NEXT_PUBLIC_HR_WHATSAPP` yang sudah ada.

## Halaman

| URL | Fungsi |
| --- | --- |
| `/` | Portal karier, pencarian lowongan, detail, dan form lamaran |
| `/admin/login` | Login tim HRD |
| `/admin` | Dashboard rekrutmen |
| `/hrd/login` | Jalur login HRD yang tetap didukung |
| `/hrd` | Dashboard yang sama dengan `/admin` |

## Alur lamaran WhatsApp

1. Pelamar memilih lowongan yang aktif.
2. Pelamar mengisi **nama lengkap** dan **jurusan** sesuai pendidikannya.
3. Server memvalidasi isian dan menyiapkan pesan lamaran formal untuk posisi tersebut.
4. WhatsApp HRD terbuka dengan pesan yang sudah terisi.
5. Pelamar memeriksa pesan, menekan **Kirim**, dan melampirkan CV/dokumen pendukung langsung di chat.

Tombol tidak mengirim pesan atau melampirkan CV secara otomatis. Alur baru ini tidak memasukkan baris baru ke tabel `applications` dan tidak mengklaim bahwa pesan telah terkirim. Percakapan WhatsApp juga tidak disinkronkan otomatis ke dashboard.

## Dashboard HRD

- Ringkasan menggunakan jumlah lowongan dan arsip pelamar yang benar-benar dimuat.
- Lowongan dapat dicari, dibuat, diedit, diaktifkan, dinonaktifkan, dan dihapus setelah konfirmasi.
- Lowongan aktif dengan tenggat yang belum lewat ditampilkan di portal publik. Tanggal menggunakan zona Asia/Jakarta.
- Arsip pelamar yang sudah ada tetap dapat dibaca, dicari, difilter, diperbarui statusnya, dihubungi, dan diekspor menjadi CSV.
- CSV menggunakan UTF-8, mendukung nilai yang berisi tanda kutip atau koma, dan menetralkan awalan formula spreadsheet.
- Data yang sesuai skema SQL asli maupun format quick-apply lama dipetakan saat dibaca. Nilai status database tetap dipertahankan dan pilihan perubahan status mengikuti format baris asalnya.
- Menghapus lowongan yang masih terkait data pelamar menampilkan penjelasan ketika database menolak penghapusan; nonaktifkan lowongan jika tetap ingin menyimpan riwayatnya.

## Konfigurasi dan database

Pembaruan ini **tidak memerlukan migrasi database**. Jangan menjalankan ulang `supabase/schema.sql` untuk menerapkan perubahan tampilan atau alur WhatsApp.

Berkas berikut dipertahankan identik dengan arsip awal:

- `.env.example`
- `next.config.ts`, termasuk pemetaan variabel lingkungan yang sudah ada
- `supabase/schema.sql`
- Semua berkas dalam `src/lib/supabase/`

`PRESERVED_FILES.sha256` berisi checksum berkas tersebut untuk pengecekan. Tidak ada akun admin atau kredensial produksi baru yang dibuat. Akses HRD tetap menggunakan akun Supabase dan profil admin aktif milik Anda.

## Pemeriksaan kode

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Atau jalankan lint, TypeScript, dan unit test bersama:

```bash
npm run check
```

`tests/backend.test.cjs` menguji validasi lamaran, penyusunan URL WhatsApp, pengelolaan lowongan, kompatibilitas data pelamar, dan autentikasi dengan mock. Pengujian ini tidak membaca `.env`, tidak menggunakan jaringan, dan tidak mengubah database.

Lihat `PERUBAHAN.md` untuk rincian perubahan dan hasil pemeriksaan versi final.

## Isi arsip

Arsip final memuat source code, logo asli, konfigurasi proyek, package lock, dokumentasi, dan unit test. `node_modules`, `.next`, cache TypeScript, data simulasi pengujian, dan log tidak dipaketkan. Jalankan `npm ci` untuk memasang dependensi.

Skrip pembentuk/patch lama (`patch-*.sh` dan `stage*.sh`) tidak dipaketkan karena dapat menimpa source final dengan implementasi lama. Proyek final langsung dijalankan menggunakan perintah npm di atas.
