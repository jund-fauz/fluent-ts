# 0009. Query Builder lengkap (fase 1)

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Fase 1 [rencana Eloquent](../rencana-eloquent.md): `Query\Builder` dan grammar harus punya method dan SQL yang sama dengan Laravel 12 untuk SQLite, MariaDB (dan MySQL lewat grammar MariaDB) dan PostgreSQL. Default mengikuti Laravel ([0007](0007-default-ikuti-laravel.md)); bagian ini mencatat yang beda karena JS.

## Keputusan

1. **SQL disalin dari grammar Laravel** per dialect: `like` + `glob` di SQLite, `like binary` di MariaDB, `::text like`/`ilike` di PostgreSQL; `strftime`/`date()`/`::date` untuk where tanggal; path JSON `->`; `insert or ignore`/`insert ignore`/`on conflict do nothing`; upsert `on conflict ... excluded` / `on duplicate key update ... values()`; `limit -1` dan `limit 18446744073709551615` untuk offset tanpa limit; truncate per dialect.
2. **Update/delete dengan join atau limit** memakai subquery `rowid` (SQLite) dan `ctid` (PostgreSQL), seperti Laravel. MariaDB menulis join langsung.
3. **Grammar mengembalikan `CompiledStatement { sql, bindings, optional? }`** untuk perintah yang terdiri dari beberapa statement (truncate). `optional` dipakai untuk `delete from sqlite_sequence`, yang gagal kalau tabel belum pernah punya `AUTOINCREMENT`; Laravel mengecek dulu lewat `select`, di sini error-nya diabaikan.
4. **Fitur per dialect** di `src/Query/Dialect.ts`: `lateral` (MySQL dan PostgreSQL; MariaDB tidak punya `LATERAL`). JSON contains dan fulltext melempar error di SQLite, sama seperti Laravel.
5. **Exception** seperti Laravel: `RecordNotFoundException` (`firstOrFail`), `RecordsNotFoundException` dan `MultipleRecordsFoundException` (`sole`).
6. **Paginator** (`src/Pagination/`): `LengthAwarePaginator`, `Paginator`, `CursorPaginator` dan `Cursor` dengan `toArray()`/`toJSON()` berkunci sama dengan Laravel (`current_page`, `data`, `links` dengan `&laquo; Previous`, ...). Halaman dan path dibaca lewat resolver statis (`currentPageResolver`, `currentPathResolver`, `currentCursorResolver`), karena tidak ada objek request global di JS.
7. **`BunDriver` mematikan prepared statement bernama untuk PostgreSQL** (`prepare: false`) kecuali pemakai mengisinya sendiri. Dengan cache prepared statement, `Bun.sql` tahu tipe parameter `jsonb` dari server lalu menyimpan string JSON sebagai *string* JSON (`'"{...}"'`), bukan objek. Lihat [gotchas](../gotchas.md).

### ⚠ Beda dari PHP

- **`lazy`, `lazyById`, `lazyByIdDesc`, `cursor` adalah async generator** (`for await (const row of query.lazy())`), bukan `LazyCollection`.
- **`cursor()` memuat semua baris dulu.** Laravel memakai cursor PDO tanpa buffer; `Bun.sql` belum punya streaming. Untuk data besar pakai `lazy()` atau `chunkById()`.
- **`pluck()` mengembalikan array, atau objek kalau ada kolom kunci**, sampai Collection ada (fase 3). `get()` mengembalikan array baris.
- **`count`, `exists` mengubah hasil ke number/boolean**, karena PostgreSQL mengembalikan `count(*)` sebagai string. `min`/`max`/`sum`/`avg` dikembalikan apa adanya dari driver (bisa string di PostgreSQL/MariaDB untuk `decimal`), seperti PHP; `sum` tanpa baris jadi `0`.
- **`dd()` mengakhiri proses** (`process.exit(1)`), sama seperti Laravel; di server, pakai `dump()`.
- **`where(column, operator, closure)`** punya overload TypeScript sendiri supaya parameter closure tidak `any`.

## Alternatif yang ditolak

- **Streaming lewat `Bun.sql` cursor.** Belum ada API publiknya di bun 1.4.
- **Mengecek `sqlite_sequence` sebelum truncate** seperti Laravel. Butuh satu query lagi; mengabaikan error statement opsional hasilnya sama.
- **Membiarkan `prepare` default di PostgreSQL** dan menyuruh pemakai menulis `?::jsonb`. Tidak sama dengan Laravel, dan salahnya diam-diam (data tersimpan sebagai string).

## Konsekuensi

- `Eloquent\Builder` belum meneruskan method query (`User.where(...).orderBy(...)`): masuk fase 2.
- PostgreSQL tanpa cache prepared statement sedikit lebih lambat untuk query yang sama berulang; pemakai bisa mengisi `prepare: true` sendiri dan menanggung masalah `jsonb` di atas.

## Dampak ke API publik

Hanya menambah (belum pernah dirilis): method builder, `JoinClause`, exception, paginator, tipe `Column`/`Bool`/`Where`/`CompiledStatement`. `BunDriver` untuk PostgreSQL berubah perilaku (`prepare: false`).
