# 0013. Type hasil list/berkunci memasukkan versi plain

- Tanggal: 2026-12-20
- Status: Diterima, menggantikan poin "type TypeScript tetap `KArray`/`KObject`" di [0011](0011-collection-karray.md)
- Digantikan oleh [0014](0014-fluentconfig-module-augmentation.md)

## Konteks

Di [0011](0011-collection-karray.md), `returnPlainObject` mengubah nilai hasil menjadi array/objek biasa, tetapi type-nya tetap `KArray`/`KObject`. Akibatnya type berbohong: method KArray lolos `tsc` lalu gagal saat runtime. Pengguna minta type-nya ditambah, mengikuti `values()` di `DS-Request Builder.ts` (kompact-auto), yang menuliskan semua bentuk hasil sebagai union (`KArray<T>|KArray<T[]>|KObject<KArray<T>>`).

## Keputusan

1. Dua type baru di `Query/Builder.ts`, diekspor dari `fluent-ts`:
   - `CollectionResult<T> = KArray<T> | T[]` untuk hasil list (`get`, `all`, `find([...])`, `findMany`, `findOrFail([...])`, `hydrate`, `getModels`, `pluck(kolom)`).
   - `KeyedResult<T> = KObject<T> | Record<string, T>` untuk hasil berkunci (`pluck(kolom, kunci)`).
2. Method bawaan array (`map`, `filter`, `length`, spread) langsung bisa dipakai di `CollectionResult`. Method khusus KArray/KObject butuh narrowing: `instanceof KArray` / `instanceof KObject`, atau `.asKArray()` (patch j-kompact di `Array.prototype`, yang juga mengubah array biasa).

## Alternatif yang ditolak

- **Type ikut opsi lewat generic** (`options({ returnPlainObject: true })` mengubah type builder). Builder Eloquent memakai `this` polimorfik, yang tidak bisa diberi parameter type baru; `options()` akan kehilangan method Eloquent. Opsi per koneksi juga baru diketahui saat runtime.
- **Konfigurasi global lewat module augmentation** (`declare module "fluent-ts" { interface Config { returnPlainObject: true } }`). Tidak bisa membedakan koneksi; bisa dipertimbangkan lagi kalau ada kebutuhan.
- **Membiarkan type `KArray`** (0011). Type tidak sesuai nilai.

## Konsekuensi

- Type sekarang jujur, tetapi kode yang memakai method KArray/KObject harus narrowing dulu, juga saat `returnPlainObject` tidak dipakai.
- Contoh di `tests/types.ts` (`resultTypes`).

## Dampak ke API publik/SemVer

Minor (`0.x`): type kembalian melebar. Kode yang memanggil method khusus KArray/KObject tanpa narrowing tidak lolos `tsc` lagi; perilaku runtime tidak berubah.
