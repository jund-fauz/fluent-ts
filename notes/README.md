# Catatan fluent-ts

Semua keputusan, catatan kerja, dan temuan untuk library ini disimpan di folder ini. fluent-ts adalah library (query builder dan model ala Laravel untuk TypeScript), jadi yang paling penting dicatat adalah hal yang dilihat **pemakai library**: API publik, dialect database yang didukung, runtime yang didukung, dan perilaku yang bisa berubah antar versi.

## Struktur

| Folder | Isi | Nama file |
| --- | --- | --- |
| `decisions/` | Keputusan desain: konteks, keputusan, alternatif yang ditolak, konsekuensi, dan dampaknya ke API publik/SemVer. Isinya tidak diedit ulang. Kalau keputusan berubah, buat file baru yang menggantikan yang lama, lalu ubah status yang lama jadi "Digantikan oleh NNNN". | `NNNN-judul-singkat.md` |
| `journal/` | Catatan kerja per hari: apa yang dikerjakan, hasil tes, masalah yang ditemui, dan langkah berikutnya. | `YYYY-MM-DD.md` |

Jebakan yang sudah pernah ditemui (bun, Windows, shell, driver database) dicatat di [`gotchas.md`](gotchas.md). Baca file itu sebelum mulai kerja, dan tambahkan jebakan baru di sana.

### Aturan khusus library

- Setiap keputusan wajib punya bagian **Dampak ke API publik**: apa yang berubah untuk pemakai, dan bump SemVer yang dibutuhkan (major/minor/patch, selama `0.x` perubahan yang merusak naik minor).
- Batas dukungan (dialect, runtime, versi server) ditulis eksplisit di keputusan, termasuk yang **belum** didukung, supaya tidak dianggap janji.
- Perilaku yang berbeda antar dialect dicatat di keputusan yang relevan dan di daftar fitur `src/Query/Dialect.ts`, tidak hanya di salah satunya.

## Daftar keputusan

| No | Judul | Status |
| --- | --- | --- |
| [0001](decisions/0001-api-statis-tanpa-proxy.md) | `User.where()` dan `User.query()` lewat method static, tanpa Proxy | Diterima, sebagian digantikan 0007 |
| [0002](decisions/0002-dialect-yang-didukung.md) | Dialect: SQLite, MariaDB, PostgreSQL; MySQL lewat driver MariaDB | Diterima, sebagian digantikan 0007 |
| [0003](decisions/0003-bun-dulu-lewat-connection.md) | Bun dulu (`Bun.sql`), runtime lain lewat interface `Connection` | Diterima, sebagian digantikan 0006 |
| [0004](decisions/0004-nama-tabel-pluralize.md) | Nama tabel otomatis lewat `@boringnode/pluralize` 0.1.* | Diterima, sebagian digantikan 0007 |
| [0005](decisions/0005-tes-ke-database-asli.md) | Tes wajib ke server MariaDB dan PostgreSQL asli | Diterima |
| [0006](decisions/0006-fondasi-fase-0.md) | Fondasi fase 0: dua builder, grammar per dialect, Driver dan Connection, `DB` | Diterima |
| [0007](decisions/0007-default-ikuti-laravel.md) | Perilaku default mengikuti Laravel | Diterima |
| [0008](decisions/0008-atribut-model-lewat-proxy.md) | Atribut model lewat Proxy per instance | Diterima |
| [0009](decisions/0009-query-builder-fase-1.md) | Query Builder lengkap (fase 1) | Diterima |
| [0010](decisions/0010-model-inti-fase-2.md) | Model inti dan builder model (fase 2) | Diterima |
| [0011](decisions/0011-collection-karray.md) | Collection adalah `KArray`, hasil berkunci `KObject` | Digantikan oleh 0021 |
| [0012](decisions/0012-static-model-diteruskan-otomatis.md) | Method statis model diteruskan otomatis | Diterima |
| [0013](decisions/0013-type-hasil-union-plain.md) | Type hasil list/berkunci memasukkan versi plain | Digantikan 0014 |
| [0014](decisions/0014-fluentconfig-module-augmentation.md) | Type hasil mengikuti `FluentConfig` (module augmentation) | Diterima |
| [0015](decisions/0015-tanggal-pakai-temporal.md) | Tanggal memakai Temporal, polyfill sebagai cadangan | Diterima |
| [0016](decisions/0016-bun-first-class.md) | Bun adalah runtime first-class | Diterima |
| [0017](decisions/0017-cast-accessor-serialisasi-fase-3.md) | Cast, accessor/mutator, dan serialisasi (fase 3) | Diterima |
| [0018](decisions/0018-uji-banding-laravel-asli.md) | Perilaku dibandingkan dengan Laravel asli (PHP lokal atau Codespace) | Diterima |
| [0019](decisions/0019-path-json-pakai-titik.md) | Path JSON memakai `.` (model dan query builder) | Diterima |
| [0020](decisions/0020-models-collection.md) | `Models`: koleksi model (padanan Eloquent Collection) turunan `KArray` | Diterima (nama dan `find` dari pengguna); `unique`/`except`/`map` diputuskan di 0021 |
| [0021](decisions/0021-collection-di-fluent-ts.md) | `Collection` milik fluent-ts di antara `KArray` dan `Models` (menggantikan 0011) | Diterima |

## Rencana

- [Perilaku Eloquent (Laravel)](rencana-eloquent.md): langkah migrasi kode supaya perilaku fluent-ts sama dengan Eloquent, per fase.
- [Rencana fase 4: Collection](rencana-fase-4-collection.md): method Collection Laravel di `KArray`/`KObject` dan class `Models`; menunggu keputusan nama yang bentrok.
- [Rencana pemisahan Collection](rencana-collection.md): `KArray` (j-kompact 0.14.0) → `Collection` → `Models`; tabel per method, masalah TypeScript (prototipe overload), dan pertanyaan untuk pengguna. Keputusan finalnya di [0021](decisions/0021-collection-di-fluent-ts.md).
- [Rencana fase 4b: driver Google Sheets](rencana-driver-sheets.md): rancangan driver, batasan Sheets API (payload 2 MB disarankan, 180 detik, kuota), dan lingkungan tes.
- [Rencana website dokumentasi](rencana-website-dokumentasi.md): stack, warna, tata letak per fase, domain, dan hal yang menunggu keputusan.

## Jurnal

- [2026-12-20](journal/2026-12-20.md): Builder, `make:model`, koneksi `Bun.sql`, tes ke Neon dan Layerbase, fase 0 rencana Eloquent.
- [2026-12-21](journal/2026-12-21.md): Fase 4, class `Models`.
- [2026-12-24](journal/2026-12-24.md): Mode gelap situs dokumentasi mengikuti sistem.
- [2026-12-25](journal/2026-12-25.md): Sampel Sheets kedua dan 13 file perwakilan dari salinan folder kerja: tab per hari, banyak tabel per tab, stempel waktu iteratif, file baca saja.
