# 0019: Path JSON memakai `.`, bukan `->`

Tanggal: 2026-12-20. Status: diterima. Menggantikan sintaks path di [0017](0017-cast-accessor-serialisasi-fase-3.md).

## Konteks

0017 mengikuti Laravel: `setAttribute('options->theme', v)` dan `fill({ 'options->theme': v })`. Pengguna minta `->` diganti `.` supaya sesuai sintaks JS (`options.theme`), lalu menegaskan: "tidak ada yang pakai '->'", "ganti semua jadi '.'". Jadi model **dan** query builder.

## Keputusan

- Di model (`setAttribute`, `fill`, `forceFill`, `model['options.theme'] = v`), key yang mengandung `.` adalah path di dalam kolom JSON: kolomnya bagian sebelum `.` pertama, sisanya path `Arr::set`. Contoh: `options.theme.dark`.
- `->` tidak lagi dikenali di model: `setAttribute('options->theme', v)` menulis atribut bernama `options->theme`.
- Mass assignment:
  - Laravel menolak key ber-`.` saat `fillable` kosong, karena di sana `.` berarti kolom berkualifikasi (`users.is_admin`). Di fluent-ts `.` adalah padanan `->`, dan Laravel mengizinkan `->`, jadi penolakan itu dihapus.
  - `isGuarded` juga menjaga path lewat kolomnya (`secret.admin` ter-guard kalau `secret` ter-guard). Di Laravel ini dilakukan oleh cek skema (`isGuardableColumn`), yang tidak dibuat di fluent-ts.
- Query builder juga memakai `.` (`where('meta.lang', 'en')`, `whereJsonContains('meta.tags', ...)`). Di SQL `.` juga berarti `tabel.kolom`, jadi grammar membedakannya lewat tabel query (`src/Query/Grammars/scope.ts`):
  - kalau segmen depan adalah nama tabel atau alias di `from`/`join` query itu atau query luarnya (subquery berkorelasi), segmen itu kualifikasi: `users.meta.lang` = kolom `users.meta`, path `lang`; `main.users.id` juga dikenali;
  - kalau bukan, segmen pertama adalah kolom dan sisanya path: `meta.lang`;
  - nama yang berakhir `*` (`users.*`) dan nama di luar query (nama tabel) tidak pernah jadi path.
- `->` tidak dikenali di mana pun.
- Update ke path JSON (`update({ 'meta.lang': x })`, Laravel `json_set`) belum didukung dan melempar error yang jelas.

## Alternatif yang ditolak

- Menerima `.` dan `->` sekaligus: dua cara untuk hal yang sama, padahal pengguna minta diganti.
- Tetap `->` di query builder: ditolak pengguna ("ganti semua jadi '.'").
- Membedakan lewat cast model: query builder tidak tahu model.

## Konsekuensi

- ⚠ Kolom yang namanya sama dengan tabel/alias di query yang sama jadi ambigu (`from('meta')` + `where('meta.lang')` dibaca `meta`.`lang`). Tulis lengkap: `meta.meta.lang`.
- Tabel dari `fromRaw`/subquery tanpa alias tidak dikenali sebagai kualifikasi.
- Atribut yang namanya mengandung `.` tidak bisa diisi lewat `setAttribute`; isi lewat `setRawAttributes`. Hasil query tetap masuk lewat `setRawAttributes`, jadi tidak terpengaruh.
- Tes pembanding Laravel memakai `meta.a` di sisi fluent-ts dan `meta->a` di sisi PHP; hasilnya tetap sama.

## Dampak ke API publik / SemVer

- Berubah sebelum rilis pertama (masih 0.x, belum dirilis), jadi tidak ada pengguna yang terdampak.
- Kalau sudah dirilis, ini termasuk perubahan yang merusak kompatibilitas: di 0.x berarti naik minor, dengan catatan jelas di catatan rilis.
