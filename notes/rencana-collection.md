# Rencana: memisahkan `Collection` (fluent-ts) dari `KArray` (j-kompact)

Draf 2026-12-23. Belum ada kode library yang diubah. Keputusannya ditulis sebagai draf [0021](decisions/0021-collection-di-fluent-ts.md), yang menggantikan [0011](decisions/0011-collection-karray.md). Sumber datanya inventaris method j-kompact 0.13.0 (scratchpad sesi, 2026-12-23), `git show v0.10.0:src/Array.ts` / `src/Object.ts`, `git diff v0.10.0 main`, dan prototipe `tsc` (bagian 4).

## 1. Keputusan pengguna (2026-12-23)

1. Lapisannya: **`KArray`** (j-kompact, khusus array) → **`Collection`** (fluent-ts, padanan `Illuminate\Support\Collection`) → **`Models`** (fluent-ts, padanan `Eloquent\Collection`).
   - `DB.table(...).get()`, `pluck`, cast `collection`/`AsCollection`, dan `collect()` mengembalikan `Collection`.
   - Query model mengembalikan `Models`.
2. Method berbasis field (argumennya nama field, atau nama field **atau** callback) keluar dari `KArray` dan pindah ke `Collection` fluent-ts.
3. Method yang **sudah ada di j-kompact v0.10.0** tidak dihapus dari j-kompact. Di `KArray`, method itu **dikembalikan ke bentuk dan perilaku v0.10.0**, lalu logika yang sekarang (argumen field/callback, `needPrecision`, `where` Laravel, `filter()` tanpa callback) pindah ke `Collection`.
   - Ada enam kasus: `where`, `unique`, `sum`, `max`, `min`, dan `filter`. Menurut `git diff`, hanya enam method lama ini yang perilaku runtime-nya berubah sejak v0.10.0.
   - `except(key, val)` tidak berubah sejak v0.10.0, jadi tetap di `KArray` apa adanya. `except` versi Laravel ada di `Collection`/`Models`.
4. Method yang **baru di 0.11.0+** dan berbasis field (atau field-atau-callback) **dihapus seluruhnya** dari `KArray`, termasuk bentuk callback dan bentuk tanpa argumen. Semuanya pindah utuh ke `Collection`. Method murni array yang baru di 0.11.0 tetap di `KArray`.
5. Perlakuan yang sama berlaku untuk `KObject` (bagian 3). Perubahan `KObject` di 0.11/0.12/0.13 tetap dipertahankan, karena semuanya keputusan eksplisit pengguna: `get` lewat `hasOwn`, tanpa salinan properti, `_init` di tempat, tanpa cache.
6. j-kompact naik ke **0.14.0** (breaking). Pemakai Apps Script kehilangan method yang dipindah.
7. Masalah override TS diselesaikan dengan **overload**: 1–2 signature overload per method, ditambah satu signature implementasi (`where(...args: any[]): any`) yang meneruskan ke logikanya (bagian 4a).
8. Penekan cek type (`@ts-expect-error`, `@ts-ignore`, dan sejenisnya) **hanya boleh dengan persetujuan eksplisit pengguna**.

## 2. KArray: tabel per method

Kolom "pemanggil" adalah hasil cek manual dari inventaris. Nama yang bentrok dengan Query Builder fluent-ts (`where`, `sum`, `pluck`, `groupBy`, `first`, ...) tidak dihitung sebagai pemakaian KArray. "master" artinya pemakaian di master-library di luar `JS-Array.js`. master-library punya `MLArray` sendiri, jadi itu acuan kompatibilitas, bukan pemakai j-kompact.

### 2.1 Method v0.10.0 yang berubah di 0.11.0 → dikembalikan ke v0.10.0

