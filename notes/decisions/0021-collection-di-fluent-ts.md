# 0021. `Collection` milik fluent-ts di antara `KArray` dan `Models`

- Tanggal: 2026-12-23
- Status: **Draf**. Lapisan dan aturan pemindahan adalah keputusan pengguna (2026-12-23); nama baru dan sejumlah detail masih menunggu jawaban di [rencana-collection.md](../rencana-collection.md) bagian 8. Kalau diterima, keputusan ini menggantikan [0011](0011-collection-karray.md) (status 0011 diubah jadi "Digantikan oleh 0021").

## Konteks

Di [0011](0011-collection-karray.md), list hasil query adalah `KArray`, dan method Collection Laravel ditambahkan ke `KArray`/`KObject` di j-kompact 0.11.0. j-kompact juga dipakai untuk Apps Script dan kompact-auto, dengan aturan "ikuti master-library". Akibatnya, method berbasis field dan semantik Laravel (`where` yang mengembalikan semua item, `unique(field)`, `sum` dengan `needPrecision`) ikut masuk ke library yang seharusnya hanya mengurus array.

## Keputusan

1. Lapisannya `KArray` (j-kompact) → `Collection` (fluent-ts, `src/Support/Collection.ts`, padanan `Illuminate\Support\Collection`) → `Models` (padanan `Eloquent\Collection`, sekarang `extends Collection`).
2. `get()`, `pluck()`, cast `collection`/`AsCollection`/`AsEncryptedCollection`, dan `collect()` mengembalikan `Collection`. Query model mengembalikan `Models`. `CollectionResult<T>` menjadi `T[]` / `Collection<T>` / `Collection<T> | T[]` menurut `FluentConfig` ([0014](0014-fluentconfig-module-augmentation.md)).
3. Method berbasis field (atau field-atau-callback) keluar dari `KArray`/`KObject` dan pindah ke fluent-ts:
   - Method yang sudah ada di j-kompact v0.10.0 (`where`, `filter`, `unique`, `sum`, `max`, `min`) **tetap** di `KArray`, dengan bentuk dan perilaku v0.10.0. Versi Laravel-nya ada di `Collection`.
   - Method baru 0.11.0+ yang berbasis field dihapus dari j-kompact (semua bentuknya) dan dipindah utuh ke `Collection`.
   - `except(key, val)` `KArray` tidak berubah; `except` Laravel ada di `Collection`.
4. j-kompact naik ke 0.14.0 (breaking). big.js keluar dari j-kompact, bersama `needPrecision`.
5. Override yang bentrok signature diselesaikan dengan overload (1–2 signature + satu implementasi), ditambah overload "bayangan" berbentuk signature `KArray` untuk `where`/`max`/`min` (lolos `tsc`, lihat rencana bagian 4a). Penekan cek type hanya boleh dengan persetujuan pengguna.
6. Data berkunci: di fase pertama tetap `KObject`. Usulan koleksi berkunci (`KeyedCollection`) menunggu keputusan.

## ⚠ Beda dari PHP

- Lewat referensi bertipe `KArray`, `where`/`unique`/`except` pada `Collection` bertipe seperti `KArray` v0.10.0, padahal perilakunya Laravel.
- Data berkunci bukan `Collection` (lihat butir 6).

## Alternatif yang ditolak

- **Semua method Collection tetap di `KArray`** (0011 + j-kompact 0.11.0): mencampur semantik Laravel ke library array yang dipakai Apps Script dan kompact-auto.
- **Menghapus method v0.10.0 dari j-kompact**: memutus kompatibilitas master-library (`unique()`, `max()` dipakai di sana).

## Konsekuensi

Lihat [rencana-collection.md](../rencana-collection.md) untuk tabel per method, call site, dan urutan migrasi.

## Dampak ke API publik / SemVer

- **fluent-ts:** minor (`0.x`). Ekspor baru `Collection`. Type hasil list menyempit dari `KArray<T>` ke `Collection<T>` (subtype). Kode yang memakai method `KArray` 0.11–0.13 berbasis field tetap jalan lewat `Collection`.
- **j-kompact:** 0.14.0 (breaking, naik minor selama `0.x`).
