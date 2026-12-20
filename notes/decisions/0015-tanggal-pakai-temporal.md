# 0015. Tanggal memakai Temporal, polyfill `temporal-polyfill` sebagai cadangan

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Cast tanggal fase 3 (`date`, `datetime`, `immutable_datetime`, `timestamp`) butuh padanan Carbon. Pilihan yang dibandingkan: Temporal, `Date` bawaan, `KDate` j-kompact, dan library seperti dayjs. Temporal mencapai Stage 4 di TC39 (Maret 2026), ada di bun 1.4.5 dan Node 26 tanpa flag, dan type-nya ada di TS 7 sebagai `esnext.temporal` (belum ada lib `es2026`).

## Keputusan

1. Tanggal memakai **Temporal** (keputusan pengguna).
2. Kalau runtime tidak punya `Temporal` (misalnya Node sebelum 26), fluent-ts memakai **`temporal-polyfill`** (FullCalendar, `^1.0.9`, dicek Foster; dipilih pengguna daripada `@js-temporal/polyfill` 0.5). Entry point `temporal-polyfill/implementation` dimuat dengan dynamic import hanya saat dibutuhkan.
3. Satu pintu: `src/Support/Temporal.ts` mengekspor `temporal` (bawaan atau polyfill). Kode fluent-ts memakai nilai ini saat runtime; namespace global `Temporal` hanya untuk type. Polyfill **tidak** dipasang ke `globalThis`.
4. `src/Support/TemporalPolyfill.ts` adalah tempat menyesuaikan polyfill: kalau perilakunya berbeda dari Temporal bawaan, class-nya di-extend di sana.
5. `tests/temporal.test.ts` menjalankan skenario yang sama (parse nilai database, format, aritmetika gaya Carbon, zona waktu dan DST, Duration, konversi, error) di Temporal bawaan dan polyfill, dan hasilnya harus sama. Saat dibuat: 51 skenario, semuanya sama, belum ada penyesuaian.
6. Source fluent-ts memakai `/// <reference lib="esnext.temporal" />`, supaya type Temporal tersedia di program pemakai apa pun `lib` di tsconfig-nya (fluent-ts dikirim sebagai source `.ts`).

## Alternatif yang ditolak

- **`Date` bawaan**: API terlalu miskin untuk padanan Carbon, mutable, tanpa zona waktu.
- **`KDate` (j-kompact)**: method sedikit, format default Asia/Jakarta.
- **dayjs dan sejenisnya**: dependency tambahan padahal sudah ada standar.
- **`@js-temporal/polyfill`**: masih 0.x, rilis terakhir Maret 2025, lebih besar.
- **Memasang polyfill ke global** (`temporal-polyfill/global`): mengubah lingkungan aplikasi pemakai.

## Konsekuensi

- Objek Temporal dari polyfill dan dari bawaan adalah class berbeda: `instanceof` silang tidak cocok. Di runtime tanpa Temporal bawaan, aplikasi yang memasang polyfill lain ke global akan punya class yang berbeda dari milik fluent-ts. Pakai `temporal` dari fluent-ts, atau bandingkan lewat `toString()`.
- Temporal selalu immutable, sedangkan cast `datetime` Laravel memberi Carbon yang mutable. Bedanya dicatat saat cast dibuat.
- Tes kesamaan hanya jalan di runtime yang punya Temporal bawaan (bun di sini).

## Dampak ke API publik/SemVer

Minor (`0.x`): dependency baru `temporal-polyfill`. Syarat pemakai: runtime dengan Temporal (bun, Node 26+) atau polyfill otomatis, dan TypeScript dengan lib `esnext.temporal` (TS 7).