| method | sekarang (0.13.0) | bentuk v0.10.0 | aksi di 0.14.0 | logika sekarang pindah ke | pemanggil terdampak |
|---|---|---|---|---|---|
| `where` | `where(key)`, `(key, value)`, `(key, op, value)` → `KArray` semua yang cocok, `==` longgar, dotted path | `where(key, val): T \| undefined`, item **pertama** dengan `item[key] === val`, tanpa dotted path | **kembalikan ke v0.10.0** | `Collection.where` | fluent-ts: tidak ada. master: `getValueWhere` hanya disebut di `A-Docs.js`. j-kompact: tes dan README |
| `filter` | `filter(predicate?)`; tanpa callback, item falsy dibuang | `filter(predicate)`, callback wajib (override type saja) | **kembalikan ke v0.10.0** | `Collection.filter()` tanpa callback | fluent-ts: hanya memakai bentuk dengan callback. j-kompact: tes `filter()` |
| `unique` | `unique()` di tempat, buang falsy; `unique(field \| cb)` → `KArray` baru | `unique(): KArray<T>` di tempat + `lazyFlat` + buang falsy | **kembalikan ke v0.10.0** (parameter dibuang) | `Collection.unique(key?, strict?)` (Laravel: koleksi baru, nilai falsy tetap) | master: `unique()` 3x di `DS-Request Builder.js` (bentuk tanpa argumen, tetap jalan). fluent-ts: `tests/types.ts:55`, `types-config/mixed.ts:17-18`, `plain.ts:15` (dipanggil pada `Models`, jadi nanti `Collection.unique`) |
| `sum` | `sum()`, `sum(field \| cb \| null, { needPrecision })`, `sum({ needPrecision })` → `number \| string` | `sum(): number` (string dijumlah dengan skala bilangan bulat) | **kembalikan ke v0.10.0** | `Collection.sum(...)` termasuk `needPrecision` (big.js) | fluent-ts: tidak ada |
| `max` | `max()` = `Math.max`; `max(field \| cb)` → nilai atau `null` | `max(): number` | **kembalikan ke v0.10.0** | `Collection.max(key?)` (Laravel: `null` kalau kosong) | master: `max()` 2x (tetap jalan) |
| `min` | idem `max` | `min(): number` | **kembalikan ke v0.10.0** | `Collection.min(key?)` | — |

`minMax()` tidak berubah: isinya hanya memanggil `min()`/`max()` tanpa argumen.

### 2.2 Method v0.10.0 yang tidak berubah

| method | sekarang = v0.10.0 | aksi | catatan |
|---|---|---|---|
| `except(key, val)` | buang item yang `item[key] !== val`, **di tempat** (`change`) | **tetap** | `except` Laravel (buang key/indeks) ada di `Collection`; versi primary key di `Models` (pertanyaan 8) |
| `from`, `repeat`, `init`, `findIndexInOrder`, `mapToObject`, `castToString`, `mapCast`, `position`, `cut*`, `readableJoin`, `flatPush`, `map`, `flatMap`, `change`, `delete`, `batch`, `lazyFlat`, `get`, `clone`, `add`, `addAfter`, `deleteNull`, `search`, `wrap`, `wrapInside`, `toParam`, `extract`, `sort`, `toObject`, `iterate`, `subtract`, `minMax`, `isTypeOf`, `log` | sama (tidak ada di `git diff`) | **tetap** | `clone`/`add` membuat `KArray` polos lewat `initKArray` (bagian 4b) |

### 2.3 Baru di 0.11.0, berbasis field → dihapus dari `KArray`

Semua di tabel ini tidak ada di v0.10.0. Aksinya sama untuk semua: **hapus**, termasuk bentuk callback dan bentuk tanpa argumen, lalu logikanya pindah utuh ke `Collection`. Pemanggil di `src/` fluent-ts: tidak ada satu pun. master-library dan eloquent-kompact juga tidak memakainya.

| method | bentuk 0.13.0 | ke | pemanggil lain yang terdampak |
|---|---|---|---|
| `whereStrict`, `whereIn`, `whereInStrict`, `whereNotIn`, `whereNotInStrict`, `whereBetween`, `whereNotBetween` | `(key, ...)` | `Collection` | — |
| `whereNull`, `whereNotNull` | `(key?)`; tanpa key = item itu sendiri | `Collection` | — (padanan di KArray: `filter(x => x == null)`) |
| `pluck` | `(field, keyField?)` → `KArray` / `KObject` | `Collection` (keyed → bagian 3) | docs site (`collections.mdx`) |
| `firstWhere` | `(key[, op], value)` | `Collection` | — (padanan di KArray: `find(cb)`, atau `where(key, val)` v0.10.0) |
| `avg`, `average`, `median`, `mode` | `(field \| cb)?` | `Collection` | — |
| `groupBy`, `keyBy`, `countBy` | `(field \| cb[, opsi])` → `KObject` | `Collection` | — |
| `sortBy`, `sortByDesc` | `(field \| cb \| aturan[], descending?)` | `Collection` | — |
| `duplicates` | `(field \| cb)?` | `Collection` | — |
| `implode` | `(glue)` atau `(field \| cb, glue)` | `Collection` | — (padanan di KArray: `join`, `map(cb).join`) |
| `partition`, `firstOrFail`, `sole`, `hasMany`, `hasSole`, `everyWhere` | `(cb)` atau `(key[, op], value)` | `Collection` | — |
| `contains`, `containsStrict`, `doesntContain` | `(value)`, `(cb)`, `(key[, op], value)` | `Collection` (override per primary key tetap di `Models`) | `Models.contains`/`doesntContain` (`src/Eloquent/Models.ts:228-260`), `tests/models.test.ts:137-152`: tidak rusak, karena override-nya sekarang menimpa `Collection` |

