# Rencana: perilaku Eloquent (Laravel) di fluent-ts

- Dibuat: 2026-12-20
- Status: Fase 0 sampai 3 selesai (2026-12-20); fase 4 berikutnya

Target: pemakai Eloquent bisa menulis kode fluent-ts dengan nama method, argumen, dan hasil yang sama. Patokannya dokumentasi Laravel (Query Builder, Eloquent, Relationships, Collections, Mutators & Casting, Serialization, Migrations, Seeding/Factories).

"100% sama" tidak mungkin di beberapa titik karena JavaScript tidak punya `__get`/`__call` yang sinkron dan bertipe. Titik itu ditandai **⚠ beda dari PHP**, beserta padanan yang diusulkan. Titik yang butuh keputusan pengguna ditandai **❓ keputusan**; masing-masing jadi file di `decisions/` sebelum dikerjakan.

Setiap fase selesai dengan: tes `bun test` di SQLite, MariaDB, PostgreSQL (dan MySQL kalau sudah ada host), `tsc` bersih, entri jurnal, dan rilis minor.

## Fase 0: Ubah fondasi kode yang ada

Selesai 2026-12-20, lihat [0006](decisions/0006-fondasi-fase-0.md), [0007](decisions/0007-default-ikuti-laravel.md), [0008](decisions/0008-atribut-model-lewat-proxy.md). Keputusan ❓ di fase ini: atribut lewat Proxy (a), dan semua default mengikuti Laravel (termasuk snake_case).

- [x] **Pisah dua builder seperti Laravel.** `Query\Builder` (tingkat tabel, mengembalikan baris polos, dipakai `DB.table('users')`) dan `Eloquent\Builder` (membungkus `Query\Builder`, mengembalikan model, menangani scope, eager loading). `Builder` sekarang jadi yang kedua.
- [x] **Compiler per dialect (`Grammar`).** Pindahkan pembuatan SQL dari `Builder.toSQL()` ke class `Grammar` per dialect (`SQLiteGrammar`, `MariaDbGrammar`, `PostgresGrammar`; MySQL memakai `MariaDbGrammar` + pengecualian `Feature`, lihat [0002](decisions/0002-dialect-yang-didukung.md)).
- [x] **Perluas `Connection`:** `select`, `insert` (mengembalikan id/baris), `update`/`delete` (jumlah baris), `statement`, `transaction(fn)`, `beginTransaction`/`commit`/`rollBack`, `listen` (log query). Ini mengubah interface: catat di keputusan, minor selama `0.x`.
- [x] **`DB` facade dan beberapa koneksi:** `DB.connection('pgsql')`, konfigurasi bernama, `Model.connection = 'pgsql'` sebagai nama, `DB.table()`, `DB.raw()`, `DB.transaction()`, `DB.listen()`.
- [x] **Penyimpanan atribut model.** Sekarang baris disalin dengan `Object.assign`. Eloquent butuh `attributes`, `original`, dan `changes` terpisah untuk dirty tracking, cast, dan accessor. **❓ keputusan:** cara `user.name` tetap bisa dipakai:
  - (a) `Proxy` per instance yang membaca/menulis ke `attributes` (paling mirip Eloquent, sedikit lebih lambat),
  - (b) getter/setter di prototype dibuat dari daftar kolom (butuh kolom dideklarasikan saat runtime, bukan cuma `declare`),
  - rekomendasi: (a).
- [x] **Konvensi nama ❓ keputusan:** kolom di TS tetap snake_case seperti Laravel (`user.created_at`), atau camelCase dengan konversi otomatis? Rekomendasi: snake_case, karena itu perilaku Eloquent.

## Fase 1: Query Builder lengkap

