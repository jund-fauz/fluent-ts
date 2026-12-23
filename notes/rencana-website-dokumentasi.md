# Rencana: website dokumentasi dan landing page

- Dibuat: 2026-12-23
- Status: stack, warna, domain, dan hosting disetujui; alamat situs dan aturan kontribusi menunggu keputusan pengguna.

Permintaan pengguna 2026-12-23: tata letak dirancang dari fase 0 sampai selesai, lalu situsnya dikerjakan bertahap. Setiap fase yang selesai menambah section fiturnya. Tahap pertama: isi sampai fase 4.

## Disetujui pengguna

- **Stack:** Astro + React + TypeScript (usulan pengguna), Tailwind v4, Lucide, bun, Vitest, mengikuti `seamlink-landingpage`. Dokumentasi memakai **Starlight**, dengan warna dan font yang sama dengan landing (`@astrojs/starlight-tailwind`).
- **Lokasi:** folder `docs/` di repo fluent-ts, supaya dokumentasi berubah dalam PR yang sama dengan fiturnya.
- **Bahasa:** Inggris + Indonesia.
- **Halaman fase yang belum selesai:** tampil di menu dengan label "segera hadir".
- **Landing page:** referensinya landing Seamlink: pita warna rata selang-seling, tanpa gradasi, opacity, atau bayangan; React hanya di demo hero.
- **Warna (opsi A):** biru TypeScript `#3178C6` (utama), `#1E2A3A` (kedua), kuning JavaScript `#F7DF1E` (aksen, teksnya `#1E2A3A`), dan putih. Putih di `#3178C6` 4,5:1, `#1E2A3A` di kuning 10,7:1. Pratinjau opsi: https://claude.ai/artifact/52HUyjXp6yKvnX9G2PctWz
- **Repo fluent-ts public sejak 2026-12-23** (disetujui pengguna). Riwayat git sudah dicek: tidak ada rahasia dan tidak ada atribusi Claude di commit. README menyebut pengembangan dengan agen AI, seperti laravel/rust.
- **Domain: `jundfauz.dev`** (pilihan pengguna 2026-12-23), bukan subdomain unsolvd. Masih tersedia saat dicek lewat RDAP 2026-12-23. Pengguna mengklaim sendiri lewat Name.com di GitHub Student Developer Pack (gratis 1 tahun). Alamat situs fluent-ts di domain itu (subdomain atau path) belum ditentukan.
- **Hosting: GitHub Pages** (pilihan pengguna 2026-12-23), build dan deploy lewat GitHub Actions, domain custom dengan HTTPS dipaksa. Domain diverifikasi di akun GitHub supaya tidak bisa diambil repo lain.

## Menunggu keputusan

- Alamat situs: usulan `fluent-ts.jundfauz.dev` (subdomain, CNAME ke `jund-fauz.github.io`), belum dikonfirmasi.
- Apakah ikut aturan laravel/rust: PR dari luar tidak diterima, perubahan dibuat agen dari issue yang disetujui.

## Tata letak

Bentuk halaman dokumentasi seperti laravel.com/docs: sidebar kiri berkelompok, isi di tengah, daftar isi "Di halaman ini" di kanan, bar atas berisi pencarian (Pagefind), pilihan versi, dan pilihan bahasa. Setiap halaman fitur punya contoh kode, kotak "⚠ Beda dari Laravel" kalau ada, dan label "Sejak versi x.y".

| Grup | Halaman | Fase |
|---|---|---|
| Pengantar | Pengenalan, Instalasi, Status dan batas dukungan | 0 |
| | Beda dari Laravel (bertambah tiap fase) | 0 → 9 |
| Database | Koneksi dan `DB` | 0 |
| | Query Builder, Paginasi | 1 |
| | Transaksi (savepoint di fase 9) | 0 |
| | Driver Google Sheets | 4b |
| | Read/write connection | 9 |
| | Migrasi, Seeding | 8 |
| Eloquent | Memulai (model, simpan, hapus, timestamps, strict mode) | 2 |
| | Cast dan accessor, Serialisasi | 3 |
| | Collection (`KArray`/`KObject`), Koleksi `Models` | 4 |
| | Relasi | 5 |
| | Scope, Soft delete | 6 |
| | Event dan observer | 7 |
| | Factory | 8 |
| | API Resource (kalau masuk lingkup) | 9 |
| Lainnya | CLI (ditambah di fase 8) | 0 |
| | Tabel padanan Eloquent → fluent-ts | bertambah tiap fase |
| | Changelog | |

Landing page: header, hero (judul, `bun add`, demo React: contoh kode dengan tab SQLite/MariaDB/PostgreSQL yang menampilkan SQL-nya), kartu fitur per fase selesai, pita "Dari Laravel?" (Eloquent PHP vs fluent-ts), dukungan dialect dan runtime, FAQ, ajakan mulai, footer.

## Aturan kerja

- Build, cek, dan tes situs jalan di CI (atau `uli`/Codespace), tidak di laptop. Paket Astro dicek dengan foster sebelum `bun add`.
- Deploy hanya kalau pengguna minta.