⚠ Konsekuensi aturan 4: bentuk murni nilai ikut hilang dari `KArray`, yaitu `avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, dan `implode(glue)` (pertanyaan 5).

### 2.4 Baru di 0.11.0, murni array → tetap di `KArray`

Static `range`, `times`, `unwrap`; `all`, `count`, `isEmpty`, `isNotEmpty`, `indexes`, `first(cb?, default?)`, `last`, `each`, `reject`, `mapWithKeys`, `mapToGroups`, `mapToDictionary`, `pipe`, `tap`, `when`, `unless`, `whenEmpty`, `whenNotEmpty`, `joinWith`, `chunk`, `chunkWhile`, `sliding`, `split`, `splitIn`, `take(n)` / `take(offset, length)`, `skip`, `takeUntil`, `takeWhile`, `skipUntil`, `skipWhile`, `random`, `shuffle`, `percentage`, `popMany`, `shiftMany`, `prepend`, `pad`, `nth`, `multiply`, `before`, `after`, `zip`, `crossJoin`, `collapse`, `flatten`, `combine`, `diff`, `intersect`, `containsOneItem`, `containsManyItems`, `toArray`, `toJson`, `sortDesc`, `forPage`, `whereInstanceOf`.

- `diff`, `intersect`, dan `toArray` ditimpa `Models` (per primary key). Setelah perubahan ini, override itu menimpa method `KArray` lewat `Collection`.
- Override native ES2023 `toSorted`, `toReversed`, `with`, `toSpliced` (baru di 0.11.0) mengembalikan `KArray`, dan `toSorted()` tanpa callback mengurutkan angka sebagai angka. Keempatnya murni array, jadi **tetap** di `KArray` (pertanyaan 6).
- Helper internal di `src/Collection.ts` j-kompact (`valueRetriever_`, `filterArgs_`, `operatorFilter_`, `dataGet_`, `compareOperator_`, `toBigInput_`, `medianOf_`, `modeOf_`, ...) tidak diekspor dari `index.ts`.
  - Helper yang tidak dipakai lagi dihapus. Sebagian masih dipakai method yang tinggal: `groupKey_` (`mapToGroups`), `resolveDefault_` (`first`), `sliceRange_` (`take`). Daftar pastinya dicek saat implementasi.
  - fluent-ts **menyalin** logikanya ke `src/Support/` (penulis dan lisensinya sama), bukan mengimpor helper internal.

## 3. KObject

Tidak ada method `KObject` v0.10.0 yang berbasis field. Method v0.10.0-nya (`fromEntries`, `assign`, constructor, `entries`/`keys`/`values`, `reverse`, `map`, `forEach`, `mapToArray`, `filter`, `get`, `keyOf`, `delete`, `toJSON`, `reset`, `set`, `convertValueAs`, `_init`, `add`) **tetap** semua, termasuk perubahan 0.11–0.13 yang sudah diputuskan pengguna. `KObject` tidak punya `where` atau `except` berbasis field.

| method (semuanya baru di 0.11.0) | v0.10.0 | aksi di 0.14.0 | logika pindah ke | pemanggil |
|---|---|---|---|---|
| B: `whereStrict`, `whereIn`, `whereInStrict`, `whereNotIn`, `whereNotInStrict`, `whereBetween`, `whereNotBetween`, `whereNull`, `whereNotNull`, `pluck`, `firstWhere` | — | **hapus** | koleksi berkunci fluent-ts (opsi di bawah) | tidak ada (fluent-ts, master-library, eloquent-kompact) |
| C: `sum` (termasuk `needPrecision`), `avg`, `average`, `median`, `mode`, `max`, `min`, `groupBy`, `keyBy`, `sortBy`, `sortByDesc`, `unique`, `implode`, `partition`, `countBy`, `duplicates`, `firstOrFail`, `sole`, `contains`, `containsStrict`, `doesntContain`, `everyWhere` | — | **hapus** (semua bentuk) | idem | idem |
| A: `default`, `all`, `count`, `isEmpty`, `first`, `last`, `each`, `reject`, `mapWithKeys`, `toArray`, `toJson`, `pipe`, `tap`, `when`, `unless`, `chunk`, `take`, `skip`, `random`, `shuffle`, `flatMap`, `mapToGroups`, `mapToDictionary`, `percentage`, `has`, `hasAny`, `put`, `forget`, `pull`, `getOrPut`, `only`, `select`, `except(...keys)`, `flip`, `merge`, `mergeRecursive`, `replace`, `replaceRecursive`, `union`, `combine`, `sortKeys*`, `diffKeys`, `diffAssoc`, `intersectByKeys`, `intersectAssoc`, `dot`, `undot`, `collapseWithKeys`, `reduce`, `reduceWithKeys` | — | **tetap** | — | — |

### Data berkunci di fluent-ts

Laravel memakai class `Collection` yang sama untuk data berkunci. Di JS, `Collection` turunan `Array` tidak bisa berkunci string. Data berkunci muncul dari `pluck(kolom, kunci)`, `groupBy`, `keyBy`, `countBy`, `Models.getDictionary()`, dan cast `collection` untuk objek JSON.

| opsi | isi | plus | minus |
|---|---|---|---|
| **A. `KObject` apa adanya** | hasil berkunci tetap `KObject` 0.14.0 | tidak ada class baru | hasil berkunci kehilangan `sum`, `groupBy`, `where*`, dll. (sekarang tidak ada pemakainya) |
| **B. `KeyedCollection<T> extends KObject<T>`** (nama usulan) | class fluent-ts yang memuat method B/C yang dihapus dari `KObject`, simetris dengan `KArray → Collection` | aturannya sama dengan sisi list; method Laravel tetap tersedia untuk data berkunci | satu nama publik baru; `KeyedResult` berubah |
| C. `Collection` berbasis `Map` (satu class untuk list dan data berkunci) | class sendiri, bukan turunan `Array` | paling mirip Laravel | kehilangan sifat array (spread, `length`, `toEqual`), bertentangan dengan keputusan 1 |

**Rekomendasi: B**, dikerjakan **setelah** `Collection`. Sambil menunggu, pakai A: type `KeyedResult` tetap `KObject`, karena tidak ada pemakai method berkunci yang terdampak. Nama alternatifnya `Dictionary`; semua nama perlu persetujuan (pertanyaan 2). Urutan key bilangan bulat tetap naik (sifat objek JS, sama seperti sekarang).

## 4. Masalah TypeScript

Prototipe ada di scratchpad sesi `collection/ts-proto/`: kelas `KArray` tiruan dengan signature v0.10.0, dicek dengan `tsc` 7.0.2 dari `node_modules` fluent-ts (`strict`, `noImplicitOverride`, `noUncheckedIndexedAccess`).

### 4a. Override `where`/`unique`/`sum`/`max`/`min`/`except`/`filter` di `Collection extends KArray`

TS memeriksa seluruh set overload subclass terhadap signature induk (TS2416): signature induk harus bisa dipenuhi salah satu overload subclass. Hasil prototipe:

| method | signature KArray 0.14.0 | Collection (Laravel), overload saja | hasil `tsc` |
|---|---|---|---|
| `unique` | `(): KArray<T>` | `unique(key?, strict?): Collection<T>` | ✅ lolos (parameter opsional tambahan, return lebih sempit) |
| `sum` | `(): number` | `(): number`, `(key, opts?): number`, `(key, { needPrecision: true }): string` | ✅ lolos |
| `except` | `(key: string, val: T): KArray<T>` | `(...keys)` / `(keys: Iterable)` → `Collection<T>` | ✅ lolos secara type, tapi semantiknya beda total (lihat ⚠) |
| `filter` | `(predicate): KArray<T>` | `(predicate?): Collection<T>` | ✅ lolos |
| `max`/`min` | `(): number` | `(): number \| null` (Laravel: `null` kalau kosong) | ❌ TS2416 (`null` tidak bisa ke `number`) |
| `where` | `(key, val: T): T \| undefined` | `(key)`, `(key, value)`, `(key, op, value)` → `Collection<T>` | ❌ TS2416 (`Collection<T>` tidak bisa ke `T`) |

Cara yang dipilih pengguna (overload + satu implementasi) **bisa dipakai untuk semua method itu tanpa penekan type**. Untuk `where`, `max`, dan `min`, set overload diberi satu **overload "bayangan"** berbentuk signature `KArray`, ditaruh paling akhir. Prototipe `d-shadow.ts` **lolos `tsc`**:

```ts
override where(key: string): Collection<T>
override where(key: string, value: unknown): Collection<T>
override where(key: string, operator: string, value: unknown): Collection<T>
/** @deprecated Hanya agar cocok dengan KArray.where; tidak pernah terpilih saat dipanggil. */
override where(key: string, val: T): T | undefined
override where(...args: any[]): any { /* logika Laravel */ }

