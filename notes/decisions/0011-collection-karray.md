# 0011. Collection adalah `KArray`, hasil berkunci `KObject`

- Tanggal: 2026-12-20
- Status: Digantikan oleh [0021](0021-collection-di-fluent-ts.md) (sebelumnya: diterima, keputusan pengguna)

## Konteks

Laravel mengembalikan `Collection` dari `get()`, `all()`, `pluck()`, `findMany()`, dan sejenisnya. Rencana fase 4 menyiapkan Collection buatan sendiri (turunan `Array` atau class sendiri). Pengguna memutuskan memakai library miliknya, `@jund-fauz/j-kompact` (JSR), untuk mengelola data.

## Keputusan

1. **Semua yang di Laravel mengembalikan Collection (daftar) mengembalikan `KArray`**: `get`, `all`, `find([...])`, `findMany`, `findOrFail([...])`, `hydrate`, `pluck(kolom)`, dan juga callback `chunk`/`each` (lewat `get`). `KArray` turunan `Array`, jadi `for...of`, spread, `map`, `length`, dan `toEqual` dengan array biasa tetap jalan.
2. **Hasil berkunci (Collection dengan key di Laravel) mengembalikan `KObject`**: `pluck(kolom, kunci)`.
3. **Satu baris query tetap objek biasa**, padanan `stdClass` Laravel (bukan Collection). Model tetap model.
4. **Opsi `returnPlainObject`** mengembalikan array dan objek biasa sebagai ganti `KArray`/`KObject`. Diatur per koneksi (`DB.addConnection(driver, name, { returnPlainObject: true })`) dan bisa ditimpa per query (`query.options({ returnPlainObject: false })`). Default `false`.
5. **j-kompact 0.7.0 menambah `KObject.toJSON()`** (dirilis untuk keputusan ini), supaya `JSON.stringify` dari hasil `pluck` berkunci menulis isinya, bukan field internal `KObject`.

### ⚠ Beda dari PHP

- **Method `KArray` yang namanya sama dengan Collection Laravel bekerja dengan caranya sendiri**, karena `KArray` adalah array, bukan Collection berkunci. Contoh: `where(key, value)` mengembalikan item pertama yang cocok (bukan Collection), `sort()` tanpa argumen mengurutkan angka secara numerik dan string dengan `localeCompare` (bukan urutan bawaan JS), `cut()` berbasis indeks 1. Lihat README j-kompact.
- **Dengan `returnPlainObject`, type TypeScript tetap `KArray`/`KObject`**, padahal nilainya array/objek biasa. Pakai hanya method bawaan JS, atau cast ke `T[]`. (Diganti [0013](0013-type-hasil-union-plain.md): type sekarang union dengan versi plain.)
- **Kolom yang namanya sama dengan member `KObject`** (`keys`, `values`, `entries`, `map`, `get`, `set`, `delete`, `object`, ...) tidak muncul sebagai properti di hasil `pluck` berkunci; baca lewat `result.object[key]` atau `result.get(key)`.
- **Mengimpor j-kompact menambah method ke `Array.prototype`** (`asKArray`, `lazyFlat`, `delete`) di aplikasi pemakai fluent-ts.

## Alternatif yang ditolak

- **Collection buatan sendiri yang meniru Laravel** (rencana fase 4 semula): pengguna memilih j-kompact supaya pengelolaan data memakai sintaks yang sama di proyek-proyeknya.
- **Objek baris sebagai `KObject`**: Laravel mengembalikan baris sebagai `stdClass`, bukan Collection.

## Konsekuensi

- `@jund-fauz/j-kompact` jadi dependency runtime (`^0.7.0`, lewat `npm:@jsr/...`).
- Fase 4 tidak membuat class Collection; yang tersisa adalah method khusus koleksi model (`modelKeys`, `load`, `fresh`, `toQuery`, ...), yang perlu diputuskan tempatnya (helper, atau turunan `KArray`).

## Dampak ke API publik / SemVer

Minor (`0.x`): type kembalian berubah dari `T[]`/`Record` ke `KArray<T>`/`KObject`. Kode yang memakai method array bawaan tetap jalan, kecuali yang bergantung pada `sort()` tanpa argumen atau `toEqual` dengan objek biasa untuk `pluck` berkunci.
