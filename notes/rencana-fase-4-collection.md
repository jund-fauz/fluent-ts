# Rencana fase 4: method Collection di KArray / KObject, dan `Models`

Draf 2026-12-20, **menunggu keputusan pengguna** untuk nama yang bentrok (bagian 3).

## Keputusan pengguna

- Method Collection Laravel untuk list (array berindeks) masuk ke `KArray` j-kompact. Method untuk array asosiatif masuk ke `KObject`.
- Padanan `Illuminate\Database\Eloquent\Collection` di fluent-ts bernama **`Models`** (turunan `KArray`), bukan `ModelArray`/`ModelCollection`/`KModels`.
- Aturan "default ikuti Laravel" ([0007](decisions/0007-default-ikuti-laravel.md)) **tidak berlaku untuk j-kompact**. Peruntukan utama j-kompact adalah kompact-auto dan kompatibilitas dengan master-library (pengguna, 2026-12-20).
- Method bawaan JS dan method j-kompact yang sudah ada tidak ditimpa. Kalau perilaku Laravel berbeda, dibuat method dengan nama baru, dan setiap nama baru **wajib disetujui pengguna**.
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

## 4. Keputusan pengguna atas nama yang bentrok (2026-12-20)

- `sort` versi Laravel: **`toSorted(cb?)` di KArray di-override**. KArray di-clone, `sort` dijalankan, lalu hasilnya dikembalikan sebagai KArray. Tanpa callback, angka diurutkan sebagai angka seperti PHP. Nama `sorted` tidak dipakai.
- `slice(offset, length)` versi Laravel: **`take`**. Laravel juga punya `take(n)` (n negatif = dari belakang), jadi rencananya `take(n)` dan `take(offset, length)` (menunggu konfirmasi).
- `keys()` versi Laravel: `indexes()`.
- `pop(count)` / `shift(count)`: `popMany(n)` / `shiftMany(n)`.
- `join(glue, finalGlue)`: `joinWith(glue, finalGlue)`.
- `filter`: **di-override** di KArray. Dengan callback perilakunya sama dengan JS; tanpa callback nilai falsy dibuang (Laravel).
- `every(key, op, value)`: `everyWhere(key, op, value)`.
- `find` di `Models`: pengguna bertanya apakah bisa langsung `find()`. Usulan: override dengan overload: callback = perilaku JS, id atau array id = Laravel (menunggu konfirmasi).
- `where`: **hanya di KArray, dengan perilaku Laravel** (semua item yang cocok, dengan operator), keputusan pengguna 2026-12-20. Tidak dibuat di KObject. Perilaku lama (item pertama, padanan `getValueWhere` master-library) diwakili `firstWhere` Laravel. Ini beda dari master-library atas permintaan pengguna, jadi dicatat di `CLAUDE.md` j-kompact. Pemanggil `where` lama: tidak ada di kompact-auto (main, ts-rebuild, branch/dam) maupun master-library; hanya satu tes j-kompact.
- `KObject.default(value)` (pengganti `get(key, default)` Laravel), mengikuti `withDefault()` eloquent-kompact (`src/Model/Traits/AdditionalQueries.php`):
  - mengembalikan **clone** yang menyimpan default secara internal (field didaftarkan di `kObjectFields`), objek aslinya tidak berubah; pemakaian `prices.default(0).get('apple')`;
  - `get()` memakai default kalau nilainya kosong (`??`: key tidak ada, `undefined`, atau `null`), per key untuk banyak key, dan sebelum `isDeleteNull`; `default()` kedua menimpa yang pertama;
  - **default berupa fungsi dipanggil** setiap kali dipakai (`default(() => Date.now())`); untuk default berupa fungsi itu sendiri, bungkus: `default(() => fn)` (disetujui pengguna);
  - default **tidak ikut** ke hasil `map`, `filter`, `clone`, dan sejenisnya (disetujui pengguna).
- `unique`, `sum`, `max`, `min` di KArray: **ditambah parameter opsional** nama field atau callback, seperti Laravel (`sum('price')`, `sum(o => o.price * o.qty)`, `unique(o => o.email.toLowerCase())`: item pertama per nilai dipertahankan). Tanpa argumen perilakunya tetap (disetujui pengguna).
- `toSorted`, `toReversed`, `with`, `toSpliced` di KArray **di-override semua** (disetujui pengguna): menurut spesifikasi ES2023 keempatnya selalu membuat `Array` biasa (bukan `Symbol.species`), jadi hasil override dijadikan KArray. `toReversed`, `with`, `toSpliced` perilakunya persis JS; `toSorted(cb?)` meng-clone lalu `sort`, dan tanpa callback mengurutkan angka sebagai angka seperti PHP.
- `sum` dengan opsi presisi desimal: `{ needPrecision: true }` (nama dari pengguna, bukan `isPrecise`) dengan library `big.js`, yang juga disalin ke `dist/gas` untuk Apps Script (pengguna menjawab "ok").
- `KObject.default(callback)`: callback dipanggil per key yang kosong dan hasilnya jadi nilai pengganti, seperti callback `sum()` dkk (permintaan pengguna). Usulan urutan argumen `(key, value)` seperti callback KObject lain (`map`, `filter`); menunggu konfirmasi.
- Apps Script: file browser `big.js` (global `Big`) **disalin ke `dist/gas`** oleh `build:gas` dan dimuat sebelum `Array.js`, jadi `needPrecision` jalan di mana pun (disetujui pengguna).
- `sum(..., { needPrecision: true })` **mengembalikan string** desimal yang tepat (hasil `Big#toString`/`toFixed` tanpa dibulatkan ke `number`), bukan opsi terpisah (keputusan pengguna). Tanpa opsi itu tetap `number`. Tipe TS memakai overload: `needPrecision: true` → `string`.
- Catatan perubahan di j-kompact ditaruh sesuai tempatnya, bukan semuanya di `CLAUDE.md` (pengguna). j-kompact belum punya folder `notes/`: diusulkan dibuat dengan struktur seperti fluent-ts (`notes/README.md`, `decisions/`, `journal/`, `gotchas.md`), dan `CLAUDE.md` hanya berisi aturan kerja plus rujukan ke sana.
- Keputusan pengguna 2026-12-21:
  - Urutan argumen callback mengikuti tipenya: **`(key, value)` di KObject** (termasuk `default()`), **`(value, key)` di KArray** (`sum`, `unique`, `max`, `min`, dll.; `key` = indeks).
  - `take`: **dua bentuk**: `take(n)` seperti Laravel `take` (n negatif = dari belakang) dan `take(offset, length)` seperti Laravel `slice`.
  - `Models.find`: override dua bentuk: callback = perilaku JS, id atau array id = cari lewat primary key (`Models` berisi model-model itu untuk array).
