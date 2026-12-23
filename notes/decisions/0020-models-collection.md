# 0020: `Models`, koleksi model turunan `KArray`

Tanggal: 2026-12-21. Status: diterima (nama `Models` dan `find` dua bentuk adalah keputusan pengguna, [rencana fase 4](../rencana-fase-4-collection.md)); `unique` dan `except` menunggu keputusan pengguna. **Diperbarui 2026-12-23:** `Models` sekarang turunan `Collection`; `unique`/`except` per primary key dan `map`/`flatMap` diputuskan di [0021](0021-collection-di-fluent-ts.md).

## Konteks

Laravel mengembalikan `Illuminate\Database\Eloquent\Collection` dari `get()`, `all()`, `findMany()`, dan sejenisnya. Koleksi itu menambah method khusus model (`modelKeys`, `fresh`, `toQuery`, `makeHidden`, ...) dan membandingkan model lewat primary key (`contains`, `diff`, ...). [0011](0011-collection-karray.md) memutuskan list adalah `KArray`; method khusus model masih perlu tempat. Aturan pengguna: method bawaan JS dan method `KArray` yang sudah ada tidak ditimpa, kecuali `find`.

## Keputusan

1. `Models<M extends Model>` di `src/Eloquent/Models.ts` turunan `KArray<M>`, diekspor dari `fluent-ts` bersama type `ModelsResult<T>`.
2. Query model mengembalikan `Models` di semua tempat yang di Laravel mengembalikan Eloquent Collection: `get`, `getModels`, `all`, `find([...])`, `findMany`, `findOrFail([...])`, `hydrate`, `fromQuery` (baru), isi callback `chunk`/`chunkById`/`each`, dan item paginator (`getCollection()`, baru; `items()` tetap array biasa seperti Laravel). `cursor`/`lazy` tetap async generator yang memberi model satu per satu (Laravel: `LazyCollection`). Hook `Model.newCollection(models)` (Laravel yang sama) memungkinkan turunan `Models`.
3. Dengan `returnPlainObject` hasilnya array biasa seperti sebelumnya. `ModelsResult<T>` mengikuti `FluentConfig` persis seperti `CollectionResult` ([0014](0014-fluentconfig-module-augmentation.md)): `T[]` (plain), `Models<T>` (default), `Models<T> | T[]` (`boolean`).
4. Method (semantik Laravel 12): `find`, `findOrFail`, `modelKeys`, `fresh`, `toQuery`, `getDictionary`, `makeVisible`, `makeHidden`, `mergeVisible`, `mergeHidden`, `setVisible`, `setHidden`, `append`, `setAppends`, `withoutAppends` (menerapkan ke tiap model, mengembalikan `this`), `toArray`, `toJSON`, `contains`, `doesntContain`, `diff`, `intersect`, `only`, `merge`.
5. `find` dua bentuk: callback (fungsi) = `Array.prototype.find` (`undefined` kalau tidak ada); selain itu = primary key. Satu key atau model menghasilkan model atau `null` (bukan `undefined`: semua "tidak ketemu" di Eloquent builder di sini `null`, `Builder.find`/`first`), dengan argumen kedua sebagai nilai default seperti Laravel; array key menghasilkan `Models` berisi model-model itu (urutan koleksi ini, seperti `whereIn` Laravel). Key dibandingkan longgar seperti `==` PHP (`1` sama dengan `'1'`).
6. `contains`/`doesntContain`: callback, model (`is()`), satu key, `(atribut, nilai)`, atau `(atribut, operator, nilai)` dengan `=`, `==`, `===`, `!=`, `<>`, `!==`, `<`, `>`, `<=`, `>=`. Dua nama itu belum ada di `KArray` 0.7.0; kalau j-kompact menambahkannya, override di `Models` tetap yang dipakai.
7. `diff`/`intersect`/`only`/`merge` memakai `Map` kunci-string supaya urutan penyisipan terjaga (objek JS mengurutkan key bilangan bulat naik, PHP tidak). `getDictionary` mengembalikan `KObject`, jadi di situ urutan key bilangan bulat naik.
8. `fresh(with?)` mengambil ulang lewat `whereKey` pada model pertama (async, mengembalikan `Promise<Models>`), membuang model yang `exists` false atau sudah hilang, mengganti sisanya dengan hasil segar. Argumen relasi diterima tetapi diabaikan sampai fase 5.
9. `toQuery()` melempar `Error` untuk koleksi kosong dan untuk class model campuran (Laravel: `LogicException`); builder-nya `newQueryWithoutScopes().whereKey(modelKeys())`.

## Tidak ditimpa (butuh keputusan pengguna)

Laravel menimpa `unique` dan `except` di Eloquent Collection, tetapi `KArray` sudah punya `unique()` (hapus duplikat dan falsy di tempat; j-kompact sedang menambah argumen field/callback) dan `except(key, value)` (buang item yang field-nya sama dengan nilai). Sesuai aturan, keduanya **tidak ditimpa** di `Models`. Padanan per primary key tetap bisa lewat `only`, `diff`, `getDictionary().values`. Pilihan untuk pengguna: (a) biarkan, (b) beri nama baru (`uniqueByKey`, `exceptKeys`), (c) timpa dengan semantik Laravel hanya di `Models`.

Juga tidak ditimpa: `map`, `filter`, `slice`, `clone`, dan lain-lain. Karena `Symbol.species` mengikuti class, `filter`/`slice` mengembalikan `Models` (cocok dengan Laravel), tetapi `map` yang menghasilkan bukan model juga jadi `Models` (Laravel mengembalikan koleksi dasar); `clone()` KArray mengembalikan `KArray` biasa.

## Alternatif yang ditolak

- **Fungsi pembantu di luar koleksi** (`modelKeys(models)`): tidak sesuai API Laravel dan tidak bisa dirantai.
- **`find` mengembalikan `undefined` untuk key yang tidak ada**: Eloquent builder di fluent-ts mengembalikan `null`; satu konvensi lebih mudah dihafal.
- **Menimpa `unique`/`except` diam-diam**: melanggar aturan pengguna untuk nama yang sudah ada.
- **`Symbol.species` diganti agar `map` kembali `KArray`**: `filter`/`slice` ikut kehilangan `Models`; Laravel justru mempertahankannya di `filter`.

## Konsekuensi

- Query model kini menghasilkan `Models`; `toEqual` dengan array biasa tetap lolos (turunan `Array`).
- Memuat `Models` memerlukan `Model.ts` mengimpor `Models.ts` (nilai); `Models.ts` hanya mengimpor type `Model` dan `Builder`, jadi tidak ada siklus nilai.
- Tambahan kecil di luar daftar: `Builder.fromQuery`, `Model.newCollection`, `AbstractPaginator.getCollection`.

## Dampak ke API publik / SemVer

Minor (`0.x`): ekspor baru `Models`, `ModelsResult`, method baru (`fromQuery`, `newCollection`, `getCollection`). Type hasil query model menyempit dari `KArray<T>` ke `Models<T>` (subtype, tidak merusak). Perilaku runtime untuk kode lama tetap, selain isi koleksi kini punya method tambahan.
