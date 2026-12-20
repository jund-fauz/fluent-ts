# 0010. Model inti dan builder model (fase 2)

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Fase 2 [rencana Eloquent](../rencana-eloquent.md): model harus bisa dibuat, disimpan, dicari, dan dihapus dengan method dan perilaku Laravel 12, dan semua method query harus bisa dipanggil dari model (`User.where(...).orderBy(...).paginate()`). Laravel memakai `__call`/`__callStatic` untuk meneruskan method; JS tidak punya padanan yang bertipe. Default mengikuti Laravel ([0007](0007-default-ikuti-laravel.md)).

## Keputusan

1. **`Eloquent\Builder` adalah turunan `Query\Builder`**, bukan pembungkusnya. `Query\Builder<TRow, TWhere>` punya dua type parameter: tipe baris yang dikembalikan `get()`/`first()`/paginator/`chunk`/`lazy`, dan argumen `where`/`orWhere`. `Eloquent\Builder<T>` memakai `QueryBuilder<T, ModelWhereArgs<T>>`. Dengan begitu semua method query ada di builder model dengan type yang benar tanpa daftar penerusan, dan rantai method tetap mengembalikan builder model.
2. **`where` di builder model mengecek kolom terhadap model** (`ModelWhereArgs`): nama kolom dan tipe nilainya. Kolom berkualifikasi (`users.id`) dan path JSON (`meta->lang`) tidak dicek. Closure where bersarang menerima builder model, seperti Laravel.
3. **Method statis di `Model` ditulis satu per satu** (`User.orderBy`, `User.find`, `User.paginate`, ...), sekitar 80 method yang umum dipakai dari model. Method lain lewat `User.query()`.
4. **Pengaturan model statis**: `table`, `connection`, `primaryKey`, `keyType`, `incrementing`, `perPage`, `timestamps`, `CREATED_AT`/`UPDATED_AT`, `dateFormat`, `fillable`, `guarded`. Di Laravel ini properti instance (kecuali konstanta timestamp). Instance hanya menyimpan data baris, jadi nama pengaturan tidak pernah bentrok dengan kolom. `setTable`/`setConnection` per instance disimpan di field bersimbol.
5. **`unguarded(fn)` dan `withoutTimestamps(fn)` dibatasi ke panggilan itu lewat `AsyncLocalStorage`**, termasuk callback async. Di PHP keduanya mengubah variabel statis global; di server JS satu proses melayani banyak request sekaligus, jadi variabel global akan bocor ke request lain. `unguard()`/`reguard()` dan flag strict (`shouldBeStrict`, dst.) tetap global seperti Laravel, karena dipakai saat boot.
6. **Timestamp ditulis sebagai string `dateFormat` dalam UTC** (default `Y-m-d H:i:s` dari grammar), sama dengan `app.timezone` default Laravel. Formatter token PHP ada di `src/Support/Date.ts`.
7. **`UniqueConstraintViolationException`** (turunan `QueryException`) dilempar `Connection` saat insert/update menabrak index unik (SQLite, MariaDB 1062, PostgreSQL 23505). `createOrFirst` dan `firstOrCreate` (seperti Laravel 11) memakainya; di dalam transaksi insert-nya dibungkus savepoint.
8. **Exception Laravel**: `ModelNotFoundException` (turunan `RecordsNotFoundException`, pesan `No query results for model [User] 1, 2`), `MassAssignmentException`, `MissingAttributeException`.

### ⚠ Beda dari PHP

- **`getQuery()` mengembalikan builder itu sendiri**, bukan `Query\Builder` terpisah. Untuk builder polos yang mengembalikan baris, pakai `toBase()`.
- **`builder.update()` menulis `updated_at` tanpa nama tabel.** Laravel menulis `users.updated_at`; kolomnya bisa ambigu kalau update memakai join.
- **`upsert` dengan objek nilai update** (bukan daftar kolom) tidak ditambah `updated_at`.
- **`isGuarded` tidak mengecek kolom ke schema database** (Laravel menolak kolom yang tidak ada di tabel saat `guarded` dipakai), karena cek itu butuh query async di dalam `fill` yang sinkron.
- **Kolom yang namanya sama dengan method model** (`save`, `delete`, `update`, `fill`, `is`, `push`, `touch`, ...) tidak bisa dibaca lewat `user.save`; pakai `getAttribute('save')`. Di PHP properti dan method beda namespace.
- **Belum ada (fase berikutnya)**: event (`saveQuietly`, `deleteQuietly` sama dengan versi biasa), relasi (`push` sama dengan `save`), soft delete (`forceDelete` sama dengan `delete`), cast (`getRawOriginal` sama dengan `getOriginal`), `hidden`/`appends` (`toJSON` mengembalikan semua atribut).

## Alternatif yang ditolak

- **Builder model membungkus `Query\Builder` (seperti Laravel) + `Proxy` untuk meneruskan method**: type method yang diteruskan harus ditulis ulang satu per satu (sekitar 150 method, banyak overload), karena mapped type TypeScript menghilangkan overload dan `this` polimorfik.
- **Override `where` dengan argumen lebih sempit tanpa type parameter**: TypeScript menolak override yang mempersempit parameter rest.
- **Variabel global untuk `unguarded`/`withoutTimestamps`** (persis PHP): bocor antar request async.

## Konsekuensi

- `Query\Builder` sekarang generic. Kode yang menyebut `Builder` tanpa argumen tetap jalan (default `Row` dan argumen `where` biasa); subquery menerima builder apa pun (`AnyBuilder`).
- Method internal `Query\Builder` memanggil `addWhere`/`addOrWhere`, bukan `where`, supaya tidak terikat type argumen subclass.
- `aggregate`, `value`, `soleValue`, `rawValue` membaca baris mentah (`getRows`), jadi tetap benar di builder model yang `get()`-nya mengembalikan model.

## Dampak ke API publik / SemVer

Minor (`0.x`): fitur baru (method model, exception baru), dan perubahan type yang terlihat (`Query\Builder` generic, `Eloquent\Builder` turunan `Query\Builder`, `getModel()` mengembalikan instance seperti Laravel, `new User({...})` sekarang mengisi atribut lewat mass assignment dan melempar `MassAssignmentException` kalau model tidak punya `fillable`).
