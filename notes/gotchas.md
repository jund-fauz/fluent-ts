# Jebakan yang sudah pernah ditemui

Baca file ini sebelum mulai kerja, supaya masalah yang sama tidak dipecahkan ulang. Setiap kali menemukan jebakan baru (perintah yang gagal dengan cara yang tidak jelas, perilaku alat yang aneh, atau solusi yang butuh beberapa kali coba), tambahkan di sini: gejala, sebab, dan cara yang benar.

## Bun

- **`mkdir('.', { recursive: true })` melempar `EEXIST` di bun Windows.** Gejala: `make:model User --dir .` selalu gagal. Cara yang benar: `mkdir(resolve(dir), { recursive: true })`.
- **`bun test` menghitung hook `beforeAll`/`afterAll` dalam `describe.skipIf` sebagai tes yang di-skip.** Satu `describe` dengan 5 tes dan 2 hook muncul sebagai 7 skip. Jangan menghitung jumlah tes database dari angka skip.
- **`bun test` hanya mencetak tes yang gagal.** Untuk tahu tes database benar-benar jalan, bandingkan jumlah `pass` dengan dan tanpa URL di env.
- **`Bun.sql` menentukan adapter dari skema URL:** `mysql://` dan `mysql2://` jadi `mysql`, `mariadb://` jadi `mariadb`. Server Layerbase memberi URL `mysql://...?ssl-mode=REQUIRED`; untuk tes MariaDB tulis ulang jadi `mariadb://...?sslmode=require`.
- **`bun add -g neon` memblokir satu skrip postinstall.** CLI tetap berfungsi (`neon --version` 9.22.2).

- **`bun file.ts` tidak memuat `.env.test.local`**, hanya `bun test` yang memuatnya. Untuk skrip coba-coba: `bun --env-file=.env.test.local file.ts`. Tanpa itu, `new SQL(undefined)` diam-diam mencoba PostgreSQL lokal dan gagal "Failed to connect".
- **`Bun.sql` SQLite tidak bisa `reserve()`** ("This adapter doesn't support connection reservation"). `BunDriver.reserve()` mengembalikan koneksi tunggal itu sendiri.
- **PostgreSQL lewat `Bun.sql`: string ke kolom `jsonb`/`json` tersimpan sebagai string JSON** (`jsonb_typeof` = `string`, `meta->>'lang'` = null) kalau prepared statement di-cache (default). Sebab: bun tahu tipe parameter dari server lalu meng-`JSON.stringify` string itu. Cara yang benar: `new SQL(url, { prepare: false })` (default di `BunDriver`), atau cast `?::text::jsonb`.
- **PostgreSQL menolak lock dengan agregat** (`FOR SHARE is not allowed with aggregate functions`): `sharedLock().count()` gagal, di Laravel juga. Pakai `get()`.
- **Layerbase kadang memutus koneksi di tengah tes** (`MySQLError: Connection closed`, tes jalan ~25 detik lalu gagal). Jalankan ulang; kalau berulang, baru telusuri.
- **PostgreSQL lewat `Bun.sql`: `count(*)` (bigint) dikembalikan sebagai string**, dan `lastInsertRowid` selalu `null`. MariaDB mengembalikan id baris **pertama** dari insert banyak baris.

- **MariaDB dan PostgreSQL lewat `Bun.sql` mengembalikan kolom `datetime`/`timestamp` sebagai `Date`**, SQLite sebagai string. Tes yang membandingkan tanggal jangan memakai `String(value)` (hasilnya `Sat Jan 01 2000 ...`); bandingkan tahun/waktunya.

## j-kompact

- **`KArray.sort()` tanpa argumen tidak sama dengan `Array.prototype.sort()`**: angka diurutkan numerik dan string dengan `localeCompare` (`['Ana', 'budi', 'Cici']`, bukan urutan kode `['Ana', 'Cici', 'budi']`). Di tes, urutkan salinan biasa: `[...hasil].sort()`.
- **Method KArray/KObject pada hasil query ditolak `tsc`** ("Property ... does not exist on type 'T[]'"). Ada deklarasi `FluentConfig` dengan `returnPlainObject: true` atau `boolean` ([0014](decisions/0014-fluentconfig-module-augmentation.md)). Dengan `boolean`, narrowing dulu: `if (x instanceof KArray)` / `instanceof KObject`.
- **Fixture `declare module "fluent-ts"` mengubah type semua file dalam satu program.** Taruh di `tests/types-config/` dengan tsconfig sendiri (`files`), dan biarkan dikecualikan dari tsconfig utama. Kalau `exclude` diisi, `node_modules` harus ikut ditulis karena default-nya hilang.
- **`expect(kArray).toEqual([...])` lolos saat runtime, tapi type-nya ditolak `tsc`** (type `expect` mengikuti nilai yang dicek). Tulis `expect([...kArray]).toEqual([...])`; untuk `KObject`, `expect(k.toJSON()).toEqual({...})`.
- **Setelah `git pull` di repo j-kompact, jalankan `bun install --frozen-lockfile`** sebelum `bun run typecheck`; tanpa itu `eslint` dan `@stylistic/eslint-plugin` tidak ditemukan.

