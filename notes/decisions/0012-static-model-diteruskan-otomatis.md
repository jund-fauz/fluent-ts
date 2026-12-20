# 0012. Method statis model diteruskan otomatis

- Tanggal: 2026-12-20
- Status: Diterima, menggantikan poin 3 di [0010](0010-model-inti-fase-2.md)

## Konteks

Di [0010](0010-model-inti-fase-2.md), sekitar 80 method statis (`User.orderBy`, `User.paginate`, ...) ditulis satu per satu, dan method lain harus lewat `User.query()`. Laravel meneruskan **semua** method lewat `__callStatic`. Pengguna menanyakan apakah bisa lebih ringkas.

## Keputusan

1. **Saat runtime**, semua method publik `Eloquent\Builder` dan `Query\Builder` dipasang sebagai method statis di `Model` (`User.x(...args)` = `User.query().x(...args)`), kecuali nama yang sudah dimiliki `Model` sendiri (statis atau instance). Daftarnya dibaca dari prototype, jadi method builder baru langsung ikut.
2. **Type-nya dari satu mapped type, `ForwardedStatics`**: untuk setiap method builder, `<T extends Model>(this: ModelStatic<T>, ...args: argumen Builder<T>) => hasil Builder<T>`. Argumen `where` tetap dicek per kolom model dan hasilnya tetap model.
3. **Yang tetap ditulis tangan** hanya method yang overload atau type parameter-nya akan hilang lewat mapped type: `find`, `findOrFail`, `pluck`, `findOr`, `firstOr`, `when`, `unless`, plus `query`, `on`, `all`, `destroy`.
4. `Model` diekspor sebagai `const Model = BaseModel as typeof BaseModel & ForwardedStatics` dan `type Model = BaseModel`. Pemakai tetap menulis `class User extends Model`.

### ⚠ Beda dari PHP

- Laravel memanggil method **instance** dulu kalau namanya ada (`User::delete()` memanggil `delete()` model kosong). Di sini nama yang dimiliki model tidak diteruskan sama sekali, jadi `User.delete()`, `User.update()`, `User.increment()` tidak ada sebagai statis; pakai `User.query().delete()`.
- Method `protected` builder ikut terpasang saat runtime, tapi tidak terlihat di type.

## Alternatif yang ditolak

- **Menulis setiap statis** (0010): sekitar 400 baris yang harus diperbarui setiap builder berubah.
- **`Proxy` di class `Model`**: ditolak sejak [0001](0001-api-statis-tanpa-proxy.md).
- **`class User extends Model<User>`** supaya type statis tahu modelnya: TypeScript menolak class yang menyebut dirinya sendiri di ekspresi `extends`, dan class statis tidak bisa memakai type parameter class.

## Konsekuensi

- `Model.ts` berkurang sekitar 300 baris; semua method builder bisa dipanggil dari model.
- Overload yang tidak ditulis tangan hanya memakai signature terakhirnya di versi statis (di builder tetap lengkap).

## Dampak ke API publik / SemVer

Minor (`0.x`): method statis bertambah (semua method builder). `Model` sekarang berupa `const` + `type` dengan nama sama; `class X extends Model`, `instanceof Model`, dan `T extends Model` tetap jalan.
