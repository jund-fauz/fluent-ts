# 0021. `Collection` milik fluent-ts di antara `KArray` dan `Models`

- Tanggal: 2026-12-23
- Status: **Diterima** (keputusan pengguna 2026-12-23, jawaban pertanyaan di [rencana-collection.md](../rencana-collection.md) bagian 8 dan keputusan lanjutan di bawah). Menggantikan [0011](0011-collection-karray.md). Melengkapi [0020](0020-models-collection.md): `unique`/`except`/`map` di `Models` diputuskan di sini.

## Konteks

Di [0011](0011-collection-karray.md), list hasil query adalah `KArray`, dan method Collection Laravel ditambahkan ke `KArray`/`KObject` di j-kompact 0.11.0. j-kompact juga dipakai untuk Apps Script dan kompact-auto, dengan aturan "ikuti master-library". Akibatnya, method berbasis field dan semantik Laravel (`where` yang mengembalikan semua item, `unique(field)`, `sum` dengan `needPrecision`) ikut masuk ke library yang seharusnya hanya mengurus array.

## Keputusan

1. Lapisannya `KArray` (j-kompact) → `Collection` (fluent-ts, padanan `Illuminate\Support\Collection`) → `Models` (padanan `Eloquent\Collection`, sekarang `extends Collection`).
2. **Letak dan ekspor:** `src/Support/Array/Collection.ts`, class bernama `Collection`. Diekspor dari root (`import { Collection, collect } from 'fluent-ts'`) dan dari subpath `'fluent-ts/array'` (`exports` di `package.json`). Koleksi berkunci (`src/Support/Object/Collection.ts`, subpath `'fluent-ts/object'`) dikerjakan nanti; sementara data berkunci tetap `KObject`.
3. `get()`, `pluck()`, cast `collection`/`AsCollection`/`AsEncryptedCollection`, dan `collect()` mengembalikan `Collection`. Query model mengembalikan `Models`. `CollectionResult<T>` menjadi `T[]` / `Collection<T>` / `Collection<T> | T[]` menurut `FluentConfig` ([0014](0014-fluentconfig-module-augmentation.md)).
4. Method berbasis field (atau field-atau-callback) keluar dari `KArray` dan pindah ke `Collection`:
   - Method yang sudah ada di j-kompact v0.10.0 (`where`, `filter`, `unique`, `sum`, `max`, `min`) **tetap** di `KArray` dengan bentuk dan perilaku v0.10.0. Versi Laravel-nya ada di `Collection`.
   - Method baru 0.11.0+ yang berbasis field dihapus dari j-kompact dan dipindah utuh ke `Collection`.
   - **Bentuk murni nilai tetap di `KArray`** (Q5b): `avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, `containsStrict(value)`, `doesntContain(value)`, `implode(glue)`. `Collection` menambah overload field/callback di atasnya dan meneruskan bentuk nilai ke `super`.
   - `except(key, val)` `KArray` tidak berubah; `except` Laravel (buang indeks) ada di `Collection`.
   - `KObject` di j-kompact 0.14.0 tidak punya `max`/`min`/`unique` (keputusan pengguna).
5. **big.js tetap di j-kompact** (tidak jadi dependency fluent-ts, menggantikan jawaban Q4 sebelumnya). `Collection.sum(..., { needPrecision: true })` mengambil nilainya lalu memanggil `KArray.sum({ needPrecision: true })`.
6. **Override yang bentrok signature (Q10): overload bayangan.** `where`/`max`/`min` memakai overload Laravel, lalu satu overload terakhir berbentuk signature `KArray` (ditandai `@deprecated`, tidak pernah terpilih oleh pemanggilan pada `Collection`), lalu implementasi `(...args: any[]): any`. **Tanpa** `@ts-expect-error`/`@ts-ignore` atau penekan lain di kode maupun di tes baru.
7. **`Models` (Q8, Q9b):** `unique()` dan `except` di-override per primary key seperti Eloquent (`unique(key)` dengan field/callback = `Collection.unique`). `map`/`flatMap` mengikuti Laravel 12: `map` mengembalikan `Models` hanya kalau semua hasilnya model, selain itu `Collection`; `flatMap` selalu `Collection`. Method yang di Laravel 12 memanggil `toBase()` (`pluck`, `keys` = `indexes`, `zip`, `collapse`, `flatten`, `pad`) mengembalikan `Collection`. `toBase()` sendiri **belum** disetujui (hanya usulan), jadi tidak ditambahkan.
8. j-kompact naik ke 0.14.0 (breaking). Helper j-kompact 0.14.0 yang membuat array baru memakai constructor `this` (Q7), jadi `chunk`, `clone`, `take`, `zip`, ... pada `Collection`/`Models` tetap class yang sama.

## ⚠ Beda dari PHP

- Lewat referensi bertipe `KArray`, `where`/`max`/`min` pada `Collection` bertipe seperti `KArray` v0.10.0 (`where(key, val): T | undefined`, `max(): number`), padahal perilakunya Laravel. `unique`/`except` juga: type-nya cocok, perilakunya beda (Laravel vs v0.10.0 di tempat). Ini harga overload bayangan (tidak sound lewat `KArray`).
- `Collection` adalah daftar: key-nya indeks, dan hasil `filter`/`where`/`except` dinomori ulang dari 0 (Laravel mempertahankan key). Data berkunci berupa `KObject`.
- `sum(..., { needPrecision: true })` mengembalikan string desimal; Laravel tidak punya opsi ini.
- `Models` belum punya `toBase()`.

## Alternatif yang ditolak

- **Semua method Collection tetap di `KArray`** (0011 + j-kompact 0.11.0): mencampur semantik Laravel ke library array yang dipakai Apps Script dan kompact-auto.
- **Menghapus method v0.10.0 dari j-kompact**: memutus kompatibilitas master-library (`unique()`, `max()` dipakai di sana).
- **`@ts-expect-error` untuk override** (Q10 b): butuh empat direktif per method dan membuat `Collection` tidak bisa di-assign ke `KArray`. Nama method lain (c), signature `KArray` dilebarkan (d), dan komposisi (e) juga ditolak (lihat rencana bagian 8).
- **big.js jadi dependency fluent-ts** (Q4 awal): tidak perlu, karena `KArray.sum({ needPrecision: true })` tetap ada di j-kompact.
- **Membuang bentuk murni nilai dari `KArray`** (Q5 awal): diganti Q5b.
- **`Models.map` selalu `Models`** (Q9 awal): diganti Q9b.

## Konsekuensi

- Tes method yang dipindah di-port dari j-kompact 0.13.0 ke `tests/collection.test.ts`; tes `Models` untuk Q8/Q9b di `tests/models.test.ts`; uji type di `tests/types.ts` dan `tests/types-config/*` (penanda `users.unique()` diganti `users.pluck('name')`).
- `bun run typecheck` baru hijau setelah j-kompact naik ke ^0.14.0 di fluent-ts: dengan 0.13.0, method `KArray` yang ditimpa `Collection` memicu TS4114 (butuh `override`). Sampai j-kompact 0.14.0 dirilis, cek type memakai tsconfig scratch yang menunjuk ke worktree j-kompact 0.14.0.
- Tabel per method, call site, dan urutan migrasi ada di [rencana-collection.md](../rencana-collection.md).

## Dampak ke API publik / SemVer

- **fluent-ts:** minor (`0.x`). Ekspor baru `Collection`, `collect`, type `MappedModels`, dan subpath `fluent-ts/array`. Type hasil list menyempit dari `KArray<T>` ke `Collection<T>` (subtype). `Models.unique()`/`except`/`map` berubah perilaku (per primary key; `map` ke non-model jadi `Collection`), jadi tulis di catatan rilis.
- **j-kompact:** 0.14.0 (breaking, naik minor selama `0.x`).