override max(): number | null
override max(key: string | ((value: T, index: number) => unknown)): unknown
override max(): number            // bayangan untuk KArray.max
override max(...args: any[]): any { /* ... */ }
```

- Pemanggilan memilih overload pertama yang cocok. Di prototipe, `c.where('a', { a: 1 })` tetap bertipe `Collection<T>` dan `c.max()` bertipe `number | null`.
- Dengan overload bayangan, `Collection<T>` tetap bisa di-assign ke `KArray<T>`. `Models` dan `Collection` jadi tetap diterima di parameter bertipe `KArray`.
- ⚠ Sisi buruknya **tidak sound**. Lewat referensi bertipe `KArray`, `k.where('a', x)` bertipe `T | undefined` padahal nilainya `Collection`. Hal yang sama berlaku untuk `except` dan `unique`: type-nya cocok, tapi perilakunya (Laravel vs v0.10.0) beda kalau objeknya `Collection`. Ini dicatat sebagai ⚠ beda di README dan di keputusan.
- **Rekomendasi: overload bayangan**, ditambah uji type di `tests/types.ts` untuk `where`/`max`/`min`/`sum`. Kalau pengguna menolak overload bayangan, pilihan lain ada di pertanyaan 10. Pilihan yang memakai penekan type hanya boleh dengan persetujuan pengguna (keputusan 8).

### 4b. Method yang membuat `KArray` polos

- Method turunan `filter`/`map`/`slice`/`flatMap` mengikuti `Symbol.species`, jadi hasilnya `Collection`/`Models` ([0020](decisions/0020-models-collection.md)).
- Method yang memakai `toKArray_` / `KArray.from` / `initKArray` mengembalikan `KArray` polos, juga saat dipanggil dari `Collection`/`Models`. Contohnya `chunk`, `sliding`, `split`, `splitIn`, `zip`, `crossJoin`, `collapse`, `flatten`, `pad`, `popMany`, `shiftMany`, `random(n)`, `indexes`, `diff`, `intersect`, `toSorted`/`toReversed`/`with`/`toSpliced`, `clone`, `add`, dan `wrap`.
- `KArray.from` sendiri sudah memakai `this`. `Collection.from(x)` menghasilkan `Collection` saat runtime; hanya type-nya `KArray<U>`.

| opsi | isi | catatan |
|---|---|---|
| **1. j-kompact 0.14.0: helper internal membuat hasil dengan constructor `this`** (mengikuti `this.constructor[Symbol.species]`, seperti native) | `toKArray_(items)` diganti `newLike_(this, items)`; `clone`/`add` juga | tidak ada nama publik baru. Untuk `KArray` sendiri perilakunya sama; turunan (termasuk turunan buatan pemakai lain) mendapat class-nya sendiri. Ikut di rilis breaking 0.14.0 |
| 2. `Collection` meng-override setiap method itu dan membungkus hasilnya (`Collection.from(super.chunk(n))`) | tanpa mengubah j-kompact | boilerplate besar, data disalin dua kali |
| 3. Biarkan hasilnya `KArray` | — | beda dari Laravel, dicatat di docs |

**Rekomendasi: opsi 1** untuk runtime. Untuk type, pakai **interface merging** di fluent-ts (prototipe `f-merge.ts` lolos `tsc`):

```ts
export interface Collection<T> { chunk(size: number): Collection<Collection<T>>; take(count: number): Collection<T> /* ... */ }
export class Collection<T> extends KArray<T> {
    static override from<T, U = T>(a: ArrayLike<T> | Iterable<T>, mapfn?: (value: T, index: number) => U, thisArg?: unknown): Collection<U> { ... }
}
export interface Models<M extends Model> { take(count: number): Models<M> /* ... */ }
```

- Interface merging tidak menambah kode runtime. Mapped type (`Omit`) tidak dipakai, karena mengganti `this` polimorfik (lihat `gotchas.md`).
- `Models.chunk` akan menghasilkan `Models<Models<M>>`, sama seperti `new static` Laravel untuk chunk. Tapi di Laravel, `map` ke non-model jatuh ke `toBase()` (`Collection`). Ini masih seperti catatan [0020](decisions/0020-models-collection.md) (pertanyaan 9).

### 4c. `FluentConfig`, `CollectionResult`, `returnPlainObject`

- `CollectionResult<T>` (`src/Query/Builder.ts:36-38`) menjadi `T[]` (plain) / **`Collection<T>`** (default) / **`Collection<T> | T[]`** (`boolean`). Narrowing lewat `instanceof Collection`.
- `ModelsResult<T>` tidak berubah. `KeyedResult<T>` tetap `KObject<T>` di fase pertama, lalu jadi `KeyedCollection<T>` kalau opsi B di bagian 3 disetujui.
- `returnPlainObject: true` tetap mengembalikan array/objek biasa; runtime tidak berubah.
- Teks CLI `config:types` (`src/cli.ts:16`: "results are KArray | T[]") dan `Database/Connection.ts:13` diganti ke `Collection`.
- Fixture `tests/types-config/{plain,mixed}.ts` dan `tests/types.ts:55`: `users.unique()` tidak cocok lagi sebagai contoh "method khusus KArray", karena `unique()` ada di keduanya. Ganti uji type-nya ke method khusus `Collection`, misalnya `pluck` atau `where(key, op, value)`.
- **Rekomendasi:** cukup ganti `KArray<T>` → `Collection<T>` di tiga type kondisional. Tidak perlu setelan `FluentConfig` baru.

## 5. Sisi fluent-ts

**Lokasi:** `src/Support/Collection.ts`, mengikuti namespace Laravel `Illuminate\Support` (sudah ada `src/Support/Str.ts`). Helper hasil salinan (`dataGet`, `valueRetriever`, `operatorFilter`, ...) ditaruh di `src/Support/collectionHelpers.ts` (internal, tidak diekspor).

**Ekspor dari `src/main.ts`:** `Collection` (keputusan 1). Usulan: helper `collect(items)` seperti Laravel (pertanyaan 3) dan `KeyedCollection` (pertanyaan 2). Isi `Collection`:
- semua method di 2.3, dengan logika dari j-kompact 0.13.0;
- `where`/`unique`/`sum`/`max`/`min`/`filter()` versi Laravel (2.1);
- `except(...keys)` Laravel;
- type hasil lewat interface merging (4b).

**Call site yang berubah** (dari inventaris, path di branch `main`):

| lokasi | sekarang | jadi |
|---|---|---|
| `src/Query/Builder.ts:36-38` `CollectionResult` | `KArray<T>` | `Collection<T>` |
| `src/Query/Builder.ts:~1514` `protected collect()` | `KArray.from(items)` | `Collection.from(items)` (dipakai `get`, `pluck`, `Eloquent/Builder.pluck`) |
| `src/Eloquent/Model.ts:~912` cast `'collection'` | `KArray.from(data)` / `new KObject` | `Collection.from(data)` / `KObject` (fase 1) |
| `src/Eloquent/Casts/ClassCasts.ts:8-47` `collect()`, `AsCollection`, `AsEncryptedCollection` | `KArray<unknown> \| KObject<unknown> \| null` | `Collection<unknown> \| KObject<unknown> \| null` |
| `src/Eloquent/Models.ts:49` | `extends KArray<M>` | `extends Collection<M>`; override `contains`/`doesntContain`/`diff`/`intersect`/`toArray` tetap |
| `src/Eloquent/Model.ts:57-65` `toArrayable` | `instanceof KArray` | tidak berubah (`Collection` turunan `KArray`) |
| `src/cli.ts:16`, `src/Database/Connection.ts:13`, JSDoc `Query/Builder.ts:32-34,927,1513` | teks "KArray" | "Collection" |
| `README.md`, `README.id.md` (hasil query, Collection), docs site (`collections.mdx`, `models-collection.mdx`, `differences.mdx`, `eloquent-equivalents.mdx`) | KArray | Collection; ⚠ beda `where`/`except`/`unique` lewat referensi `KArray` |
| tests: `model.test.ts:128-140`, `models.test.ts:39-43,188-195`, `casts.test.ts:63,144`, `modelDatabase.test.ts:99`, `types*.ts` | `toBeInstanceOf(KArray)` | tetap lolos; ditambah `toBeInstanceOf(Collection)`. `hasOwnProperty('unique'/'except')` di `Models.prototype` tetap `false` |
| baru: `tests/collection.test.ts` | — | tes `Collection` (porting dari `tests/Collection.test.ts` j-kompact), plus fixture Laravel di Codespace untuk kasus yang belum pasti ([0018](decisions/0018-uji-banding-laravel-asli.md)) |

## 6. Sisi j-kompact (0.14.0, tidak dikerjakan di branch ini)

- `src/Array.ts`: kembalikan `where`, `filter`, `unique`, `sum`, `max`, `min` ke kode v0.10.0. Hapus method di 2.3. Kalau opsi 1 di 4b disetujui, `toKArray_`/`initKArray` di method yang tinggal diganti helper yang mengikuti constructor `this`.
- `src/Object.ts`: hapus method B/C di bagian 3.
- `src/Collection.ts`: buang helper yang tidak dipakai lagi.
- **big.js:** pemakainya hanya `KArray.sum` dan `KObject.sum` (`needPrecision`), dan keduanya pindah. Jadi dari j-kompact dihapus:
  - dependency `big.js` dan `@types/big.js`;
  - import `Big` dan helper `toBigInput_`;
  - `copyFiles: [{ ... '0_Big.js' }]` di `scripts/build-gas.ts`.

  Opsi `copyFiles` milik `buildGas` tetap ada sebagai fitur umum. `dist/gas` tidak lagi berisi `0_Big.js`; pemakai Apps Script yang sudah memasang `0_Big.js` bisa menghapusnya. big.js pindah ke fluent-ts (pertanyaan 4).
- **Build GAS:** `build:gas` hanya jalan di CI (aturan pengguna: tidak build di laptop), dan hasilnya lebih kecil. Dari `dist/gas/Array.js` dan `Object.js` hilang semua method di 2.3 dan di bagian 3 (B/C), bentuk argumen `unique`/`sum`/`max`/`min`, dan `filter()` tanpa callback. JSDoc untuk signature yang dikembalikan dicek ulang di WebStorm (keputusan j-kompact 0012).
- **Tes:** tes untuk method yang dipindah di `tests/Collection.test.ts` dan `tests/Array.test.ts` keluar dari j-kompact (pindah ke fluent-ts). Tes `where` dikembalikan ke perilaku v0.10.0. Jumlah barisnya belum dihitung.
- **README.md / README.id.md:** bagian "Collection methods" dipangkas ke method yang tinggal. `where`/`unique`/`sum`/`max`/`min`/`filter` ditulis ulang ke bentuk v0.10.0, dengan semua parameter tetap dijelaskan (aturan README j-kompact). Tambahkan rujukan "method berbasis field ada di `Collection` fluent-ts".
- **CHANGELOG 0.14.0:** bagian *Removed* (daftar method) dan *Changed* (**Breaking:** `where`/`filter`/`unique`/`sum`/`max`/`min` kembali ke 0.10.0, dependency big.js dihapus, `0_Big.js` tidak lagi dibuat).
- **notes j-kompact:** keputusan baru yang menggantikan sebagian `0011-method-collection-laravel.md`. Catatan "`where` beda dari master-library" di `CLAUDE.md` j-kompact dihapus, karena `where` kembali ke perilaku master.

## 7. Urutan migrasi dan SemVer

1. **Pengguna menjawab pertanyaan di bagian 8**, lalu status draf 0021 jadi "Diterima".
2. **fluent-ts, langkah 1 (minor, `0.x`):** tambah `Collection` di `src/Support/Collection.ts` (logika disalin), ubah `Models` jadi `extends Collection`, dan `CollectionResult` jadi `Collection`. j-kompact masih 0.13.0 di langkah ini, jadi overload harus cocok dengan signature 0.13.0; cek dengan `bun run typecheck`. Langkah 1 dan 3 bisa juga digabung supaya overload tidak ditulis dua kali (pertanyaan 11).
3. **j-kompact 0.14.0 (breaking; selama `0.x` naik minor):** kembalikan dan hapus method sesuai bagian 6, tambah helper constructor `this`, perbarui CHANGELOG dan README, lalu rilis lewat tag (workflow GAS ikut).
4. **fluent-ts, langkah 2 (minor):** naikkan j-kompact ke 0.14.0 di fluent-ts (`@jund-fauz/j-kompact` `^0.14.0`), sesuaikan overload ke signature 0.14.0, dan hapus override pembungkus kalau opsi 1 di 4b dipakai.
5. **fluent-ts, langkah 3 (minor, kalau opsi B disetujui):** `KeyedCollection`, dan `KeyedResult` ikut berubah.
6. Docs site dan README diperbarui di setiap langkah.

SemVer:
- **fluent-ts:** belum ada tag rilis. Setiap langkah mengubah type hasil publik (`KArray<T>` → `Collection<T>`, menyempit dan tidak merusak) dan menambah ekspor, jadi naik **minor**.
- **j-kompact 0.13.0 → 0.14.0:** kode yang memanggil `where(key, op, value)`, `sum('field')`, `pluck`, dan sejenisnya langsung dari `KArray` akan rusak, jadi naik **minor dengan catatan Breaking**.

## 8. Pertanyaan untuk pengguna

1. Nama **`Collection`** di `src/Support/Collection.ts`, diekspor dari `fluent-ts`: setuju?
2. Data berkunci: pakai **opsi B** (`KeyedCollection extends KObject`, nama usulan; alternatif `Dictionary`) setelah `Collection` selesai, dengan `KObject` (opsi A) sebagai sementara? Atau cukup A selamanya?
3. Ekspor helper **`collect(items)`** seperti Laravel (nama publik baru)?
4. `sum(..., { needPrecision: true })` di `Collection`: pindahkan dependency **big.js** ke fluent-ts (`bun add big.js` setelah cek `foster`), atau buat tanpa dependency (desimal dengan `BigInt`)?
5. Aturan 4 ikut membuang bentuk murni nilai dari `KArray`: `avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, `implode(glue)`. Tetap dibuang semua?
6. `toSorted`/`toReversed`/`with`/`toSpliced` (override 0.11.0 yang mengembalikan `KArray`) tetap di `KArray`?
7. j-kompact 0.14.0: method yang membuat array baru (`chunk`, `zip`, `clone`, `add`, ...) dibuat mengikuti class `this` (opsi 1 di 4b), supaya `Collection`/`Models` tidak berubah jadi `KArray`?
8. `Models.unique()` / `Models.except()`: ikut versi `Collection` (Laravel Support), atau ditimpa per primary key seperti Eloquent? Ini pertanyaan terbuka dari 0020; sekarang `KArray` tidak lagi menghalangi.
9. `Models.map` yang hasilnya bukan model tetap `Models` (seperti 0020 sekarang), atau jadi `Collection` seperti `toBase()` Laravel?
10. Override `where`/`max`/`min`. Prototipe: overload biasa ditolak (TS2416), tapi overload biasa + satu **overload bayangan** lolos `tsc` tanpa penekan type. Pilih salah satu:
    - (a) **overload bayangan** (rekomendasi). Tidak sound lewat referensi `KArray`.
    - (b) `@ts-expect-error`. Prototipe: TS2416 muncul di setiap baris overload **dan** di baris implementasi, jadi `where` butuh 4 direktif, dan `Collection` jadi tidak bisa di-assign ke `KArray` (TS2322). Hanya dengan persetujuanmu.
    - (c) nama method lain di `Collection` untuk versi Laravel. Ini menyimpang dari aturan "ikuti Laravel" [0007](decisions/0007-default-ikuti-laravel.md).
    - (d) signature `KArray` dilebarkan (misalnya `where(...): any`). Ini menyimpang dari aturan "kembali ke v0.10.0".
    - (e) `Collection` tidak mewarisi `KArray` (komposisi). `Models` dan `instanceof KArray` jadi ikut berubah.
