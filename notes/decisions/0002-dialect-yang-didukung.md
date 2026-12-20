# 0002. Dialect: SQLite, MariaDB, PostgreSQL; MySQL lewat driver MariaDB

- Tanggal: 2026-12-20
- Status: Diterima, sebagian digantikan oleh [0007](0007-default-ikuti-laravel.md)

## Konteks

Library perlu menghasilkan SQL untuk beberapa database. Pengguna menetapkan dukungan awal untuk SQLite, MariaDB, dan PostgreSQL. MySQL dan MariaDB sebagian besar sama (identifier pakai backtick, placeholder `?`), tapi ada fitur yang tidak saling didukung.

## Keputusan

1. **Didukung resmi:** `sqlite`, `mariadb`, `postgresql`. Ketiganya diuji ke server asli (lihat [0005](0005-tes-ke-database-asli.md)).
2. **Dukungan resmi untuk MySQL belum akan dibuat dalam waktu dekat.** Sementara itu, koneksi ke MySQL memakai driver dan grammar MariaDB: dialect `mysql` ada, tapi dikompilasi dengan grammar MariaDB (`grammarOf('mysql') === 'mariadb'`).
3. **Perbedaan MySQL dan MariaDB dicatat sebagai pengecualian**, satu per satu, di daftar `Feature` di `src/Query/Dialect.ts` (`supports(dialect, feature)`). Yang tidak tercatat dianggap sama dengan MariaDB. Pengecualian pertama: `returning` (`INSERT ... RETURNING`), ada di MariaDB 10.5+, tidak ada di MySQL.
4. Dialect dibaca dari skema URL di `BunConnection`: `mysql://` jadi `mysql`, `mariadb://` jadi `mariadb`. Jenis server tidak bisa ditebak dari URL, jadi bisa ditimpa dengan opsi `dialect`.

## Alternatif yang ditolak

- **Dialect MySQL terpisah dengan grammar sendiri.** Menggandakan kode untuk perbedaan yang kecil; ditunda sampai dukungan resmi.
- **`mysql://` otomatis dianggap MariaDB.** Fitur khusus MariaDB (mis. `RETURNING`) akan gagal di server MySQL asli.
- **Mendeteksi server dengan `SELECT VERSION()`.** Butuh koneksi sebelum SQL bisa dikompilasi; bisa ditambah nanti.

## Konsekuensi

- MySQL belum diuji ke server asli (`FLUENT_TEST_MYSQL_URL` boleh kosong, tesnya di-skip). Pemakaiannya tanpa jaminan.
- Setiap fitur baru yang menghasilkan SQL harus dicek: apakah MySQL dan MariaDB berbeda? Kalau ya, tambah `Feature`.
- Perbedaan perilaku yang tidak bisa diatasi builder: `LIKE` di PostgreSQL membedakan huruf besar/kecil, di SQLite dan MariaDB/MySQL umumnya tidak (tergantung collation).

## Dampak ke API publik

Tipe `Dialect` berisi `'sqlite' | 'mariadb' | 'mysql' | 'postgresql'`. Menambah dialect: minor. Membuat dukungan resmi MySQL dengan grammar sendiri tanpa mengubah SQL yang dihasilkan: minor; kalau SQL yang dihasilkan untuk `mysql` berubah, catat di catatan rilis.
