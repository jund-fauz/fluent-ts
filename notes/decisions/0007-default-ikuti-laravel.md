# 0007. Perilaku default mengikuti Laravel

- Tanggal: 2026-12-20
- Status: Diterima
- Menggantikan sebagian: [0001](0001-api-statis-tanpa-proxy.md) (operator tak dikenal), [0002](0002-dialect-yang-didukung.md) (nama dialect `postgresql`), [0004](0004-nama-tabel-pluralize.md) (nama tabel default dan isi file `make:model`)

## Konteks

Pengguna menetapkan: **"pokoknya default ikuti Laravel."** Kalau ada pilihan perilaku dan Laravel punya default, default fluent-ts sama dengan Laravel, termasuk yang terasa janggal. Perbedaan hanya boleh kalau JavaScript tidak memungkinkan (ditandai ⚠ di rencana dan dicatat di keputusan).

## Keputusan

Yang sudah diterapkan di fase 0:

1. **Nama kolom snake_case** apa adanya dari database (`user.created_at`), tanpa konversi ke camelCase.
2. **Nama tabel default** dari nama class: `Str::snake(Str::pluralStudly(class))`. Akibatnya `APIKey` jadi `a_p_i_keys` (perilaku asli Laravel), bukan `api_keys` seperti sebelumnya. Nama lain diatur dengan `static table`.
3. **`make:model`** hanya menulis `static table` kalau `--table` beda dari default, seperti stub Laravel.
4. **Nama dialect = nama driver Laravel:** `sqlite`, `mariadb`, `mysql`, `pgsql` (bukan `postgresql`).
5. **SQL huruf kecil** (`select * from "users" where ...`), sama dengan output `toSql()` Laravel.
6. **Nama method Laravel:** `toSql()`, `toRawSql()`, `getBindings()`, `getDriverName()`, `transactionLevel()`, `rollBack()` (B besar), dan seterusnya.
7. **Operator tak dikenal dianggap nilai:** `where('id', 'x', 1)` berarti `id = 'x'`, seperti Laravel. Sebelumnya dilempar error. Tetap aman karena nilainya di-binding; type TypeScript masih menolaknya saat compile.
8. **Operator dibandingkan tanpa peduli huruf besar/kecil**, dan daftar operatornya sama dengan Laravel (ditambah operator per grammar, mis. `@>` di PostgreSQL).
9. **`null` dengan operator selain `=`, `<=>`, `<>`, `!=`** melempar `Illegal operator and value combination.`
10. **PostgreSQL `like`** membandingkan kolom sebagai teks (`"name"::text like ?`), seperti `PostgresGrammar` Laravel.
11. **Atribut yang tidak ada bernilai `null`**, bukan `undefined`.
12. **Pesan error** memakai teks Laravel: `Database connection [x] not configured.`, `QueryException` dengan `(Connection: x, SQL: ...)` dan nilai binding disisipkan.

Tambahan khusus JS yang tidak ada di Laravel: nilai `undefined` di `where` melempar error, karena tidak punya padanan di PHP.

## Alternatif yang ditolak

- **Memperbaiki keanehan Laravel** (mis. `APIKey` jadi `api_keys`). Membuat perilaku beda dari dokumentasi Laravel yang jadi patokan pemakai.

## Konsekuensi

- Setiap fitur baru dicek ke dokumentasi atau kode sumber Laravel untuk nama, argumen, default, dan pesan error.
- Keanehan Laravel yang ikut terbawa dicatat di dokumentasi padanan (fase 9).

## Tambahan (2026-12-20, setelah review pengguna)

Type `where` disesuaikan dengan aturan nomor 7: argumen kedua bernama **`operatorOrValue`** (di `QueryBuilder` dan Eloquent `Builder`), supaya jelas bahwa isinya bisa operator atau nilai.

- Dua argumen: `operatorOrValue` adalah nilai, bertipe kolomnya (`where('id', 1)`).
- Tiga argumen: `operatorOrValue` boleh `Operator` atau nilai bertipe kolom. Kalau bukan operator, argumen ketiga diabaikan (`where('name', 'Jundi', 'ignored')` berarti `name = 'Jundi'`), tapi tetap harus bertipe kolom.
- TypeScript tetap menolak nilai yang bukan operator dan bukan tipe kolomnya (`where('id', 'nope', 1)`), dan operator sebagai nilai di bentuk dua argumen (`where('id', '>')`).

## Dampak ke API publik

Belum dirilis. Setelah rilis, mengubah default agar sama dengan Laravel dihitung sebagai perubahan perilaku: minor (selama `0.x`), dan ditulis di catatan rilis.