- [x] Select: `select`, `addSelect`, `distinct`, `selectRaw`.
- [x] Where: `where` (termasuk array dan closure bersarang), `orWhere`, `whereNot`, `whereIn`/`whereNotIn`, `whereNull`/`whereNotNull`, `whereBetween`/`whereNotBetween`, `whereColumn`, `whereExists`, `whereDate`/`whereMonth`/`whereDay`/`whereYear`/`whereTime`, `whereLike`, `whereAny`/`whereAll`/`whereNone`, `whereJsonContains`/`whereJsonLength`, `whereFullText`, `whereRaw`/`orWhereRaw`.
- [x] Join: `join`, `leftJoin`, `rightJoin`, `crossJoin`, join dengan closure, `joinSub`, `joinLateral`.
- [x] `groupBy`, `having`, `havingRaw`, `havingBetween`.
- [x] `orderBy`, `orderByDesc`, `latest`, `oldest`, `inRandomOrder`, `reorder`, `orderByRaw`.
- [x] `limit`/`take`, `offset`/`skip`, `forPage`.
- [x] `union`, `unionAll`, subquery di `select`/`from`/`where`.
- [x] Kondisional: `when`, `unless`, `tap`.
- [x] Pengambilan: `get`, `first`, `firstOrFail`, `sole`, `value`, `pluck`, `find`, `exists`, `doesntExist`.
- [x] Agregat: `count`, `max`, `min`, `avg`, `sum`.
- [x] Data besar: `chunk`, `chunkById`, `each`, `lazy`, `lazyById`, `cursor` (**⚠ beda dari PHP:** pakai `AsyncIterable` dan `for await`).
- [x] Tulis: `insert`, `insertGetId`, `insertOrIgnore`, `insertUsing`, `upsert`, `update`, `updateOrInsert`, `increment`/`decrement` (termasuk `incrementEach`), `delete`, `truncate`. `RETURNING` hanya di dialect yang `supports(..., 'returning')`.
- [x] Lock: `lockForUpdate`, `sharedLock`.
- [x] Debug: `toSql`, `toRawSql`, `dump`, `dd`.
- [x] Paginasi: `paginate`, `simplePaginate`, `cursorPaginate`, dengan bentuk JSON yang sama dengan Laravel (`current_page`, `data`, `per_page`, `total`, `links`, ...).

Selesai 2026-12-20, lihat [0009](decisions/0009-query-builder-fase-1.md). `cursor()` masih memuat semua baris (belum ada streaming di `Bun.sql`).

## Fase 2: Model inti

- [x] Konvensi: `table` (default nama class jamak snake_case, sama seperti `make:model`), `primaryKey`, `keyType`, `incrementing`, `connection`, `perPage`.
- [x] Ambil: `Model.all`, `find`, `findOrFail`, `findMany`, `findOr`, `first`, `firstWhere`, `firstOr`, `firstOrFail`. Error `ModelNotFoundException` dengan nama model dan id.
- [x] Simpan: `new User()` + `save()`, `Model.create`, `update`, `fill`, `forceFill`, `push`, `firstOrCreate`, `firstOrNew`, `updateOrCreate`, `saveQuietly`.
- [x] Mass assignment: `fillable`, `guarded`, `MassAssignmentException`, `unguard`.
- [x] Hapus: `delete`, `Model.destroy`, `forceDelete`.
- [x] Timestamps: `created_at`/`updated_at`, `timestamps = false`, `CREATED_AT`/`UPDATED_AT`, `dateFormat`, `touch`, `withoutTimestamps`.
- [x] Status: `exists`, `wasRecentlyCreated`, `isDirty`, `isClean`, `wasChanged`, `getOriginal`, `getChanges`, `getDirty`.
- [x] Builder model meneruskan semua method `Query\Builder` (`User.where(...).orderBy(...).paginate()`), dan statis `Model.orderBy(...)` dst.
- [x] Lainnya: `refresh`, `fresh`, `replicate`, `is`/`isNot`, `getKey`, `getTable`, `newQuery`.
- [x] Strict mode: `Model.shouldBeStrict()`, `preventLazyLoading`, `preventSilentlyDiscardingAttributes`, `preventAccessingMissingAttributes`.

Selesai 2026-12-20, lihat [0010](decisions/0010-model-inti-fase-2.md). Builder model adalah turunan `Query\Builder`; event, relasi, soft delete, dan cast yang disebut di method fase ini (`saveQuietly`, `push`, `forceDelete`, `getRawOriginal`) baru setara versi biasa sampai fasenya selesai.

## Fase 3: Atribut, cast, serialisasi

- [x] `casts`: `int`, `float`, `decimal:<n>`, `bool`, `string`, `array`/`json`/`object`, `collection`, `date`/`datetime`/`immutable_datetime` (dengan format), `timestamp`, `encrypted`, enum, dan class cast buatan sendiri (`CastsAttributes`: `get`/`set`).
  - Keputusan library tanggal: **Temporal**, dengan `temporal-polyfill` sebagai cadangan ([0015](decisions/0015-tanggal-pakai-temporal.md)).
