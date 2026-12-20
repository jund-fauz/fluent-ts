# 0006. Fondasi fase 0: dua builder, grammar per dialect, Driver dan Connection, `DB`

- Tanggal: 2026-12-20
- Status: Diterima
- Menggantikan sebagian: [0003](0003-bun-dulu-lewat-connection.md) (interface `Connection` dan `BunConnection`)

## Konteks

Fase 0 [rencana Eloquent](../rencana-eloquent.md). Kode awal menggabungkan pembuatan SQL, eksekusi, dan model di satu `Builder`, dan `Connection` hanya punya `select`.

## Keputusan

1. **Dua builder seperti Laravel.** `Query\Builder` (`src/Query/Builder.ts`, diekspor sebagai `QueryBuilder`) bekerja di tabel dan mengembalikan baris; `Eloquent\Builder` (`src/Eloquent/Builder.ts`) membungkusnya dan mengembalikan model. `DB.table('users')` memakai yang pertama, `User.where()` yang kedua.
2. **Grammar per dialect** (`src/Query/Grammars/`): `SQLiteGrammar`, `MariaDbGrammar`, `MySqlGrammar extends MariaDbGrammar` (sesuai [0002](0002-dialect-yang-didukung.md)), `PostgresGrammar`. Builder menyimpan state terstruktur (`wheres`, `bindings` per jenis seperti Laravel); grammar yang mengubahnya jadi SQL.
3. **Placeholder selalu `?`**, termasuk di SQL mentah (`DB.select('... where id = ?', [1])`). Untuk PostgreSQL, `Connection` mengubahnya jadi `$1, $2, ...` sebelum dikirim ke driver, melewati string, identifier, dan komentar; `??` jadi `?` literal (escape Laravel untuk operator JSON).
4. **Driver dan Connection dipisah.** `Driver` (`src/Database/Driver.ts`) adalah satu-satunya yang ditulis per runtime: `run`, `unprepared`, `reserve`, `close`. `Connection` (`src/Database/Connection.ts`) milik library: grammar, `select`/`selectOne`/`insert`/`update`/`delete`/`statement`/`affectingStatement`/`unprepared`, transaksi, `listen`, query log, `QueryException`. `BunConnection` diganti `BunDriver` (`fluent-ts/bun`).
5. **`DB` (DatabaseManager)** dengan koneksi bernama: `DB.addConnection(driver, name)`, `DB.connection(name)`, `setDefaultConnection`, `purge`, dan jalan pintas ke koneksi default (`DB.table`, `DB.raw`, `DB.select`, `DB.transaction`, ...). Model memilih koneksi lewat nama (`static connection = 'pgsql'`).
6. **Transaksi** memakai `BEGIN`/`COMMIT`/`ROLLBACK` di koneksi yang di-reserve, dan savepoint `trans2`, `trans3`, ... untuk transaksi bertingkat, seperti Laravel. Commit di tingkat dalam hanya menurunkan level. `transaction(fn, attempts)` mengulang hanya untuk error konkurensi (daftar pesan `DetectsConcurrencyErrors` Laravel).
7. **⚠ beda dari PHP: cakupan transaksi.** PHP menjalankan satu request per proses, sedangkan di JS banyak request berbagi satu `Connection`. `transaction(fn)` memakai `AsyncLocalStorage`, jadi hanya query di dalam `fn` yang masuk transaksi; request lain yang berjalan bersamaan tidak ikut. `beginTransaction()` tidak punya callback, jadi mencakup **semua** query di koneksi itu sampai `commit()`/`rollBack()` (sama seperti Laravel, tapi tidak aman untuk request bersamaan). Rekomendasi ke pemakai: pakai `transaction(fn)`.
8. `prepareBindings` seperti Laravel: `Date` jadi `Y-m-d H:i:s` (UTC), boolean jadi 1/0 kecuali di PostgreSQL.

## Alternatif yang ditolak

- **Placeholder per dialect di builder** (`$1` langsung dari grammar). SQL mentah pemakai harus ditulis beda per database, tidak seperti Laravel.
- **Transaksi dengan state per koneksi saja** (seperti PHP). Request yang berjalan bersamaan akan masuk ke transaksi orang lain.
- **`Bun.sql` `begin()`.** Tidak ada padanan untuk `beginTransaction()` manual dan savepoint ala Laravel.

## Konsekuensi

- SQLite di `Bun.sql` hanya satu koneksi dan tidak bisa reserve: transaksi memakai koneksi itu, jadi dua transaksi bersamaan di SQLite tidak terisolasi.
- PostgreSQL tidak mengembalikan id insert lewat driver; `insertGetId` (fase 1) harus memakai `RETURNING`.
- Driver baru (runtime lain) cukup mengimplementasikan empat method `Driver`.

## Dampak ke API publik

Merusak kompatibilitas dengan kode sebelumnya (belum pernah dirilis): `BunConnection` jadi `BunDriver`, `Model.connection` jadi nama string, `toSQL(dialect)` jadi `toSql()` + `getBindings()`. Rilis pertama nanti dihitung dari bentuk ini.
