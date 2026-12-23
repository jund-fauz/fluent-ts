# fluent-ts

[English](README.md)

> [!WARNING]
> **Pre-release (alpha).** fluent-ts masih dalam pengembangan aktif dan belum dipublikasikan. API-nya
> bisa berubah di versi `0.x` mana pun tanpa pemberitahuan, dan sebagian fitur Eloquent belum ada (lihat
> [Status](#status)). Jangan dipakai di production dulu.

Query builder dan ORM untuk TypeScript yang bekerja seperti Eloquent di Laravel: nama method, argumen,
nilai default, dan hasilnya sama, dengan type untuk kolom model. Berjalan di [Bun](https://bun.com)
lebih dulu, dan mendukung SQLite, MariaDB, dan PostgreSQL.

```ts
import { DB, Model } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

DB.addConnection(new BunDriver("sqlite://app.db"))

class User extends Model {
    static override fillable = ["name", "email"]

    declare id: number
    declare name: string
    declare email: string
    declare votes: number
}

const user = await User.create({ name: "Jundi", email: "jundi@example.com" })
const top = await User.where("votes", ">", 10).orderByDesc("votes").limit(5).get()
const page = await User.where("name", "like", "J%").paginate(15)
```

## Isi

- [Status](#status)
- [Kebutuhan](#kebutuhan)
- [Koneksi](#koneksi)
- [Query builder](#query-builder)
- [Model](#model)
- [Cast, accessor, dan serialisasi](#cast-accessor-dan-serialisasi)
- [Koleksi](#koleksi)
- [Koleksi model: Models](#koleksi-model-models)
- [Transaksi](#transaksi)
- [CLI](#cli)
- [Beda dari Laravel](#beda-dari-laravel)
- [Pengembangan](#pengembangan)
- [Lisensi](#lisensi)

## Status

| Bagian | Keadaan |
|---|---|
| Query builder (select, where, join, union, agregat, chunk/lazy, insert, upsert, update, delete, lock, paginasi) | Selesai |
| Inti model (find, save, create, update, delete, mass assignment, timestamps, pelacakan perubahan) | Selesai |
| Cast, accessor dan mutator, serialisasi (`hidden`, `appends`) | Selesai |
| Relasi dan eager loading | Belum |
| Scope, soft delete, event dan observer | Belum |
| Schema builder, migrasi, seeder dan factory | Belum |

Rencana lengkapnya ada di [notes/rencana-eloquent.md](notes/rencana-eloquent.md), dan setiap keputusan
desain ada di [notes/decisions](notes/decisions).

## Kebutuhan

- **Runtime:** Bun 1.4 atau lebih baru, dengan dukungan first-class: semua fitur dibuat dan dites di Bun lebih dulu. Inti library berbicara dengan database lewat interface `Driver`,
  jadi runtime lain bisa ditambahkan nanti; saat ini baru ada `BunDriver` (di atas `Bun.sql`).
- **Database:** SQLite, MariaDB, dan PostgreSQL. MySQL tersambung lewat driver dan grammar MariaDB,
  dengan pengecualian di bagian yang berbeda, tapi **belum didukung resmi**: belum dites ke server asli.
- **TypeScript** 7 (peer dependency), untuk type `Temporal` dan decorator standar (`@attribute`).
- **Tanggal:** `Temporal` dari runtime (Bun, Node 26+); kalau tidak ada, `temporal-polyfill` yang ikut terpasang.
  Di Node, `@attribute` perlu dikompilasi dengan `tsc`: type stripping Node tidak menjalankan decorator.

## Koneksi

```ts
import { DB } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

// Koneksi pertama bernama "default".
DB.addConnection(new BunDriver("postgres://user:pass@host/db"))

// Koneksi lain, dengan nama dan opsi.
DB.addConnection(new BunDriver("mariadb://user:pass@host/db"), "mariadb", { returnPlainObject: true })

DB.connection("mariadb").table("users").get()
DB.setDefaultConnection("mariadb")
```

`BunDriver` menentukan dialect dari URL (`sqlite://`, `mariadb://`, `mysql://`, `postgres://`). Untuk
PostgreSQL, prepared statement yang di-cache dimatikan kecuali kamu mengisi `prepare` sendiri, karena
dengan cache itu `Bun.sql` menyimpan string ke kolom `json`/`jsonb` sebagai string JSON.

Opsi koneksi:

| Opsi | Default | Efek |
|---|---|---|
| `returnPlainObject` | `false` | `true` mengembalikan array dan objek biasa, bukan `Collection` dan `KObject` (lihat [Koleksi](#koleksi)). Bisa ditimpa per query dengan `options()` |

## Query builder

`DB.table()` mengembalikan baris sebagai objek biasa. Nama method dan perilakunya mengikuti query
builder Laravel.

```ts
const users = await DB.table("users")
    .select("id", "name")
    .where("votes", ">", 100)
    .orWhere(query => query.where("name", "Ana").whereNotNull("email"))
    .whereIn("team", ["red", "blue"])
    .orderBy("name")
    .get()

await DB.table("users").insert({ name: "Ana", email: "ana@example.com" })
await DB.table("users").where("id", 1).update({ votes: 1 })
await DB.table("users").where("votes", 0).delete()

const count = await DB.table("users").count()
const emails = await DB.table("users").pluck("email")
```

Yang sudah ada: `select`, `addSelect`, `selectRaw`, `distinct`; `where` dengan closure, array, dan
subquery, `whereNot`, `whereIn`, `whereNull`, `whereBetween`, `whereColumn`, `whereExists`, `whereDate`
dan where tanggal lainnya, `whereLike`, `whereAny`/`whereAll`/`whereNone`, `whereJsonContains`,
`whereJsonLength`, `whereFullText`, `whereRaw`; semua join termasuk `joinSub` dan `joinLateral`;
`groupBy`, `having`; `orderBy`, `latest`, `inRandomOrder`, `reorder`; `limit`, `offset`, `forPage`;
`union`; `when`, `unless`, `tap`; `get`, `first`, `firstOrFail`, `sole`, `value`, `pluck`, `find`,
`exists`; `count`, `min`, `max`, `sum`, `avg`; `chunk`, `chunkById`, `each`, `lazy`, `lazyById`,
`cursor`; `insert`, `insertGetId`, `insertOrIgnore`, `upsert`, `update`, `updateOrInsert`,
`increment`, `decrement`, `delete`, `truncate`; `lockForUpdate`, `sharedLock`; `toSql`, `toRawSql`,
`dump`, `dd`; `paginate`, `simplePaginate`, dan `cursorPaginate`, yang JSON-nya sama dengan Laravel.

`where(column, operatorOrValue, value)` bekerja seperti Laravel: dengan dua argumen, argumen kedua
adalah nilai; dengan tiga argumen, argumen kedua yang bukan operator dianggap nilai dan argumen ketiga
diabaikan.

## Model

```ts
import { Model } from "fluent-ts"

class Post extends Model {
    static override table = "blog_posts" // default: bentuk jamak snake_case dari nama class ("posts")
    static override fillable = ["title", "body"]

    declare id: number
    declare title: string
    declare body: string
    declare created_at: string
    declare updated_at: string
}
```

Deklarasikan kolom dengan `declare`, jangan sebagai class field (`title = ""`): field akan menutupi
nilai yang dibaca dari database.

**Pengaturan** bersifat statis: `table`, `connection`, `primaryKey` (`"id"`), `keyType` (`"int"` atau
`"string"`), `incrementing` (`true`), `perPage` (`15`), `timestamps` (`true`), `CREATED_AT` /
`UPDATED_AT`, `dateFormat`, `fillable`, `guarded` (`["*"]`).

**Query.** Semua method query builder bisa dipanggil dari class model dan mengembalikan model. `where`
di model mengecek nama kolom dan type nilainya:

```ts
const post = await Post.find(1)                    // Post | null
const posts = await Post.find([1, 2])              // Models<Post>
await Post.findOrFail(1)                           // melempar ModelNotFoundException
await Post.where("title", "like", "%bun%").latest().first()
await Post.firstWhere("title", "Hello")
await Post.where("users.id", 1)                    // kolom berkualifikasi dan path JSON tidak dicek
Post.where("nope", 1)                              // error type: kolom tidak dikenal
```

**Menyimpan dan menghapus.**

```ts
const post = new Post({ title: "Hello" })          // mass assignment, seperti Laravel
await post.save()                                  // insert, membaca id baru, mengisi timestamps

post.title = "Hello again"
post.isDirty("title")                              // true
await post.save()                                  // update kolom yang berubah saja
post.wasChanged("title")                           // true

await Post.create({ title: "New" })
await Post.firstOrCreate({ title: "Unique" }, { body: "..." })
await Post.updateOrCreate({ title: "Unique" }, { body: "changed" })
await post.update({ body: "..." })
await post.increment("views")
await post.delete()
await Post.destroy(1, 2, 3)
```

Ada juga: `firstOrNew`, `createOrFirst` (memakai savepoint di dalam transaksi), `forceFill`,
`forceCreate`, `refresh`, `fresh`, `replicate`, `is`/`isNot`, `touch`, `getOriginal`, `getChanges`,
`getPrevious`, `Model.on(connection)`, `Model.unguarded(fn)`, `Model.withoutTimestamps(fn)`, dan mode
ketat dengan `Model.shouldBeStrict()`.

**Mass assignment** mengikuti Laravel: tanpa `fillable`, semua atribut dijaga dan `fill`/`create`
melempar `MassAssignmentException`.

## Cast, accessor, dan serialisasi

```ts
import { Attribute, AsCollection, attribute, Model } from "fluent-ts"

enum Status { Draft = "draft", Live = "live" }

class Post extends Model {
    static override casts = {
        published_at: "datetime",       // Temporal ZonedDateTime
        price: "decimal:2",             // "19.50"
        is_featured: "bool",
        options: "array",
        tags: AsCollection,             // Collection, perubahan di tempat ikut tersimpan
        secret: "encrypted",            // payload Laravel, kunci dari APP_KEY
        status: Status,                 // enum TypeScript
    }
    static override hidden = ["secret"]
    static override appends = ["excerpt"]

    declare title: string
    declare excerpt: string
    declare published_at: Temporal.ZonedDateTime | null

    // Padanan `protected function title(): Attribute` di Laravel: untuk kolom `title`
    @attribute("title") protected titleAttribute() {
        return Attribute.make({ get: value => value.trim(), set: value => value.trim() })
    }

    // `excerpt`: nama method dalam snake_case
    @attribute protected excerpt() {
        return Attribute.get((_value, attributes) => String(attributes.body).slice(0, 100))
    }
}

JSON.stringify(post) // cast, accessor, appends; tanpa `secret`; tanggal "2026-12-20T14:18:26.000000Z"
await Post.withCasts({ price: "float" }).get()
```

Semua cast bawaan Laravel tersedia: `int`, `float`, `decimal:<n>`, `string`, `bool`,
`array`/`json`/`object`, `collection`, `date`, `datetime`, `immutable_datetime`, `datetime:<format>`,
`timestamp`, `hashed`, `json:unicode`, `encrypted` dan `encrypted:array|collection|json|object`, enum, dan class cast
(`CastsAttributes`, `CastsInboundAttributes`, `Castable`, `[Class, ...args]`, `AsCollection`,
`AsArrayObject`, `AsEncryptedCollection`, `AsEncryptedArrayObject`). Perilakunya sama dengan Eloquent 12:
tesnya membandingkan 139 kasus dengan keluaran Eloquent asli.

Tanggal berupa `ZonedDateTime` dari [Temporal](https://tc39.es/proposal-temporal/docs/) (padanan Carbon),
dalam zona waktu aplikasi (`APP_TIMEZONE` atau `setTimezone()`, default UTC, padanan `app.timezone`); `created_at` dan `updated_at` juga dibaca sebagai tanggal. Di runtime tanpa `Temporal`,
fluent-ts memakai `temporal-polyfill` tanpa memasangnya ke global; pakai `temporal` yang diekspor untuk
cek `instanceof`. Atribut tersembunyi dan terlihat bisa diubah per model: `makeVisible`, `makeHidden`,
`setHidden`, `setVisible`, `append`, `setAppends`. Path di dalam kolom JSON diisi seperti Laravel:
`post["options.theme"] = "dark"` atau `fill({ "options.theme": "dark" })` (`.` sebagai ganti `->` Laravel). Cast `hashed` memakai bcrypt
(atau argon, `HASH_DRIVER`) lewat `Bun.password`, dengan format PHP.

## Koleksi

Di tempat Laravel mengembalikan `Illuminate\Support\Collection`, fluent-ts mengembalikan `Collection`:
`DB.table(...).get()`, `pluck`, cast `collection`/`AsCollection`/`AsEncryptedCollection`, dan `collect()`.
Query model mengembalikan turunannya, `Models` (lihat [Koleksi model](#koleksi-model-models)). `Collection`
turunan `KArray` dari [j-kompact](https://jsr.io/@jund-fauz/j-kompact), yang turunan `Array`, jadi
`for...of`, spread, semua method array, dan semua method `KArray` tetap jalan. Hasil berkunci
(`pluck(column, key)`, `groupBy`, `keyBy`) berupa `KObject` j-kompact. Satu baris tetap objek biasa.

```ts
import { collect, Collection } from "fluent-ts"   // atau dari "fluent-ts/array"

const rows = await DB.table("orders").get()        // Collection<Row>
rows.where("total", ">", 10).sortByDesc("total").pluck("customer")
rows.where("status", "paid")                       // semua yang cocok, dibandingkan dengan ==
rows.groupBy("status")                             // KObject berisi Collection
rows.sum("total")                                  // 41.3
rows.sum("total", { needPrecision: true })         // "41.3", string desimal yang pas
rows.max("total")                                  // null kalau kosong
collect([1, 2, 2, null]).unique()                  // Collection baru: [1, 2, null]

const byId = await User.pluck("name", "id")        // KObject: byId[1], byId.get("1")
JSON.stringify(byId)                               // '{"1":"Jundi"}'
```

Method yang membaca field setiap item menerima nama field, path bertitik (`"author.name"`), atau, untuk
sebagian besar, callback `(value, index)`. Semuanya ada di `Collection`, bukan di `KArray`:

- penyaringan: `where` (`(key)`, `(key, value)`, `(key, operator, value)`, atau callback), `whereStrict`,
  `whereIn`, `whereInStrict`, `whereNotIn`, `whereNotInStrict`, `whereBetween`, `whereNotBetween`,
  `whereNull`, `whereNotNull`, `filter()` tanpa callback (membuang item falsy), `unique(key?, strict?)`,
  `duplicates(key?)`, `except(keys)`;
- pencarian: `firstWhere`, `firstOrFail`, `sole`, `hasMany`, `hasSole`, `everyWhere`, `contains`,
  `containsStrict`, `doesntContain`;
- agregat: `sum`, `max`, `min`, `avg`/`average`, `median`, `mode`, `countBy`;
- pengelompokan dan pengurutan: `pluck`, `groupBy`, `keyBy`, `partition`, `sortBy`, `sortByDesc`, `implode(key, glue)`.

Method array murni (`chunk`, `take`, `skip`, `zip`, `flatten`, `pad`, `random`, ...) dan bentuk murni nilai
(`avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, `implode(glue)`) berasal dari
`KArray`; lihat README j-kompact. Nilai dibandingkan longgar dengan `==` (`==` PHP), kecuali method-nya strict.

⚠ Beda dari Laravel:
- `Collection` adalah daftar, jadi key-nya adalah indeks. `except(keys)` membuang indeks, dan hasilnya
  dinomori ulang dari 0 (Laravel mempertahankan key hasil `filter`, `where`, `except`, ...). Data dengan key
  string berupa `KObject`, dan JavaScript mengurutkan key bilangan bulat naik.
- `sum(..., { needPrecision: true })` mengembalikan string desimal yang pas (j-kompact, big.js); Laravel tidak
  punya opsi ini. `mode()` mengembalikan `KArray` berisi nilai, `partition` mengembalikan `Collection` berisi dua koleksi.
- `where`, `max`, dan `min` diakhiri satu overload tambahan berbentuk signature `KArray`, supaya `Collection`
  tetap `KArray` bagi TypeScript. Pemanggilan pada `Collection` selalu memakai bentuk Laravel, tapi lewat
  referensi bertipe `KArray` type-nya type `KArray` (`where(key, val): T | undefined`, `max(): number`)
  padahal hasilnya Laravel. Begitu juga `unique` dan `except`: `KArray` punya bentuknya sendiri (j-kompact
  0.10.0) yang mengubah array di tempat.

Untuk mendapatkan array dan objek biasa, isi `returnPlainObject` di koneksi, atau per query:

```ts
await DB.table("users").options({ returnPlainObject: true }).get() // array biasa
```

TypeScript tidak bisa melihat opsi runtime itu, jadi beri tahu lewat file deklarasi. `bun fluent config:types`
menuliskannya ke `src/fluent.d.ts` (`--path` untuk mengganti lokasinya):

```sh
bun fluent config:types --plain   # semua koneksi memakai returnPlainObject
bun fluent config:types --mixed   # hanya sebagian koneksi atau query
```

```ts
// src/fluent.d.ts, hasil --plain
import "fluent-ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: true                    // --mixed menulis boolean
    }
}
```

| Deklarasi | List (`CollectionResult<T>`) | Berkunci (`KeyedResult<T>`) |
| --- | --- | --- |
| tidak ada (default) | `Collection<T>` | `KObject<T>` |
| `true` | `T[]` | `Record<string, T>` |
| `boolean` | `Collection<T> \| T[]` | `KObject<T> \| Record<string, T>` |

Dengan `boolean`, method array langsung bisa dipakai; untuk method Collection atau KObject, narrowing dulu:
`if (users instanceof Collection) users.pluck("name")`. Samakan deklarasi dengan opsinya: kalau
`returnPlainObject: true` dipakai tanpa deklarasi, type tetap mengaku `Collection` padahal nilainya array
biasa, dan method Collection gagal saat runtime.

Mengimpor j-kompact menambah method `asKArray`, `lazyFlat`, dan `delete` ke `Array.prototype`.

## Koleksi model: Models

Query model mengembalikan `Models` di tempat Laravel mengembalikan Eloquent Collection: `get`, `all`,
`find([...])`, `findMany`, `findOrFail([...])`, `hydrate`, `fromQuery`, isi `chunk`/`each`, dan item paginator
(`getCollection()`). `Models<M>` turunan `Collection<M>`, jadi punya semua method Collection (lihat
[Koleksi](#koleksi)), ditambah method Eloquent Collection di bawah. Dengan
`returnPlainObject` hasilnya tetap array biasa (type `ModelsResult<T>`, mengikuti `FluentConfig` seperti
`CollectionResult`). `newCollection(models)` pada model adalah kaitnya: timpa untuk mengembalikan turunan `Models`.

```ts
const posts = await Post.orderBy("id").get()       // Models<Post>
posts.find(2)                                      // Post dengan key 2, atau null
posts.find(post => post.title === "Hi")            // callback = Array.prototype.find: Post | undefined
posts.find([1, 2])                                 // Models<Post>
posts.findOrFail([1, 9])                           // melempar ModelNotFoundException
posts.modelKeys()                                  // [1, 2, 3]
await posts.fresh()                                // model yang sama dibaca ulang; yang sudah dihapus dibuang
posts.toQuery().update({ title: "x" })             // where id in (...); melempar untuk class model campuran
posts.makeHidden("body").append("excerpt").toArray()
posts.contains(2) // atau model, callback, ("title", "Hi"), ("id", ">", 1)
posts.diff(others) // intersect, only([1, 2]), merge(others): dibandingkan lewat primary key
posts.unique()                                     // satu model per primary key
posts.except([1, 2])                               // tanpa model dengan key ini
posts.map(post => post.title)                      // Collection; Models kalau semua hasilnya model
```

Ada juga: `findOrFail`, `getDictionary` (`KObject` per key), `makeVisible`, `mergeVisible`, `mergeHidden`,
`setVisible`, `setHidden`, `setAppends`, `withoutAppends`, `doesntContain`, `toJSON`.

Seperti Eloquent 12, `unique()` dan `except` bekerja per primary key (`unique(key)` dengan field atau callback
adalah `Collection.unique`), `map` mengembalikan `Models` hanya kalau semua hasilnya model, dan `flatMap`,
`pluck`, `indexes` (`keys` Laravel), `zip`, `collapse`, `flatten`, serta `pad` mengembalikan `Collection` dasar.

⚠ Beda dari Laravel:
- `find` dengan callback tetap perilaku JavaScript (`undefined` kalau tidak ada); dengan key hasilnya `null`
  kalau tidak ada, seperti `Model.find`.
- `Models` belum punya `toBase()`; `Collection.from(models)` memberi koleksi dasar.
- `fresh` menerima argumen relasi tapi mengabaikannya sampai relasi ada (fase 5); `load*` menyusul di sana.

## Transaksi

```ts
await DB.transaction(async () => {
    await DB.table("accounts").where("id", 1).decrement("balance", 10)
    await DB.table("accounts").where("id", 2).increment("balance", 10)
})
```

`transaction(fn)` melakukan commit saat `fn` selesai dan rollback saat `fn` melempar error.
`transaction` di dalam `transaction` memakai savepoint. Transaksi hanya mencakup query yang dibuat di
dalam `fn` (lewat async context), jadi request yang berjalan bersamaan di satu koneksi tidak pernah
berbagi transaksi. `beginTransaction()`, `commit()`, dan `rollBack()` juga ada, dan mencakup semua query
di koneksi itu sampai transaksinya selesai.

## CLI

```bash
bun fluent make:model BlogPost                     # src/Models/BlogPost.ts, tabel "blog_posts"
bun fluent make:model Person --table people --dir app/Models --force
bun fluent config:types --plain                    # src/fluent.d.ts, lihat Collection
```

## Beda dari Laravel

JavaScript tidak punya `__get`/`__call` yang sinkron, dan akses database selalu asinkron, jadi ada
hal yang tidak bisa sama:

- Semua yang menyentuh database mengembalikan `Promise`.
- Pengaturan model berupa properti statis (`static fillable = [...]`), bukan properti instance.
- Kolom yang namanya sama dengan method model (`save`, `delete`, `update`, ...) dibaca dengan
  `getAttribute("save")`.
- `lazy`, `lazyById`, dan `cursor` berupa async generator (`for await`); `cursor` memuat semua baris.
- `unguarded(fn)` dan `withoutTimestamps(fn)` hanya berlaku di dalam `fn`, juga kalau `fn` async.
- `dd()` mengakhiri proses.
- Accessor dan mutator berupa method `@attribute`: JavaScript tidak bisa melihat return type `Attribute`
  yang dicari Laravel. Untuk kolom satu kata, sebut nama atributnya: `@attribute("title") titleAttribute()`.
- Path JSON memakai `.` (`options.theme`), bukan `->` seperti Laravel, di model maupun query. Di query, segmen depan yang berupa nama tabel atau alias di query itu dianggap kualifikasi (`users.options.theme`); kalau bukan, segmen pertama adalah kolom. Update ke path JSON (`json_set`) belum didukung.
- Tanggal berupa `ZonedDateTime` Temporal, bukan Carbon; `app.timezone` diatur lewat `APP_TIMEZONE` atau `setTimezone()`.
- Cast enum yang menerima nilai di luar enum melempar `RangeError` (PHP: `ValueError`).
- `Collection` adalah array (`KArray` j-kompact): key-nya indeks, dan data berkunci berupa `KObject`. Lihat [Koleksi](#koleksi).

Setiap perbedaan dicatat di [notes/decisions](notes/decisions) beserta alasannya.

## Pengembangan

fluent-ts dikembangkan dengan bantuan agen AI. Desain, nama API, dan cakupan ditentukan oleh maintainer.
Agen menulis sebagian besar kode, tes, dan catatan, dan setiap perubahan ditinjau sebelum di-merge. Setiap
keputusan desain beserta alasannya dicatat di [notes/decisions](notes/decisions).

Laporan bug, ide fitur, dan pull request diterima: lihat [CONTRIBUTING.id.md](CONTRIBUTING.id.md).

```bash
bun install
bun test                 # tes; tes MariaDB/PostgreSQL asli butuh .env.test.local (lihat .env.example)
bunx tsc --noEmit -p .   # cek type, termasuk tests/types.ts
```

## Lisensi

[MIT](LICENSE)
