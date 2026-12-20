# 0003. Bun dulu (`Bun.sql`), runtime lain lewat interface `Connection`

- Tanggal: 2026-12-20
- Status: Diterima, sebagian digantikan oleh [0006](0006-fondasi-fase-0.md)

## Konteks

`Bun.sql` mendukung PostgreSQL, MySQL/MariaDB, dan SQLite tanpa dependency. Pengguna memprioritaskan bun, tapi ke depannya library akan mendukung runtime lain (belum dalam waktu dekat).

## Keputusan

1. Inti library tidak mengimpor driver. Driver memenuhi interface `Connection` (`dialect`, `select(sql, bindings)`, `close()`) di `src/Connection/Connection.ts`.
2. Adapter pertama `BunConnection` (`Bun.sql`) diekspor terpisah lewat `fluent-ts/bun`, supaya `fluent-ts` tetap bisa diimpor di runtime lain.
3. Koneksi dipasang di `Model.connection` (semua model) atau di satu model untuk menimpanya.

## Alternatif yang ditolak

- **Driver terpisah (`pg`, `mariadb`, `better-sqlite3`) sejak awal.** Tiga dependency untuk runtime yang belum dibutuhkan.
- **Memakai `Bun.sql` langsung di `Builder`.** Mengunci inti library ke bun.

## Konsekuensi

- Runtime baru cukup menambah satu adapter. Tes database harus bisa dijalankan per adapter.

## Dampak ke API publik

Menambah adapter: minor. Mengubah bentuk interface `Connection`: merusak adapter buatan pemakai, jadi major (minor selama `0.x`, tulis di catatan rilis).
