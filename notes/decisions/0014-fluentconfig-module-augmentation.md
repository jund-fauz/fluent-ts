# 0014. Type hasil mengikuti `FluentConfig` (module augmentation)

- Tanggal: 2026-12-20
- Status: Diterima, menggantikan [0013](0013-type-hasil-union-plain.md)

## Konteks

Di [0013](0013-type-hasil-union-plain.md), hasil list bertipe `KArray<T> | T[]` untuk semua pemakai. Pemakai yang tidak pernah menyalakan `returnPlainObject` jadi harus narrowing (`instanceof KArray`) sebelum memakai method KArray, padahal nilainya selalu `KArray`. TypeScript tidak bisa membaca opsi runtime `addConnection`, dan builder Eloquent tidak bisa diberi generic per query (`this` polimorfik), jadi informasinya harus datang dari deklarasi type yang ditulis aplikasi.

## Keputusan

1. `interface FluentConfig {}` diekspor dari `fluent-ts`. Aplikasi menambah isinya lewat module augmentation:
   ```ts
   import "fluent-ts"
   declare module "fluent-ts" {
       interface FluentConfig { returnPlainObject: true }
   }
   ```
2. `CollectionResult<T>` dan `KeyedResult<T>` menjadi type kondisional:
   - tidak dideklarasikan (default, ikut Laravel): `KArray<T>` / `KObject<T>`, tanpa narrowing;
   - `true` (semua koneksi plain): `T[]` / `Record<string, T>`;
   - `boolean` (hanya sebagian koneksi atau query): union seperti 0013, perlu narrowing.
3. Perintah CLI `fluent config:types --plain|--mixed [--path src/fluent.d.ts] [--force]` menulis file deklarasinya. Pemakai menjalankannya sendiri.
4. Fixture type per mode di `tests/types-config/` dengan tsconfig sendiri (`tsconfig.plain.json`, `tsconfig.mixed.json`), dikecualikan dari tsconfig utama karena augmentation berlaku untuk seluruh program.

## Alternatif yang ditolak

- **Union untuk semua** (0013). Pemakai default terbebani narrowing.
- **Postinstall script yang menulis deklarasi.** Bun dan pnpm 10 tidak menjalankan script dependency tanpa izin (`trustedDependencies`), setelan `returnPlainObject` belum ada saat install dan script tidak bisa bertanya, dan install script ditandai alat audit (Socket, Foster).
- **Generic per query/koneksi.** Lihat 0013: `this` polimorfik tidak bisa diberi parameter type baru.

## Konsekuensi

- Deklarasi dan opsi runtime harus disamakan oleh pemakai. Kalau `returnPlainObject: true` dipakai tanpa deklarasi, type mengaku `KArray` padahal nilainya array biasa (kondisi 0011). README memberi peringatan.
- Satu deklarasi berlaku untuk seluruh aplikasi; beda per koneksi hanya bisa lewat `boolean` (union).
- Cek type sekarang tiga perintah (lihat CLAUDE.md, `bun run typecheck`).

## Dampak ke API publik/SemVer

Minor (`0.x`): ekspor baru `FluentConfig` dan perintah `config:types`. Untuk pemakai default, type kembali menyempit ke `KArray`/`KObject` (narrowing dari 0013 tetap valid, hanya tidak perlu lagi). Pemakai `returnPlainObject` perlu menambah deklarasi supaya type-nya plain. Perilaku runtime tidak berubah.
