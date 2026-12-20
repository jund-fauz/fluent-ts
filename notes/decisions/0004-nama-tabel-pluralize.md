# 0004. Nama tabel otomatis lewat `@boringnode/pluralize` 0.1.*

- Tanggal: 2026-12-20
- Status: Diterima, sebagian digantikan oleh [0007](0007-default-ikuti-laravel.md)

## Konteks

`fluent make:model <Name>` membuat nama tabel snake_case jamak seperti Laravel. Aturan jamak buatan sendiri salah untuk kata tak beraturan (`Person` jadi `persons`).

## Keputusan

1. Pakai `@boringnode/pluralize`, port TypeScript dari Doctrine Inflector (yang dipakai Laravel). Versi dikunci `0.1.*` atas permintaan pengguna. Lolos cek `foster`.
2. Hanya kata terakhir yang dijamakkan (`UserData` jadi `user_data`, bukan `user_datas`).
3. `--table` tetap ada untuk nama tabel non-Inggris (`make:model Siswa --table siswa`).

## Alternatif yang ditolak

- **`pluralize`.** Paling populer, tapi rilis terakhir 2019 dan bukan aturan Doctrine.
- **`inflection`.** Fitur lebih luas dari yang dibutuhkan.

## Konsekuensi

- Paketnya muda dan penggunanya sedikit. Risikonya kecil karena hanya dipakai saat generate file, dan hasilnya terlihat langsung.

## Dampak ke API publik

Hanya mengubah nama tabel default dari `make:model` (file yang sudah dibuat tidak berubah): minor kalau perilaku default berubah.
