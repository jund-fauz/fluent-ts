# 0018. Perilaku dibandingkan dengan Laravel asli (PHP lokal atau Codespace)

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Targetnya perilaku sama dengan Eloquent ([0007](0007-default-ikuti-laravel.md)). Membaca dokumentasi dan source Laravel tidak selalu cukup (pembulatan `decimal`, format tanggal, isi `toArray`, dirty check cast). Di laptop pengguna ada PHP 8.5, tapi pengguna **tidak mau ada instalasi atau build di laptop** supaya storage tidak penuh (2026-12-20).

## Keputusan

1. Kalau perilaku Laravel perlu dipastikan, jalankan kode yang sama di Laravel asli lalu bandingkan hasilnya (izin pengguna 2026-12-20).
2. Tempatnya **GitHub Codespace** di repo ini: PHP, Composer, dan Laravel dipasang di sana, bukan di laptop. **Dilarang memasang Composer, paket PHP, atau tool lain di laptop pengguna**, termasuk di scratchpad (aturan pengguna 2026-12-20). PHP yang sudah ada di laptop boleh dipakai untuk skrip kecil tanpa instalasi apa pun.
   - Setup dan cara menjalankannya ada di `tests/fixtures/README.md`.
3. Hasil dari Laravel dipakai sebagai nilai harapan tetap di tes fluent-ts, jadi tes tidak butuh PHP atau Codespace saat dijalankan. Versi Laravel dan perintahnya dicatat di jurnal.
4. Codespace dihentikan (`gh codespace stop`) setelah selesai, dan dihapus kalau tidak dipakai lagi, supaya kuota akun tidak habis.

## Alternatif yang ditolak

- **Hanya membaca source Laravel**: mudah salah di detail.
- **Memasang Laravel sebagai dependency tes**: menambah PHP ke rantai tes bun.

## Konsekuensi

- Nilai harapan di tes bisa ditelusuri asalnya ke Laravel versi tertentu.

## Dampak ke API publik/SemVer

Tidak ada (proses kerja).