11. Urutan: buat `Collection` di fluent-ts dulu (j-kompact masih 0.13.0), atau tunggu j-kompact 0.14.0 lalu kerjakan sekaligus?
12. **kompact-auto:** di mana repo/foldernya, dan apakah ia memakai method yang dipindah (`where` bentuk Laravel, `pluck`, `groupBy`, `sum('field')`, `needPrecision`, `contains`, dll.)? Di laptop ini tidak ketemu (sudah dicari di `D:/jundi-project` dan `D:/claude-project`).

## Konfirmasi pengguna 2026-12-23

- Disetujui: 31 method lama `KArray` yang tidak berubah sejak 0.10.0 tetap apa adanya; enam method (`where`, `filter`, `unique`, `sum`, `max`, `min`) dikembalikan ke bentuk 0.10.0 dan logika sekarang pindah ke `Collection`; perubahan `KObject` 0.11.0 sampai 0.13.0 tidak di-revert.
- Pengguna menyetujui semua rekomendasi di halaman keputusan Collection (2026-12-23), termasuk yang berlabel "Condong" dan urutan di rencana:
  - Q1 nama `Collection` di `src/Support/Collection.ts`; Q2 `KeyedCollection extends KObject` setelah Collection (sementara `KObject`); Q3 ekspor `collect(items)`;
  - Q4 big.js pindah jadi dependency fluent-ts (lewat foster); Q5 bentuk murni nilai (`avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, `implode(glue)`) ikut dibuang dari `KArray`;
  - Q6 `toSorted`/`toReversed`/`with`/`toSpliced` tetap di `KArray`; Q7 helper j-kompact 0.14.0 membuat hasil dengan constructor `this`;
  - Q8 `Models.unique()`/`Models.except()` di-override per primary key seperti Eloquent (sekaligus menjawab soal A fase 4: opsi c); Q9 `Models.map` tetap `Models`;
  - Q10 overload bayangan untuk `where`/`max`/`min` (tanpa penekan type); Q11 langkah 1 dan 3 digabung.
- Pengguna 2026-12-23 (lanjutan): file di `src/Support/Array/Collection.ts` dan `src/Support/Object/Collection.ts`, kedua class bernama `Collection` (seperti Laravel). `import { Collection } from 'fluent-ts'` = versi array; subpath `'fluent-ts/array'` (array) dan `'fluent-ts/object'` (berkunci) lewat `exports` di package.json. Versi berkunci dikerjakan setelah Collection array.
- Keputusan final (pengguna 2026-12-23, menggantikan jawaban di atas yang bertentangan): Q4 big.js **tetap di j-kompact** (`Collection.sum` precision meneruskan ke `KArray.sum({ needPrecision: true })`); Q5b bentuk murni nilai **tetap di `KArray`**, `Collection` menambah overload field/callback; Q9b `Models.map` jadi `Models` hanya kalau semua hasilnya model, selain itu `Collection`, dan method `toBase()` Laravel 12 (`pluck`, `keys`, `zip`, `collapse`, `flatten`, `pad`) mengembalikan `Collection`; `toBase()` belum disetujui; `KObject` 0.14.0 tanpa `max`/`min`/`unique`. Lihat [0021](decisions/0021-collection-di-fluent-ts.md) (diterima).