- [x] Accessor dan mutator (padanan `Attribute::make(get, set)`). **⚠ beda dari PHP:** method ditandai decorator `@attribute`, karena JS tidak bisa membaca return type.
- [x] Serialisasi: `toArray`, `toJSON` (dipanggil otomatis oleh `JSON.stringify`), `hidden`, `visible`, `appends`, `makeHidden`/`makeVisible`, `setHidden`, format tanggal di JSON.

Selesai 2026-12-20, lihat [0017](decisions/0017-cast-accessor-serialisasi-fase-3.md). Perilaku dicocokkan dengan Eloquent 12.77.0 ([0018](decisions/0018-uji-banding-laravel-asli.md)). Cast `hashed`, isi path JSON (`options->enabled`), dan zona waktu aplikasi (`APP_TIMEZONE`) menyusul di hari yang sama.

## Fase 4: Collection

- [ ] `Collection` dengan method Laravel yang umum: `map`, `filter`, `reject`, `pluck`, `keyBy`, `groupBy`, `sortBy`, `first`, `last`, `contains`, `sum`, `avg`, `each`, `chunk`, `unique`, `values`, `toArray`, `toJSON`, dan lainnya.
- [x] `Models` (padanan `EloquentCollection`, 2026-12-21, [0020](decisions/0020-models-collection.md)): `find`, `findOrFail`, `modelKeys`, `fresh`, `toQuery`, `getDictionary`, `makeVisible`/`makeHidden`/`mergeVisible`/`mergeHidden`/`setVisible`/`setHidden`, `append`/`setAppends`/`withoutAppends`, `toArray`/`toJSON`, `contains`, `doesntContain`, `diff`, `intersect`, `only`, `merge`.
- [ ] `Models`: `load`, `loadMissing`, `loadCount`, dan kawan-kawan menunggu relasi (fase 5). `unique` dan `except` per primary key **tidak dibuat** karena bentrok dengan `KArray` (menunggu keputusan pengguna, lihat 0020).
- [x] `get()` mengembalikan koleksi: **diputuskan `KArray` dari j-kompact**, hasil berkunci `KObject`, opsi `returnPlainObject` ([0011](decisions/0011-collection-karray.md)). Method `Collection` Laravel di atas tidak dibuat ulang; method khusus koleksi model masih perlu diputuskan tempatnya.

## Fase 4b: Driver Google Sheets

Disisipkan sebelum fase 5 karena driver MariaDB dan PostgreSQL sudah siap (keputusan pengguna 2026-12-23). Olah data dan CRUD lewat driver di fluent-ts; urusan tampilan (format, merge, warna) jadi library terpisah nanti. REST API lewat `fetch`, login service account (default), OAuth (access/refresh token), dan API key (hanya baca). Rincian desain menunggu decision baru (transaksi di level aplikasi, cara hapus baris yang punya formula).

## Fase 5: Relasi

- [ ] `hasOne`, `hasMany`, `belongsTo`, `belongsToMany` (pivot, `withPivot`, `withTimestamps`, `as`, `using` pivot model, `wherePivot`).
- [ ] `hasOneThrough`, `hasManyThrough`, `latestOfMany`/`oldestOfMany`/`ofMany`.
- [ ] Polimorfik: `morphOne`, `morphMany`, `morphTo`, `morphToMany`, `morphedByMany`, `Relation.enforceMorphMap`.
- [ ] Eager loading: `with` (bersarang `posts.comments`, dengan constraint, kolom tertentu), `without`, `withOnly`, `load`, `loadMissing`, `loadMorph`, properti `with` di model.
- [ ] Query relasi: `has`, `orHas`, `whereHas`, `orWhereHas`, `doesntHave`, `whereDoesntHave`, `whereRelation`, `whereBelongsTo`, `whereMorphRelation`.
- [ ] Agregat relasi: `withCount`, `withSum`, `withAvg`, `withMin`, `withMax`, `withExists`, `loadCount`.
- [ ] Menyimpan lewat relasi: `save`, `saveMany`, `create`, `createMany`, `associate`, `dissociate`, `attach`, `detach`, `sync`, `syncWithoutDetaching`, `toggle`, `updateExistingPivot`.
- [ ] `withDefault`, `touches`, `chaperone`.
- **⚠ beda dari PHP:** lazy loading `$user->posts` sinkron di PHP. Di JS akses database selalu async. Usulan: `user.posts` berisi data yang sudah dimuat (`with`/`load`), `await user.posts()` mengembalikan query relasi, dan akses ke relasi yang belum dimuat melempar error yang jelas (sama seperti `preventLazyLoading`). **❓ keputusan** sebelum fase ini.

