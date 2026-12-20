# 0008. Atribut model lewat Proxy per instance

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Eloquent menyimpan kolom di `$attributes` dan membacanya lewat `__get`/`__set`, supaya bisa melacak perubahan (`isDirty`), menerapkan cast, dan menjalankan accessor/mutator. JavaScript tidak punya `__get`. Pilihan: `Proxy` per instance, atau getter/setter di prototype yang dibuat dari daftar kolom. Pengguna memilih Proxy.

## Keputusan

1. Konstruktor `Model` mengembalikan `new Proxy(this, ...)`. Properti yang ada di objek atau prototype-nya (method, `attributes`, `original`, `exists`) dibaca biasa; nama lain dibaca/ditulis lewat `getAttribute`/`setAttribute`.
2. Atribut disimpan di `attributes`, nilai dari database di `original`. Sudah ada: `getAttribute`, `setAttribute`, `getAttributes`, `setRawAttributes`, `getOriginal`, `syncOriginal`, `getDirty`, `isDirty`, `isClean`, `newFromBuilder`, `exists`.
3. Kolom dideklarasikan dengan `declare` (`declare name: string`) supaya ada type tanpa membuat class field.
4. Field internal memakai properti biasa, bukan `#private`: method dipanggil dengan `this` = Proxy, dan field `#private` tidak bisa dibaca lewat Proxy.

## Alternatif yang ditolak

- **Getter/setter di prototype.** Butuh daftar kolom saat runtime (`declare` tidak ada saat runtime), jadi kolom harus ditulis dua kali.
- **`Object.assign` ke instance** (cara sebelumnya). Tidak bisa melacak perubahan atau menerapkan cast.

## Konsekuensi

- **⚠ Class field menimpa atribut.** `name: string` tanpa `declare` (atau `name = ''`) membuat properti sendiri bernilai `undefined`/`''` di setiap instance, dan atribut dari database tidak terbaca. Template `make:model` memakai `declare`.
- Kolom yang namanya sama dengan method atau field model (`exists`, `attributes`, `save`, ...) harus dibaca dengan `getAttribute('...')`, sama seperti di Laravel.
- `console.log(user)` menampilkan objek dalam, termasuk `attributes`; `toJSON`/`toArray` dibuat di fase 3.
- Sedikit lebih lambat daripada properti biasa.

## Dampak ke API publik

Belum dirilis. Menambah method atribut: minor.
