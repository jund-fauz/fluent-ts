# Berkontribusi ke fluent-ts

[English](CONTRIBUTING.md)

Terima kasih sudah membantu fluent-ts. Laporan bug, ide fitur, dan pull request semuanya diterima.

## Melaporkan bug

Laporan bug yang baik membuat orang lain bisa melihat masalahnya tanpa menebak. Sertakan:

- kode terkecil yang memunculkan bug, termasuk model dan query-nya;
- hasil yang diharapkan dan yang terjadi (pesan error lengkap, atau SQL dari `toSql()`);
- database (SQLite, MariaDB, MySQL, atau PostgreSQL) beserta versinya;
- runtime beserta versinya (bun, Node.js, atau Deno), dan versi fluent-ts.

Kalau bug-nya berupa perbedaan dari Laravel, tulis apa yang dilakukan Eloquent untuk kode yang sama. Cari dulu
di [issue yang sudah ada](https://github.com/jund-fauz/fluent-ts/issues); kalau sudah dilaporkan, tambahkan
detailmu di sana.

## Mengusulkan fitur

Mulai dari masalah yang ingin diselesaikan, lalu tunjukkan kode yang ingin kamu tulis. fluent-ts mengikuti
Eloquent, jadi link ke dokumentasi Laravel untuk fitur itu sangat membantu.

## Pull request

**Buka issue dulu untuk apa pun yang menambah atau mengubah API publik**: method, opsi, class, atau default
baru. Setiap nama publik disetujui maintainer, jadi menyepakati nama sebelum menulis kode menghindarkanmu dari
menulis ulang. Perbaikan bug, tes, dan dokumentasi boleh langsung jadi pull request.

### Persiapan

Butuh [bun](https://bun.sh). Dites di bun 1.4.

```bash
bun install
bun test             # tes SQLite jalan tanpa persiapan
bun run typecheck    # tsc untuk proyek utama dan fixture FluentConfig
```

Tes MariaDB, MySQL, dan PostgreSQL dilewati sampai kamu menyalin `.env.example` ke `.env.test.local`
(diabaikan git) dan mengisi URL koneksinya. Database hosted gratisan sudah cukup. Jangan pernah meng-commit
file itu atau menempelkan URL-nya di issue.

### Aturan kode

- **Berperilaku seperti Laravel.** Nama method, argumen, default, dan hasil mengikuti Eloquent
  ([keputusan 0007](notes/decisions/0007-default-ikuti-laravel.md)). Boleh beda hanya kalau JavaScript tidak
  memungkinkan, dan perbedaannya ditulis di kedua README di bagian "Beda dari Laravel".
- **Jangan menimpa bawaan JavaScript** (misalnya method `Array.prototype` di `KArray`) dengan arti lain.
- **Bun dulu.** Setiap fitur harus jalan di bun tanpa langkah tambahan. Runtime lain best-effort lewat
  interface `Driver`.
- **Selalu async** di tempat query berjalan: kembalikan `Promise`, jangan memblokir.
- TypeScript tetap strict. Tidak ada `any` di type publik kecuali type-nya memang tidak bisa ditulis.

### Tes

- Setiap perubahan disertai tes. Perilaku database minimal dites di SQLite; kalau bergantung pada dialect,
  tambahkan kasus MariaDB/PostgreSQL juga (dilewati kalau URL-nya tidak diisi).
- Perilaku tingkat type ditaruh di `tests/types.ts`, yang dicek oleh `bun run typecheck`.
- Kalau perlu tahu perilaku Laravel yang sebenarnya, jangan menebak. Nilai harapan dari Laravel asli ada di
  [tests/fixtures](tests/fixtures/README.md) dan dibuat di GitHub Codespace, tidak di mesinmu sendiri.

### Dokumentasi dan catatan

- `README.md` dan `README.id.md` diubah bersamaan. Kalau tidak bisa menulis bahasa Indonesia, tulis bagian
  bahasa Inggrisnya saja dan sebutkan di pull request.
- Keputusan desain dicatat sebagai file baru di `notes/decisions/` (konteks, keputusan, alternatif yang
  ditolak, konsekuensi, dampak ke API publik), dalam bahasa Inggris atau Indonesia. Jangan menulis ulang
  keputusan lama; buat yang baru yang menggantikannya.

### Commit dan pull request

- Pesan commit mengikuti [Conventional Commits](https://www.conventionalcommits.org/): `feat(query): ...`,
  `fix(model): ...`, `docs(...)`, `test(...)`, `refactor(...)`, `chore(...)`.
- Buat branch dari `main`, satu topik per pull request, dan jelaskan apa yang berubah dan kenapa. Tautkan issue
  yang ditutupnya.
- Sebelum membukanya, `bun test` dan `bun run typecheck` harus lolos.

## Celah keamanan

Jangan laporkan celah keamanan di issue publik. Pakai **Report a vulnerability** di
[tab Security](https://github.com/jund-fauz/fluent-ts/security) repo ini.

## Lisensi

Dengan berkontribusi, kamu setuju kontribusimu berlisensi [MIT](LICENSE).
