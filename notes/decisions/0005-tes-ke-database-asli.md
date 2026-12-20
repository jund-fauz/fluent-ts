# 0005. Tes wajib ke server MariaDB dan PostgreSQL asli

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Pengguna mewajibkan MariaDB dan PostgreSQL diuji langsung ke database, bukan hanya membandingkan string SQL.

## Keputusan

1. `tests/database.test.ts` menjalankan tes yang sama di setiap dialect: SQLite in-memory selalu, server lain kalau URL-nya ada di env (`FLUENT_TEST_MARIADB_URL`, `FLUENT_TEST_POSTGRES_URL`, `FLUENT_TEST_MYSQL_URL`). Contoh di `.env.example`; nilai asli di `.env.test.local` (di-ignore git).
2. Host uji coba gratis: PostgreSQL di **Neon** (project `steep-queen-37420016`, branch `production`), MariaDB di **Layerbase**. Keduanya wajib TLS.
3. Setiap tes membuat tabel bernama acak `fluent_test_users_<acak>` dan menghapusnya setelah selesai, jadi aman di database bersama.

## Alternatif yang ditolak

- **Docker lokal.** Docker/Podman tidak terpasang di PC pengguna.
- **Aiven.** Paket MySQL gratisnya dimatikan 2026-12-21 dan tidak ada MariaDB.
- **MariaDB Cloud.** Kuota 10 MCU-jam per bulan; kalau habis, database mati sampai bulan depan, dan versi tidak bisa dipilih.

## Konsekuensi

- Tes yang di-skip karena URL kosong tidak boleh dilaporkan sebagai lolos.
- Neon tidur setelah 5 menit dan Layerbase setelah 30 menit; tes pertama bisa lambat beberapa detik. Database Layerbase yang tidak dipakai 14 hari diarsipkan (bisa dipulihkan).
- CI belum menjalankan tes database asli (secret belum diatur).

## Dampak ke API publik

Tidak ada.
