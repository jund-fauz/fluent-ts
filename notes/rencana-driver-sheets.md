# Rencana fase 4b: driver Google Sheets

Status: rancangan, belum dikodekan. Keputusan final ditulis sebagai decision baru setelah semua poin disetujui pengguna.

## Sudah disetujui pengguna (2026-12-23)

- Olah data dan CRUD lewat driver di fluent-ts. Urusan tampilan (format, merge, warna) jadi library terpisah nanti.
- Akses lewat `fetch` ke REST API (tanpa `googleapis`). Login service account dibuat sendiri dengan WebCrypto (JWT RS256), dan sudah terbukti jalan.
- Tiga cara login disediakan. Default-nya service account:
  - `{ serviceAccount }`: path atau isi JSON key;
  - OAuth: `{ accessToken }` atau `{ refreshToken, clientId, clientSecret }`;
  - `{ apiKey }`: hanya baca, dan hanya untuk sheet publik.
- Konfigurasi koneksi berbentuk `{ driver: 'sheets', spreadsheetId, auth }`.
- Satu tab = satu tabel, baris 1 = header kolom, satu baris = satu record.
- Isi tab diambil per query, lalu `where`/`orderBy`/`limit`/aggregate dijalankan di JS. `join` dan raw SQL tidak didukung dan langsung error.
- ID baru = `max(id) + 1`.
- Angka dan boolean dibaca apa adanya. Tanggal dibaca sebagai teks, lalu diubah lewat cast model.
- Kolom formula dikenali otomatis. Kolom itu tidak pernah ditimpa, dan diisi otomatis saat `create`.
- Default cara hapus: `'clear'` kalau tab punya formula antarbaris, `'remove'` kalau tidak. Model bisa menimpanya.

## Masih dibahas

- **Transaksi di level aplikasi:**
  - perubahan ditampung di memori, lalu dikirim saat `commit()`;
  - kalau payload kecil, cukup satu `batchUpdate` (atomik);
  - kalau besar, lewat sheet staging, lalu satu `batchUpdate` kecil untuk menyalin.
- **Bentrok dengan orang yang mengedit lewat tampilan Sheets:**
  - baris selalu dicari lewat primary key tepat sebelum menulis, tidak pernah lewat nomor baris yang diingat;
  - bentrok dicek per baris yang disentuh, bukan lewat versi file Drive. Versi file berubah setiap ada editan apa pun, jadi terlalu sering bentrok;
  - baris tanpa `id` ikut terbaca, tapi tidak bisa di-update atau dihapus.
- **Bentrok dicek per sel** (permintaan pengguna 2026-12-23, menggantikan pengecekan per baris):
  - `update`/`save` hanya menulis sel yang berubah (atribut dirty), tidak menimpa satu baris penuh;
  - bentrok hanya kalau sel yang sama sudah diubah orang sejak dibaca. Pembandingnya nilai asli model (`getOriginal`) dengan nilai sel sekarang. Editan orang di sel lain pada baris yang sama tetap aman dan tidak tertimpa;
  - `delete` menghapus semua sel, jadi bentroknya dicek di semua sel baris itu.
- **Opsi force** (permintaan pengguna 2026-12-23): kalau bentrok, commit ditolak secara default, tapi harus ada opsi untuk tetap menimpa. Usulan, nama belum disetujui: `{ force: true }` di `save`/`update`/`delete` dan di `DB.transaction(cb, { force: true })`, plus default per koneksi. Mode primary key tetap mencari baris lewat id. Mode nomor baris langsung menulis ke nomor itu.
- **Dua mode identitas baris** (usulan pengguna 2026-12-23): lewat primary key (default) atau lewat nomor baris. Usulan: konstanta khusus di `static primaryKey`, nama belum disetujui (`ROW_NUMBER` / `SHEET_ROW` / `ROW`). Mode nomor baris memakai default hapus `'clear'`, isi baris dicek sebelum menulis, dan nomor baris model yang sudah dimuat disesuaikan setelah `'remove'`.
- **Pilihan untuk `'clear'`:** kosongkan baris, atau hapus baris lalu benerin formula baris di bawahnya. Formula baris yang dihapus ditulis ulang apa adanya ke posisi yang sama. Kalau ada formula lain yang menunjuk baris itu, jatuh ke `'clear'`.
- **Cache header** (permintaan pengguna 2026-12-23):
  - header dan peta kolom formula per tab disimpan di cache koneksi, dengan masa berlaku yang bisa diatur dan bisa di-`refresh()` manual;
  - usulan: setiap penulisan ikut membaca baris header dalam request pengecekan yang sama, jadi penulisan tidak pernah memakai peta kolom yang basi;
  - nama API dan default masa berlakunya belum disetujui.
- **Cara mengenali formula antarbaris:**
  - baca dengan `valueRenderOption=FORMULA`;
  - urai referensi sel, lalu bandingkan nomor barisnya dengan baris sel itu sendiri;
  - hasilnya disimpan per tab di koneksi dan dibaca ulang kalau header berubah atau lewat batas waktu.

## Batasan Sheets API

Sumber: https://developers.google.com/workspace/sheets/api/limits (dibaca 2026-12-23).

- **Ukuran payload:** tidak ada batas keras ("no hard size limits for an API request"). Google **menyarankan maksimal 2 MB**, dan memperingatkan bahwa komponen lain di jalur request bisa menolak payload besar. Halaman itu tidak menyebut batas jumlah subrequest di `batchUpdate`.
- **Waktu proses:** lewat 180 detik, request gagal dengan error timeout.
- **Kuota:** baca 300/menit per project dan 60/menit per pengguna per project. Tulis juga 300/menit per project dan 60/menit per pengguna per project. Kalau terlewati, hasilnya HTTP 429, dan Google menyarankan exponential backoff.
- **Satu batch = satu request:** "Each batch request, including any subrequest, is counted as one API request".
- **Atomik:** "All Sheets requests are applied atomically". Kalau satu subrequest tidak valid, tidak ada yang diterapkan.

Akibatnya untuk driver:
- payload `batchUpdate` dijaga di bawah batas yang bisa diatur, default 2 MB;
- transaksi yang lebih besar lewat sheet staging;
- semua request diberi retry dengan backoff untuk 429;
- query di dalam satu proses sebisa mungkin memakai satu kali baca per tab, supaya hemat kuota 60/menit.

## Lingkungan tes

- Project GCP `fluent-ts-sheets-00627`, dengan Sheets API dan Drive API aktif.
- Service account `fluent-ts-test@fluent-ts-sheets-00627.iam.gserviceaccount.com`. Key-nya ada di `D:/jundi-project/fluent-ts-sheets-sa.json`, di luar repo.
- API key yang dibatasi ke Sheets API.
- Spreadsheet "fluent-ts test" di Drive pengguna. Service account bisa mengedit, dan siapa pun yang punya link bisa membaca.
- Variabel di `.env.test.local`: `FLUENT_TEST_SHEETS_CREDENTIALS`, `FLUENT_TEST_SHEETS_API_KEY`, `FLUENT_TEST_SHEETS_SPREADSHEET_ID`.
- Service account **tidak bisa membuat spreadsheet sendiri** (403), karena tidak punya kuota Drive. Spreadsheet uji harus dibuat di Drive pengguna lalu di-share.
