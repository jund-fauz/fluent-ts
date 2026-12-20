# 0016. Bun adalah runtime first-class

- Tanggal: 2026-12-20
- Status: Diterima, mempertegas [0003](0003-bun-dulu-lewat-connection.md)

## Konteks

Fase 3 memakai fitur yang dukungannya beda per runtime: Temporal (bun punya, Node baru sejak 26) dan decorator standar (bun menjalankannya langsung, type stripping Node belum). Pengguna menetapkan: proyek ini bun first-class support.

## Keputusan

1. Bun adalah runtime **first-class**: semua fitur dirancang, dijalankan, dan dites di bun lebih dulu, dan harus jalan di bun tanpa langkah tambahan.
2. Runtime lain (Node, Deno) **best-effort**: boleh butuh langkah tambahan (kompilasi lewat `tsc` untuk decorator, polyfill Temporal otomatis) atau belum didukung sama sekali (driver database selain `BunDriver`). Setiap batasnya ditulis di README dan catatan keputusan fiturnya.
3. Saat memilih API atau dependency, yang menentukan adalah perilaku di bun. Kecocokan dengan runtime lain jadi pertimbangan kedua, bukan syarat.

## Alternatif yang ditolak

- **Runtime-agnostic sejak awal**: membatasi fitur ke irisan semua runtime (tanpa decorator langsung, tanpa `Bun.sql`).

## Konsekuensi

- Tes otomatis hanya dijalankan di bun.
- Pemakai Node memakai fluent-ts lewat langkah build (`tsc`) dan driver yang belum ada.

## Dampak ke API publik/SemVer

Tidak ada perubahan API; mempertegas batas dukungan.
