# 0001. `User.where()` dan `User.query()` lewat method static, tanpa Proxy

- Tanggal: 2026-12-20
- Status: Diterima, sebagian digantikan oleh [0007](0007-default-ikuti-laravel.md)

## Konteks

Versi awal `Builder` dibungkus `Proxy` supaya method instance bisa dipanggil seperti static (meniru `__callStatic` Laravel). TypeScript tidak mengenali panggilan itu (`Builder.where` error tanpa cast, autocomplete hilang), dan `new target()` di trap membuat `Builder`, bukan subclass model, jadi nama tabel hilang.

## Keputusan

1. `Model` dan `Builder` dipisah. `Builder.where()` (instance) memegang logika dan me-return `this` untuk chaining.
2. `Model` punya method static yang hanya meneruskan ke builder baru: `query()`, `where()`, `all()`. Method lain (`orderBy`, `limit`, ...) dipakai lewat chain atau `query()`.
3. Kolom dan tipe nilai dicek dari properti model (`WhereArgs<T>`); kolom ditulis dengan `declare` supaya class field tidak mengisi `undefined`.
4. Operator juga dicek saat runtime, karena masuk ke SQL apa adanya.

## Alternatif yang ditolak

- **Proxy seperti `__callStatic`.** Tidak ada dukungan type, dan konteks subclass hilang.
- **Satu class untuk model dan builder.** Instance hasil query ikut membawa `where()`, `wheres`, dan state query.

## Konsekuensi

- Setiap method yang ingin dipanggil langsung dari model butuh satu delegasi static.

## Dampak ke API publik

API awal library (belum dirilis). Menambah delegasi static baru: minor.