## TypeScript

- **Subclass tidak boleh mempersempit parameter rest method induk** (`where(...args: ModelWhereArgs<T>)` ditolak sebagai override). Jalan keluarnya type parameter di class induk (`Query\Builder<TRow, TWhere>`), dan pemanggilan internal lewat method tanpa type subclass (`addWhere`).
- **`Parameters<Builder<T>['x']>` tidak bisa di-spread** kalau parameternya union tuple (`...args: OperatorArgs`): "A spread argument must either have a tuple type". Pakai type konkret (`Parameters<QueryBuilder['x']>`) atau tulis parameternya.
- **Mapped type (`Pick`, `Omit`) mengganti `this` polimorfik dengan type asalnya**, jadi tidak bisa dipakai untuk meneruskan method builder yang berantai.
- **`ReturnType<C["max"]>` pada method ber-overload memakai overload terakhir.** Di `Collection`, overload terakhir `where`/`max`/`min` adalah overload bayangan berbentuk `KArray` ([0021](decisions/0021-collection-di-fluent-ts.md)), jadi `ReturnType` memberi `number`, bukan `T | null`. Uji type lewat pemanggilan sungguhan: `const m = collect([1]).max(); const ok: null extends typeof m ? true : false = true` (tanpa `@ts-expect-error`).
- **Dengan j-kompact 0.13.0, `bun run typecheck` gagal TS4114 di `Collection`** (method yang 0.13.0 sudah punya butuh `override`). Ini wajar sampai j-kompact naik ke ^0.14.0; cek type pakai tsconfig scratch yang menunjuk ke worktree j-kompact 0.14.0.

## Database uji coba

