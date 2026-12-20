# 0017. Cast, accessor/mutator, dan serialisasi (fase 3)

- Tanggal: 2026-12-20
- Status: Diterima

## Konteks

Fase 3 di [rencana](../rencana-eloquent.md): `casts`, accessor/mutator, dan serialisasi (`toArray`, `toJSON`, `hidden`, `visible`, `appends`). Tanggal memakai Temporal ([0015](0015-tanggal-pakai-temporal.md)). Perilaku dicocokkan dengan Eloquent asli ([0018](0018-uji-banding-laravel-asli.md)): `tests/fixtures/laravel-casts.php` dijalankan di illuminate/database 12.77.0, dan hasilnya (`laravel-casts.json`) jadi nilai harapan `tests/casts.test.ts` (113 skenario, lalu 139 setelah `hashed`, path JSON, dan zona waktu; semuanya sama).

## Keputusan

1. **Pengaturan statis** seperti fase 2 ([0010](0010-model-inti-fase-2.md)): `static casts`, `hidden`, `visible`, `appends`. Per instance lewat `setHidden`, `makeVisible`, `append`, `mergeCasts`, dst. Penyimpanan per instance memakai symbol, supaya tidak bentrok dengan kolom.
2. **Cast bawaan** sama dengan Laravel: `int`/`integer`, `real`/`float`/`double`, `decimal:<n>` (string, dibulatkan half up tanpa galat float), `string` (float dengan presisi 14 seperti PHP), `bool`/`boolean` (aturan `(bool)` PHP), `array`/`json`/`object`, `collection` (`KArray`, objek JSON jadi `KObject`), `date`/`datetime`/`immutable_*` (Temporal `ZonedDateTime`), `datetime:<format>` (format PHP saat serialisasi), `timestamp`, `encrypted` dan `encrypted:array|collection|json|object`.
   - Kunci utama di-cast sesuai `keyType` saat `incrementing`, seperti `getCasts` Laravel.
   - Cast enum: objek enum TypeScript. Nilai yang tidak ada di enum melempar `RangeError` (PHP: `ValueError`).
   - Cast class: class `CastsAttributes`/`CastsInboundAttributes` (dibuat dengan `new`), instance, class `Castable` (`static castUsing(args)`), atau `[Class, ...args]` sebagai pengganti `Class::class.':args'`. Bawaan: `AsCollection`, `AsArrayObject`, `AsEncryptedCollection`, `AsEncryptedArrayObject`. Hasil objek di-cache, jadi perubahan di tempat tersimpan saat `save()`.
3. **Tanggal**: kolom timestamp dan cast tanggal dibaca sebagai `ZonedDateTime`. String ber-offset mempertahankan offset-nya, dan disimpan sebagai jam dinding zona itu, sama seperti Carbon. Nilai tanpa zona dibaca sebagai UTC. JSON memakai format `serializeDate` Laravel (`2026-12-20T14:18:26.000000Z`), dan method `serializeDate` bisa di-override. `freshTimestamp()` mengembalikan `ZonedDateTime`. `prepareBindings` menulis `Date` dan objek Temporal dalam format tanggal grammar.
4. **Accessor/mutator** memakai decorator (pilihan pengguna, tanpa gaya lama `getFooAttribute`): `@attribute firstName()` untuk `first_name`, yang mengembalikan `Attribute.make({ get, set })`. ⚠ Laravel mengenali method ini dari return type `Attribute`, sedangkan JS tidak bisa membacanya saat runtime. Untuk kolom satu kata ada `@attribute('name') nameAttribute()`, karena method bernama `name` bentrok dengan `declare name: string`. Kalau nama method sama dengan nama atributnya, Proxy tetap membaca atribut (bukan method), tapi type properti tetap type method. `set` yang mengembalikan objek polos mengisi beberapa atribut, dan hasil objek dari `get` di-cache (`withoutObjectCaching`, `shouldCache`) seperti Laravel.
5. **Encrypter**: `Encrypter` dengan payload yang sama dengan Laravel (AES-128/256-CBC + HMAC, AES-128/256-GCM). Payload dari PHP bisa dibuka, dan sebaliknya (dicek dengan PHP 8.5). Kunci diambil dari `APP_KEY`, `APP_PREVIOUS_KEYS`, dan `APP_CIPHER`, atau diatur lewat `Model.encryptUsing()`. Hanya untuk string, karena `serialize` PHP tidak punya padanan.
6. **Builder**: `withCasts(casts)` per query. `pluck` menerapkan accessor, cast, dan tanggal, seperti Eloquent.

## Alternatif yang ditolak

- **Nama ajaib lama** `getFirstNameAttribute` (pengguna memilih decorator saja).
- **Objek statis `accessors`**: terlalu jauh dari bentuk Laravel.
- **Mengubah tanggal ber-offset ke UTC saat disimpan**: lebih aman, tapi berbeda dari Laravel (Carbon menyimpan jam dinding zonanya).

## Konsekuensi

- `user.created_at` sekarang `ZonedDateTime`, bukan string atau `Date`.
- Membaca atribut memanggil method `@attribute` setiap kali (Laravel juga). Daftar method per class di-cache.
- Belum dibuat: `AsStringable`, `AsEnumCollection`, dan relasi di `toArray` (fase 5).
- Ditambahkan atas permintaan pengguna (2026-12-20, "samakan dg laravel"):
  - **Cast `hashed`**: `BunHasher` (bcrypt 12 rounds, atau `argon`/`argon2id` lewat `HASH_DRIVER`, `BCRYPT_ROUNDS`) di atas `Bun.password`. Hash bcrypt ditulis `$2y$` seperti `password_hash` PHP. Nilai yang sudah berupa hash dipertahankan kalau konfigurasinya tidak lebih kuat dari hasher; kalau lebih kuat, melempar `Error` (PHP: `RuntimeException`). `Model.hashUsing()` untuk runtime lain.
  - **Path JSON** (sintaksnya diganti `.` oleh [0019](0019-path-json-pakai-titik.md)): `setAttribute('options->theme', v)`, `fill({ 'options->theme': v })`, dan `model['options->theme'] = v`, mengikuti `fillJsonAttribute` dan `Arr::set` (langkah yang hilang atau skalar jadi objek, kolom encrypted ikut dienkripsi).
  - **JSON seperti `json_encode` PHP**: `/` jadi `\/`, non-ASCII jadi `\uXXXX`, objek dengan key `0..n-1` jadi list. Cast `json:unicode` tidak meng-escape unicode. ⚠ Objek kosong tetap `{}` (PHP menulis `[]`), supaya nilai JS tidak berubah bentuk.
  - **Zona waktu aplikasi**: `APP_TIMEZONE` (default UTC) atau `setTimezone()`, padanan `app.timezone`. Nilai tanpa zona, timestamp angka, dan `freshTimestamp()` memakai zona ini. `Date` dari driver dibaca sebagai jam dinding field UTC-nya, karena begitulah `Bun.sql` mengembalikan kolom `datetime`.
- Di PostgreSQL, `jsonb` mengurutkan ulang key, jadi objek sama dengan urutan berbeda terhitung berubah untuk cast `array`. Laravel juga begitu.

## Dampak ke API publik/SemVer

Minor (`0.x`), tapi ada perubahan perilaku yang terlihat: timestamp dan `freshTimestamp()` sekarang Temporal, `fromDateTime` menerima nilai tanggal apa pun, dan `toArray`/`toJSON` menerapkan cast, `hidden`, dan tanggal. Tulis di catatan rilis.
