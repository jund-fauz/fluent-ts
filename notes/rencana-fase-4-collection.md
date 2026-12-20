# Rencana fase 4: method Collection di KArray / KObject, dan `Models`

Draf 2026-12-20, **menunggu keputusan pengguna** untuk nama yang bentrok (bagian 3).

## Keputusan pengguna

- Method Collection Laravel untuk list (array berindeks) masuk ke `KArray` j-kompact. Method untuk array asosiatif masuk ke `KObject`.
- Padanan `Illuminate\Database\Eloquent\Collection` di fluent-ts bernama **`Models`** (turunan `KArray`), bukan `ModelArray`/`ModelCollection`/`KModels`.
- j-kompact punya aturan "ikuti master-library; kalau berbeda, tanya dulu". Method Collection itu tambahan atas permintaan pengguna, jadi daftar dan nama di bawah harus disetujui dulu sebelum kodenya ditulis.

## 1. Sumber

Daftar method diambil dari Laravel 12.77.0 di Codespace (reflection):
- `Illuminate\Support\Collection`: 179 method publik.
- `Illuminate\Database\Eloquent\Collection`: 51 method yang dideklarasikan atau di-override sendiri.

## 2. Pembagian

**KArray dan KObject (berlaku untuk keduanya):**
`all`, `count`, `isEmpty`, `isNotEmpty`, `first`, `last`, `firstOrFail`, `sole`, `contains`, `doesntContain`, `containsStrict`, `each`, `filter`, `reject`, `map`, `mapWithKeys`, `reduce`, `sum`, `avg`/`average`, `min`, `max`, `median`, `mode`, `groupBy`, `keyBy`, `pluck`, `where*`, `firstWhere`, `sortBy`, `sortByDesc`, `unique`, `values`, `keys`, `toArray`, `toJson`, `pipe`, `tap`, `when`, `unless`, `whenEmpty`, `whenNotEmpty`, `implode`, `every`, `partition`, `countBy`, `duplicates`, `chunk`, `take`, `skip`, `random`, `shuffle`, `flatMap`, `mapToGroups`, `mapToDictionary`, `percentage`.

**Hanya KArray (list):**
`push`, `pop`, `shift`, `prepend`, `pad`, `nth`, `forPage`, `sliding`, `split`, `splitIn`, `chunkWhile`, `takeUntil`, `takeWhile`, `skipUntil`, `skipWhile`, `before`, `after`, `zip`, `crossJoin`, `collapse`, `flatten`, `range`, `times`, `wrap`/`unwrap` (static), `sort`, `sortDesc`, `diff`, `intersect`, `concat`, `multiply`, `join`, `search`, `containsOneItem`, `containsManyItems`, `hasMany`, `hasSole`.

**Hanya KObject (asosiatif):**
`get`, `has`, `hasAny`, `put`, `forget`, `pull`, `getOrPut`, `only`, `except`, `flip`, `merge`, `mergeRecursive`, `replace`, `replaceRecursive`, `union`, `combine`, `sortKeys`, `sortKeysDesc`, `sortKeysUsing`, `diffKeys`, `diffAssoc`, `intersectByKeys`, `intersectAssoc`, `dot`, `undot`, `select`, `collapseWithKeys`, `reduceWithKeys`.

**`Models` (fluent-ts, turunan KArray), padanan Eloquent Collection:**
`find`, `findOrFail`, `modelKeys`, `fresh`, `toQuery`, `getDictionary`, `makeVisible`, `makeHidden`, `mergeVisible`, `mergeHidden`, `setVisible`, `setHidden`, `append`, `setAppends`, `withoutAppends`, plus override yang membandingkan model lewat primary key: `contains`, `doesntContain`, `diff`, `intersect`, `unique`, `only`, `except`, `merge`.
Ditunda ke fase 5 (butuh relasi): `load`, `loadMissing`, `loadCount`, `loadSum`/`Avg`/`Min`/`Max`/`Exists`/`Aggregate`, `loadMorph`, `loadMorphCount`, `withRelationshipAutoloading`, `getQueueable*`.

**Tidak dibuat (khusus PHP):** `macro`/`mixin`/`hasMacro`/`flushMacros`, `offset*`, `getIterator`, `getCachingIterator`, `jsonSerialize`, `escapeWhenCastingToString`, `toResourceCollection`, `lazy`, `proxy`, `make`/`collect`/`toBase` (cukup `initKArray`), `dd`/`dump` (bisa jadi `console.log`, ditanyakan).

## 3. Nama yang bentrok (perlu keputusan)

| Nama | Sekarang (j-kompact / JS) | Laravel |
|---|---|---|
| `where` | `KArray.where(key, val)`: item **pertama** yang cocok | semua item yang cocok, plus operator (`where('age', '>', 17)`) |
| `except` | `KArray.except(key, val)`: buang item yang `key === val` | buang **key/indeks** tertentu |
| `search` | `KArray.search(text, options)`: cari teks | indeks pertama dari nilai/callback |
| `get` | `KArray.get(...at)`: ambil per posisi | `get(key, default)` |
| `unique`, `sum`, `max`, `min` | tanpa argumen | menerima key/callback (bisa ditambah tanpa merusak) |
| `reverse`, `sort` | JS: mengubah array asli | mengembalikan collection baru, array asli tetap |
| `slice` | JS: `slice(start, end)` | `slice(offset, length)` |
| `keys`, `values` | JS: iterator | collection |
| `find` (di `Models`) | JS: item pertama yang cocok callback | model dengan primary key tersebut |
| `KObject.map` | callback ke value, hasilnya KObject (rename dari `reEntries`) | sama, tapi callback dapat `(value, key)` |
| `KObject.filter`, `keys`/`values` (getter) | getter, bukan method | method |