- **Layerbase lambat sekitar 270 ms per query** (server di luar negeri). Tes database dengan belasan query melewati batas default `bun test` 5 detik; `tests/database.test.ts` memakai `setDefaultTimeout(30_000)`.
- **Neon bisa memutus koneksi pertama setelah tidur** ("terminating connection due to administrator command", kode `57P01`). Jalankan ulang tesnya; kalau sering, tambahkan query pemanasan.
- **Kedua database uji coba tidur saat idle** (paket gratis, tidak bisa dimatikan):

  | | Tidur setelah idle | Bangun | Kalau lama tidak dipakai |
  | --- | --- | --- | --- |
  | Neon (PostgreSQL) | 5 menit | otomatis saat ada koneksi | tidak pernah dihapus atau dijeda |
  | Layerbase (MariaDB) | **30 menit** tanpa koneksi | otomatis saat ada koneksi, katanya sekitar 3 detik | tidur 14 hari berturut-turut → **diarsipkan** (7 hari kalau belum pernah dipakai); dipulihkan dari dashboard, sekitar 10–30 detik, data tetap ada |

  Diukur 2026-12-20: query pertama sekitar 2,1 detik (Layerbase) dan 2,5 detik (Neon), query berikutnya sekitar 270–290 ms. Angka pertama sudah termasuk koneksi TLS baru, jadi tidak membuktikan database sedang tidur. Dampaknya ke tes: `beforeAll` pertama lambat, jadi jangan menurunkan `setDefaultTimeout(30_000)` di `tests/database.test.ts`. Kalau tes Layerbase gagal tersambung setelah lama tidak dipakai, cek dulu apakah database-nya diarsipkan.
  Sumber: [Neon pricing](https://neon.com/pricing), [Layerbase MariaDB](https://layerbase.com/db/mariadb) (dibaca 2026-12-20).

## Model (Proxy)

- **Accessor untuk kolom satu kata: jangan beri method nama yang sama dengan kolomnya.** `@attribute title()` membuat `declare title: string` ditolak tsc ("Duplicate identifier"). Saat runtime properti tetap membaca atribut, tapi type-nya type method. Pakai `@attribute('title') titleAttribute()`.
- **Jangan cari method lewat `this[nama]` di dalam model.** Nama yang tidak ada dibaca Proxy sebagai atribut, lalu memanggil `getAttribute` lagi (stack overflow). Baca dari prototype (`Object.getPrototypeOf(this)`).
- **PostgreSQL `jsonb` mengurutkan ulang key objek** (`{"lang","n"}` kembali sebagai `{"n","lang"}`). Cast `array`/`json` membandingkan urutan seperti `===` PHP, jadi objek sama dengan urutan lain terhitung berubah. Laravel di pg juga begitu.
- **SQLite tidak membulatkan kolom `decimal(8, 2)`**: `19.999` tersimpan apa adanya, MariaDB dan pg menyimpan `20.00`. Tes nilai desimal pakai angka yang pas dua digit.

- **Kolom model wajib `declare`.** Class field (`name: string` atau `name = ''`) jadi properti sendiri di setiap instance dan menutupi atribut dari database, karena Proxy membaca properti yang ada lebih dulu. Lihat [0008](decisions/0008-atribut-model-lewat-proxy.md).
- **Jangan pakai field `#private` di `Model`.** Method dipanggil dengan `this` = Proxy, dan `#field` lewat Proxy melempar TypeError.

## Models (koleksi)

- **Turunan `Array` memakai `Symbol.species`:** `map`, `filter`, `slice` pada `Models` membuat `new Models(n)`. Di dalam `Models` jangan memakai `this.filter`/`this.map` untuk hasil perantara; pakai loop atau `Array.from(this, ...)` supaya hasil perantara tetap array biasa. `Models.fromModels(items)` untuk membuat koleksi.
- **Objek JS mengurutkan key bilangan bulat naik**, PHP mempertahankan urutan sisip. Untuk `diff`/`merge`/`only` pakai `Map` berkunci string; `getDictionary()` (`KObject`) tetap terurut naik.
- **Worktree git baru tidak punya `node_modules` dan `.env.test.local`** (di-ignore git). Jalankan `bun install --frozen-lockfile` dan salin `.env.test.local` dari repo utama.
- **`expect(models.find(2)).toBe(models[1])` ditolak tsc** karena `noUncheckedIndexedAccess`: tulis `models[1]!`.

## Git

- **`git rm --cached -r .` mengosongkan index**, file yang sudah di-commit jadi tercatat "dihapus". Pulihkan dengan `git reset -q`; file di disk tidak tersentuh.

- **`Date` dari driver dibaca sebagai jam dinding field UTC-nya, bukan sebagai instant.** `Bun.sql` mengembalikan kolom `datetime` tanpa zona sebagai `Date` UTC, padahal isinya jam dinding zona aplikasi. Dengan `APP_TIMEZONE` selain UTC, `new Date()` buatan sendiri ikut dibaca begitu (bergeser), jadi pakai Temporal untuk nilai buatan sendiri. Kolom pg `timestamptz` juga terkena.
- **`Bun.password` menulis bcrypt dengan awalan `$2b$`**, PHP `$2y$` (algoritmanya sama). `BunHasher` mengganti awalannya, dan `Bun.password.verify` menerima keduanya.

## Laravel pembanding

- **Feature `ghcr.io/devcontainers/features/php` dengan `version: latest` gagal** dan Codespace jatuh ke *recovery container* (Alpine, tanpa PHP; `gh codespace list` lama di "Provisioning"). Sebabnya: feature itu mengompilasi PHP dari source (lebih dari 10 menit), "latest" memilih PHP 8.6.1, dan ekstensinya hanya mendukung versi di bawah 8.6. Cara yang benar: image jadi `mcr.microsoft.com/devcontainers/php:8.4` + feature `sshd` (tanpa sshd, `gh codespace ssh` tidak bisa). Kalau `devcontainer.json` diubah, hapus lalu buat ulang Codespace-nya, karena `rebuild` memakai checkout lama.

- **Jangan pasang Composer atau Laravel di laptop** (aturan pengguna, storage). Pembanding Eloquent jalan di Codespace, lihat `tests/fixtures/README.md`. Pernah terlanjur dipasang di scratchpad lalu dihapus (2026-12-20).
- **Skrip pembanding butuh `tests/fixtures/vendor/`**, yang hanya ada di Codespace setelah `composer install` (otomatis lewat `.devcontainer`).

## Shell dan Windows

- **`cmd //c start "" chrome "<url>"` memotong URL di karakter `&`** dan mencoba menjalankan sisanya sebagai perintah. Buka URL lewat PowerShell: `U="$url" powershell.exe -NoProfile -Command 'Start-Process chrome -ArgumentList $env:U'`.

## Neon CLI

- **`neon connection-string` gagal "Not signed in ... no terminal to start a browser sign-in".** Jalankan `neon login` di latar belakang, ambil Auth URL dari output-nya, dan buka di browser pengguna (lihat jebakan `&` di atas). Tunggu sampai proses `neon login` selesai.
- **Jangan menampilkan connection string.** Simpan langsung ke `.env.test.local` dari variabel shell, dan samarkan password di log (`sed 's/:[^:@/]*@/:***@/g'`).

- **Service account Google tidak bisa membuat spreadsheet sendiri** (`403 The caller does not have permission` di `POST /v4/spreadsheets`), karena tidak punya kuota Drive. Buat spreadsheet di Drive pengguna, lalu share ke email service account.
- **Toolkit Google Drive di Composio tidak melihat file buatan toolkit Google Sheets** (404 "File not found"), karena izin aksesnya terpisah per aplikasi. Share file lewat `composio proxy https://www.googleapis.com/drive/v3/files/<id>/permissions --toolkit googlesheets --method POST`.