## Fase 6: Scope dan trait

- [ ] Local scope: padanan `scopeActive` → `User.active()` dan `User.query().active()`, dengan type.
- [ ] Global scope: `addGlobalScope`, class `Scope`, `withoutGlobalScope(s)`, atribut `ScopedBy`.
- [ ] Soft delete: `SoftDeletes` (`deleted_at`, `withTrashed`, `onlyTrashed`, `restore`, `forceDelete`, `trashed`).
- [ ] Prunable dan MassPrunable.
- **⚠ beda dari PHP:** trait PHP diganti mixin TypeScript (fungsi yang menerima class dan mengembalikan class turunan).

## Fase 7: Event dan observer

- [ ] Event: `retrieved`, `creating`, `created`, `updating`, `updated`, `saving`, `saved`, `deleting`, `deleted`, `trashed`, `forceDeleting`, `forceDeleted`, `restoring`, `restored`, `replicating`. Event `-ing` bisa membatalkan dengan `return false`.
- [ ] `booted()`/`boot()` statis, `Model.creating(fn)` dan sejenisnya, observer class (`Model.observe`), `withoutEvents`, `saveQuietly`/`deleteQuietly`.

## Fase 8: Schema, migrasi, seeder, factory

- [ ] Schema builder: `Schema.create`, `Schema.table`, `Schema.drop`/`dropIfExists`, `hasTable`/`hasColumn`, `Blueprint` (`id`, `foreignId`, `string`, `text`, `integer`, `boolean`, `json`, `timestamps`, `softDeletes`, `morphs`, ...), modifier (`nullable`, `default`, `unique`, `index`, `after`, `change`), index, foreign key (`constrained`, `cascadeOnDelete`). Per dialect, MySQL lewat pengecualian `Feature`.
- [ ] Migrasi: tabel `migrations` dengan `batch`, perintah `migrate`, `migrate:rollback`, `migrate:reset`, `migrate:refresh`, `migrate:fresh`, `migrate:status`, `--step`, `--pretend`.
- [ ] Seeder dan factory: `Model.factory()`, `count`, `state`, `sequence`, `for`, `has`, `make`/`create`, `db:seed`. **❓ keputusan:** library data palsu (padanan Faker), misalnya `@faker-js/faker`.
- [ ] CLI: `make:migration`, `make:seeder`, `make:factory`, `make:observer`, `make:cast`, `make:scope`, flag `make:model -m -f -s -c --all`, `db:wipe`, `model:show`.

## Fase 9: Pelengkap

- [ ] Read/write connection terpisah, `sticky`.
- [ ] Transaksi bertingkat (savepoint), `transaction(fn, attempts)` untuk deadlock.
- [ ] `DB.listen`, log query, `whenQueryingForLongerThan`.
- [ ] API Resource (`JsonResource`, `ResourceCollection`). Ini fitur Laravel di luar Eloquent; **❓ keputusan** apakah masuk lingkup.
- [ ] Dokumentasi: tabel padanan "Eloquent → fluent-ts", termasuk semua titik ⚠.

## Setelah semua fase: website dokumentasi

Permintaan pengguna 2026-12-23: website dokumentasi seperti laravel.com/docs, dikerjakan bertahap per fase (bukan setelah semua fase). Rinciannya di [rencana-website-dokumentasi.md](rencana-website-dokumentasi.md).

## Yang sengaja tidak disamakan

- **Dynamic where** (`User::whereEmail('x')`): bisa dibuat dengan `Proxy` dan template literal type, tapi berisiko bentrok nama dan memperlambat. Diusulkan tidak dibuat; pakai `where('email', 'x')`. **❓ keputusan**.
- **Facade dan container Laravel** di luar `DB`: bukan bagian Eloquent.
- **Sinkron:** semua yang menyentuh database mengembalikan `Promise`.

## Urutan dan ukuran

Fase 0 wajib pertama. Fase 1 dan 2 bisa paralel setelah fase 0. Fase 3 dan 4 dibutuhkan fase 5. Fase 8 bisa dikerjakan kapan saja setelah fase 0, dan membantu tes fase lain (tabel tes dibuat lewat Schema, bukan SQL mentah per dialect).

Perkiraan kasar: fase 0 sampai 2 adalah inti yang membuat library bisa dipakai; fase 5 (relasi) paling besar dan paling sulit.
