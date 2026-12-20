# fluent-ts

Query builder dan model ala Laravel Eloquent untuk TypeScript. **Bun first-class support** (permintaan pengguna 2026-12-20, [0016](notes/decisions/0016-bun-first-class.md)): semua fitur dirancang dan dites di bun dulu dan harus jalan di bun tanpa langkah tambahan (`BunDriver`, `Bun.sql`). Runtime lain best-effort lewat interface `Driver`, batasnya ditulis di README.

## Perintah

- Tes: `bun test` (tes database asli butuh `.env.test.local`, lihat `.env.example`)
- Cek type: `bun run typecheck`. Isinya `tsc` untuk tsconfig utama (termasuk `tests/types.ts`, yang tidak dijalankan `bun test`) dan untuk `tests/types-config/tsconfig.{plain,mixed}.json`: fixture `FluentConfig` per mode, dikecualikan dari tsconfig utama karena augmentation berlaku ke seluruh program ([0014](notes/decisions/0014-fluentconfig-module-augmentation.md))
- CLI: `bun fluent make:model <Name>`, `bun fluent config:types --plain|--mixed`

## 📝 Notes (WAJIB)

**Baca `notes/gotchas.md` sebelum mulai kerja.** Setiap kali sesuatu gagal dengan cara yang tidak jelas atau butuh beberapa kali coba, catat di sana (gejala, sebab, cara yang benar).

Catat setiap keputusan, temuan, dan catatan kerja di `notes/` (lihat `notes/README.md`):
- Keputusan desain di `notes/decisions/NNNN-judul-singkat.md` (konteks, keputusan, alternatif yang ditolak, konsekuensi, **dampak ke API publik/SemVer**). Jangan menulis ulang keputusan lama; buat yang baru yang menggantikannya.
- Kerja harian, hasil tes, masalah, dan langkah berikutnya di `notes/journal/YYYY-MM-DD.md`.
- Perbarui indeks di `notes/README.md` setiap menambah file.
- Default selalu mengikuti Laravel ([0007](notes/decisions/0007-default-ikuti-laravel.md)); beda hanya kalau JS tidak memungkinkan, dan dicatat.
- Perilaku Laravel yang perlu dipastikan diuji di Laravel asli **di GitHub Codespace** (PHP + Composer + Laravel), lihat `tests/fixtures/README.md`. Hasilnya jadi nilai harapan tetap di tes; Codespace dihentikan setelah dipakai ([0018](notes/decisions/0018-uji-banding-laravel-asli.md)).
- **Jangan memasang atau build apa pun di laptop pengguna** (Composer, paket PHP, toolchain, build besar), termasuk di scratchpad, supaya storage tidak penuh. Pakai Codespace. Dependency proyek yang sudah disetujui (`bun add`) tetap boleh (aturan pengguna 2026-12-20).
- Batas dukungan (dialect, runtime) ditulis eksplisit, termasuk yang belum didukung. Contoh: MySQL belum didukung resmi, koneksinya memakai driver MariaDB ([0002](notes/decisions/0002-dialect-yang-didukung.md)).

## Git

- Pesan commit **tanpa** baris `Co-Authored-By` atau atribusi Claude lainnya (permintaan pengguna 2026-12-20).
- Pesan commit mengikuti [Conventional Commits](https://www.conventionalcommits.org/): `feat(scope): ...` untuk fitur baru, `fix(...)` perbaikan bug, `docs(...)` dokumentasi dan catatan, `refactor(...)`, `test(...)`, `chore(...)` (dependency, konfigurasi) (permintaan pengguna 2026-12-20).
