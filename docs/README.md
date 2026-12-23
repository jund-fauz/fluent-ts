# Situs dokumentasi fluent-ts

Landing page dan dokumentasi fluent-ts, di `https://fluent-ts.jundfauz.studio`. Astro 7 + Starlight (dokumentasi), React 19 (hanya demo di hero landing), Tailwind v4, bun, dan Vitest.

- Bahasa Indonesia di `/` dan `/docs/...`, Inggris di `/en/` dan `/en/docs/...`.
- Halaman dokumentasi ada di `src/content/docs/docs/` (Indonesia) dan `src/content/docs/en/docs/` (Inggris). Tiap halaman harus ada di kedua bahasa dengan nama file yang sama; sidebar ada di `astro.config.ts`.
- Label "Sejak versi" diatur dari `src/versions.ts`. Isi nomor versinya setelah rilis pertama.
- Warna hanya palet A (`#3178C6`, `#1E2A3A`, `#F7DF1E`, putih), rata tanpa gradasi, opacity, atau bayangan. `tests/source.test.ts` menjaganya.
- Tema terang dan gelap, default mengikuti sistem. Pilihannya disimpan di `localStorage` `starlight-theme` dan dipakai bersama landing (`src/components/ThemeScript.astro`) dan dokumentasi (bawaan Starlight).
- Contoh kode harus ada di `src/` fluent-ts. Jangan mendokumentasikan fitur yang belum dibuat; pakai halaman penanda "Segera hadir".

```sh
bun install --frozen-lockfile
bun run test      # tes sumber (palet, teks dua bahasa, daftar halaman)
bun run check     # astro check
bun run build     # build ke dist/
```

Build, cek, dan tes lengkap berjalan di CI (`.github/workflows/docs.yml`). Deploy ke GitHub Pages hanya lewat "Run workflow" di Actions.
