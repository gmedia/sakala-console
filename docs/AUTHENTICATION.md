# Authentication

## Strategy

Console first-party memakai Laravel Sanctum SPA cookie/session auth. JWT atau bearer token tidak disimpan di browser. Agent dan future CLI memakai mekanisme token terpisah.

## Local Domains

```text
Console: http://app.sakala.localhost:5173
API:     http://api.sakala.localhost:8000
Cookie:  .sakala.localhost
```

API harus mengizinkan console pada CORS dan `SANCTUM_STATEFUL_DOMAINS`.

## Unsafe Requests

Sebelum `POST`, `PUT`, `PATCH`, atau `DELETE`, API client mengambil `/sanctum/csrf-cookie` jika `XSRF-TOKEN` belum tersedia. Token cookie dikirim kembali pada `X-XSRF-TOKEN`, dan request selalu memakai `credentials: include`.

## OAuth Direction

Flow GitHub yang akan diimplementasikan:

```text
Console -> API GitHub redirect -> GitHub -> API callback
API creates session -> redirect to Console -> Console fetches current user
```

Auth guard console hanya mengelola loading dan navigation. Seluruh resource tetap dilindungi middleware dan Policy API.

## Current User Query Cache

Console menyimpan hasil dari `api/v1/auth/user` melalui TanStack Query dengan query key `['auth', 'currentUser']` di (`src/lib/api/query-keys.ts`), gunakan `useCurrentUser()` pada (`src/lib/features/auth/queries.ts`) untuk mengakses data user saat ini. Tidak boleh mendefinisikan key baru untuk data yang sama.

### Stale time

Data dianggap fresh selama 5 menit, identitas user jarang berubah dalam satu sesi aktif, sehingga navigasi antar halaman tidak perlu refetch ulang.

### Retry Policy

- `401`: tidak di retry karena hasilnya tidak akan berubah oleh percobaan ulang.
- `403` / `network` / `5xx` : bisa di retry karena berpotensi kondisi sementara, bisa di retry sampai 3 kali.

### Auth Guard

Auth guard (`src/lib/features/auth/components/AuthGuard.svelte`) akan membaca status saat ini untuk menentukan apa yang akan dirender.

- `401` -> redirect ke `/login?returnTo=<path aman>`.
- `419` -> tetap di halaman dan menampilkan pesan error sesi kedaluwarsa (CSRF expired) dengan aksi untuk muat ulang halaman
- `403` / `network` / `5xx` -> tetap di halaman dan menampilkan pesan error dengan option untuk retry.
- `pending` -> menampilkan skeleton loading, tidak merender konten protected dan tidak melakukan redirect apa pun sampai status final.

`AuthGuard` juga menjaga `/onboarding` lewat route group `(onboarding)`: user tanpa session diarahkan ke login, dan user yang sudah menyelesaikan onboarding diarahkan ke `/projects`.

Onboarding adalah satu layar sambutan tanpa isian. "Buat proyek pertama" memanggil `POST onboarding/complete` lalu membuka `/projects/new`, dan "Lihat dashboard dulu" memanggil endpoint yang sama lalu membuka `/projects`. `POST onboarding/profile` tidak dipanggil Console lagi. Pertanyaan "Dari mana kamu tahu Sakala?" muncul di halaman deployment pertama yang live, untuk user yang `onboarding_source`-nya masih `null`, dan dikirim lewat `POST onboarding/source`. Endpoint itu menerima jawaban walaupun onboarding sudah selesai. Kalau dilewati, Console tidak mengirim apa pun dan menyimpan `onboarding_source_prompt_dismissed:<user id>` di `localStorage`.

### Halaman Masuk dan Daftar

`/login` menampilkan semua cara masuk sekaligus: provider OAuth yang dikonfigurasi API, lalu form email dan kata sandi. Metode yang terakhir dipakai di browser ini (`last_login_provider` di `localStorage`) ditaruh paling atas dengan lencana "Terakhir dipakai". `/register` memakai pola yang sama, dengan form pendaftaran hanya kalau pengiriman email menyala. Tautan lama dengan `?method=email` tetap berfungsi dan memberi fokus ke field email.

### Persetujuan Dokumen

Formulir daftar punya satu kotak centang wajib, dengan teks yang tertulis di `sakala-api/docs/AUTHENTICATION.md`. Console mengirim `accept_terms` bersama `terms_version` dan `acceptable_use_version` dari `GET auth/options`, yaitu versi yang benar-benar ditampilkan. Pemberitahuan Privasi hanya ditautkan, tanpa kotak, karena tidak disetujui. Kalau versinya tidak bisa dibaca, formulir tidak bisa dikirim dan menawarkan "Coba lagi".

Saat `GET auth/user` menjawab `legal_acceptance_required: true`, misalnya setelah login pertama lewat GitHub atau setelah versi berganti, `AuthGuard` menampilkan `LegalAcceptanceScreen` sebelum app dan sebelum onboarding, lalu memanggil `POST auth/legal-acceptance`. `/settings` tetap terbuka, supaya orang bisa mengunduh data dan menghapus akun tanpa harus setuju dulu; tautan di layar itu membuka tab Akun dan keamanan (`/settings?tab=account`). Versi yang ditolak `422` berarti dokumennya baru saja berubah: kotaknya dikosongkan dan options dibaca ulang.

Layar itu juga membaca `GET auth/legal-acceptance` (gmedia/sakala-api#299) dan menampilkan apa yang berubah: satu daftar untuk dokumen `needs_agreement`, lalu dokumen `changed` disebut terpisah karena tidak perlu disetujui. Akun yang belum pernah menyetujui (`recorded_version` kosong) tidak mendapat daftar. Versi yang dikirim saat menyetujui diambil dari jawaban ini, supaya yang dicatat sama dengan yang ditampilkan. Ringkasannya hanya tambahan: kalau gagal, tidak dikenal API, atau lewat 3 detik (`LEGAL_CHANGES_TIMEOUT_MS`), layarnya tampil tanpa ringkasan dengan versi dari `GET auth/options`.

Kalau dokumen berganti saat session berjalan, API menjawab `403 LEGAL_ACCEPTANCE_REQUIRED`. `reportApiError()` membaca ulang user, dan layar persetujuan muncul sendiri.

### Hapus Akun dan Unduh Data

`DeleteAccountSection` di tab Akun dan keamanan memanggil `DELETE auth/account` dengan email yang diketik ulang, ditambah `current_password` kalau akunnya punya kata sandi. `403 REAUTHENTICATION_REQUIRED` menampilkan tombol masuk ulang per provider yang aktif, dengan `return_url` ke `/settings?tab=account`. Akun admin tidak ditawari tombolnya, karena API menjawab `409 ADMIN_ACCOUNT_CANNOT_BE_DELETED`. Masa simpan yang disebut dialog berasal dari `deleted_project_retention_days` di `GET app/pilot-limits`.

`GET auth/account/export` punya rate limit sendiri, jadi request-nya memakai `separateRateLimit`. Dengan begitu `429` di sini tidak menghentikan semua read yang lain, dan sebaliknya.

### Session Berakhir di Tengah Jalan

`401` dari query atau mutation apa pun, termasuk polling, mengarah ke `/login?returnTo=<path aman>`. `QueryCache` dan `MutationCache` di `src/lib/api/query-client.ts` melaporkannya ke `handleSessionExpired()` (`src/lib/features/auth/session-expiry.ts`), yang hanya bekerja di route group `(app)`, `(onboarding)`, dan `(admin)`, memutus realtime, lalu mengosongkan cache setelah navigasi supaya data session lama tidak terbaca oleh user berikutnya.

Mutation yang `401`-nya punya arti lain memasang `meta: { handlesUnauthenticated: true }`. Saat ini itu login (kata sandi salah) dan logout. `403`, `419`, `422`, network, dan `5xx` tidak ikut mengarah ke login.

### Verifikasi Dua Langkah

Kontraknya `docs/AUTHENTICATION.md#verifikasi-dua-langkah` di sakala-api. Kodenya ada di `src/lib/features/two-factor`, dan semua teksnya di `copy.ts`.

**Masuk.** `login()` mengembalikan `signed_in` atau `two_factor_required` (jawaban `202`). Untuk yang kedua belum ada yang masuk: Console mengosongkan cache session sebelumnya lalu membuka `/login/verifikasi`, dengan `returnTo` yang sama. Login GitHub dan Google yang butuh kode mendarat di halaman yang sama (`?via=`), yang membaca `GET auth/two-factor-challenge`. Setelah kodenya benar, `afterChallengePath()` membuka `returnTo` untuk kata sandi, `/auth/github/callback` untuk GitHub, dan `/dashboard` untuk Google; dua yang terakhir meneruskan ke `return_url` di `localStorage` seperti login biasa. `via` dibaca dari jawaban API, bukan dari alamat. Proses masuk berlaku 5 menit; `409 TWO_FACTOR_CHALLENGE_EXPIRED` atau waktu yang habis menampilkan "Masuk lagi dari awal". "Batal" memanggil logout, yang membatalkan proses masuk itu di API.

**Akun dan keamanan.** `TwoFactorSection` tampil hanya kalau `GET auth/two-factor` menjawab `available` atau `enabled`. Akun yang sudah mendaftar tetap bisa mengelolanya saat `available` `false`. Mematikan mengakhiri session ini, jadi Console pindah ke `/login` dengan pemberitahuan sekali tampil.

**Konfirmasi baru (step-up).** Aksi yang bisa dijawab `403 REAUTHENTICATION_REQUIRED` dengan `methods` dijalankan lewat `createStepUp()`, dan halamannya memasang satu `StepUpDialog`:

```svelte
const stepUp = createStepUp(); await stepUp.run(() => mutation.mutateAsync());

<StepUpDialog controller={stepUp} returnTo={settingsHref('api-tokens')} />
```

Dialog meminta bukti sesuai `methods` (kode, kode cadangan, kata sandi, atau masuk ulang lewat provider), lalu aksinya diulang. Untuk `methods: ["login"]`, yang ditawarkan hanya `providers` dari jawaban itu, yaitu yang tertaut ke akunnya. Dialog yang ditutup menolak dengan `StepUpCancelledError`: aksinya tidak berjalan, jadi form atau dialog alasan di belakangnya tetap terbuka dengan isiannya. Dipakai di verifikasi dua langkah, buat dan buat ulang token API, ubah peran pengguna, reset verifikasi dua langkah, serta minta dan unduh ekspor isi database. Hapus akun tidak memakai ini: `REAUTHENTICATION_REQUIRED` di sana tidak membawa `methods`.

**Wajib untuk admin.** `AdminGuard` membaca `GET auth/two-factor` sebelum area admin tampil. Kalau `required` `true` dan `enabled` `false`, yang tampil hanya `AdminTwoFactorGate` di alamat yang sama, tanpa satu pun request admin. Tombolnya membuka `/settings?tab=account&returnTo=<halaman admin>`, dan setelah kode cadangannya disimpan Console kembali ke sana. `returnTo` hanya diterima untuk halaman yang memang menunggu verifikasi dua langkah (`enrolment-return.ts`): halaman workspace, atau `/admin` untuk akun admin. Hanya pembacaan pertama yang menahan halaman. Kalau statusnya tidak bisa dibaca, area admin tetap dibuka dan API yang menolak. `403 TWO_FACTOR_REQUIRED_FOR_ADMIN` dari request mana pun, misalnya saat servernya baru mewajibkan, ditulis langsung ke cache status di `reportApiError()`: halaman admin diganti, polling-nya berhenti, dan tidak ada yang dibaca ulang, jadi tidak bisa berputar. Selama `required` `true`, "Matikan" tidak ditawarkan; `409 TWO_FACTOR_DISABLE_REFUSED` hanya mungkin kalau akunnya baru saja menjadi admin.

**Wajib di tim.** Kontraknya `docs/AUTHENTICATION.md#wajib-di-tim` di sakala-api. Pemilik mengaturnya di halaman workspace (`TwoFactorRequirementSection`), yang hanya tampil kalau tim sudah mewajibkannya atau server menawarkannya. Yang kedua dibaca dari `two_factor_enabled` di daftar anggota, karena API tidak mengirimnya selama fiturnya mati. Dialognya menyebut siapa yang kehilangan akses. Mematikannya lewat step-up.

Anggota yang belum mengaktifkannya (`you_comply: false`) mendapat satu halaman, `WorkspaceClosedPage`, sebagai ganti isi workspace, di alamat yang sama. `useWorkspaceClosure()` di `AppShell` yang memutuskan:

- Daftar workspace adalah sumbernya. Halaman daftar dan database memakai workspace aktif atau yang disebut alamatnya. Halaman proyek dan kelas memakai workspace dari data yang pernah dibaca, atau dari penolakannya.
- `403 WORKSPACE_TWO_FACTOR_REQUIRED` dari query, mutation, atau otorisasi channel realtime masuk ke `reportWorkspaceClosed()`, yang menulis `you_comply: false` ke daftar itu. Tidak ada yang dibaca ulang dan tidak ada retry, jadi tidak bisa berputar.
- Isi halaman dilepas seluruhnya, jadi polling dan langganan realtime-nya ikut berhenti. Sidebar tetap ada, supaya bisa pindah workspace, dan tidak meminta apa pun tentang workspace yang tertutup.
- Pengaturan akun, notifikasi, undangan, dan masukan tidak ikut tertutup. Halaman kelas untuk peserta juga tidak, karena API tidak pernah memintanya; halaman staf kelas tetap tertutup.
- Begitu kode pertama diterima, `openWorkspacesAfterEnrolment()` membuka semua workspace di cache dan mengulang query yang tadi ditolak, jadi halaman yang dituju tidak sempat tampil tertutup lagi.

Pemilik tim yang mewajibkannya tidak bisa mematikan miliknya sendiri. `TwoFactorSection` membaca `required_by` dan menyebut nama timnya dengan tautan ke pengaturannya.

**Reset oleh admin.** Ada di detail pengguna, hanya untuk akun yang memakainya, bukan akun sendiri, dan bukan admin lain (perannya dicabut dulu). Dialognya menyebut akibatnya dan cara memastikan orangnya, ringkasan dari `docs/AUTHENTICATION.md#reset-oleh-admin` di sakala-api.

**Yang rahasia.** Secret, `otpauth_uri`, kode, dan kode cadangan hanya ada di state component langkah itu. Mutation tidak menerimanya sebagai variabel dan tidak mengembalikannya sebagai hasil (`read` dan `reveal` di `queries.ts`), karena TanStack Query menyimpan keduanya beberapa menit. Kode QR digambar di browser dengan `uqr`. Tidak satu pun ditulis ke storage, alamat, atau log. Yang disimpan hanya tanda di `sessionStorage` berisi ID akun dan waktu kode cadangan sebelumnya dibuat (`unseen-codes.ts`), bahwa kode cadangan diminta tetapi belum pernah tampil, misalnya karena jawabannya hilang di jalan. Pemberitahuannya baru muncul kalau `recovery_codes_generated_at` memang berubah, karena request yang tidak terjawab bisa juga tidak pernah sampai. Pengaktifan mengganti session, jadi orangnya bisa harus masuk lagi dulu; tanda itu membuat halaman akun memintanya membuat ulang kode cadangan.

### Pilihan Masuk dan Pengiriman Email

Halaman masuk, daftar, lupa kata sandi, dan Pengaturan membaca `GET /api/v1/auth/options` lewat `useAuthOptions()`. `src/lib/features/auth/availability.ts` mengubah jawabannya menjadi pilihan yang ditawarkan.

| Keadaan                                                  | Yang terjadi                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Masih memuat                                             | Skeleton. Pilihan yang bergantung pada flag belum muncul, jadi tidak ada yang tampil lalu hilang.                                                       |
| `email_delivery_enabled: false`                          | Daftar lewat email, "Lupa Kata Sandi?", kirim ulang verifikasi, dan ganti email disembunyikan, dengan penjelasan yang menyebut provider yang berfungsi. |
| `providers.google: false` atau `providers.github: false` | Provider itu tidak ditawarkan, termasuk bila tersimpan sebagai "Terakhir Digunakan".                                                                    |
| Request gagal                                            | Perilaku lama: semua pilihan tampil. Bila API menolak, `message` dari `EMAIL_DELIVERY_UNAVAILABLE` ditampilkan apa adanya.                              |

Login dengan email dan kata sandi tetap ditawarkan saat email mati, karena akun yang sudah terverifikasi masih bisa memakainya tanpa email.

### Halaman dari Tautan Email

| Route                           | Datang dari                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `/email-verified?status=`       | Link verifikasi. `status` selain `success` dan `error` tidak diklaim sebagai hasil apa pun. |
| `/email-changed?status=`        | Link konfirmasi ganti email, dengan aturan `status` yang sama.                              |
| `/reset-password?token=&email=` | Link reset. Keduanya dibaca sekali ke memori, lalu dihapus dari address bar.                |
| `/verify-email?`                | Link verifikasi, bila API memakai tombol konfirmasi. Lihat di bawah tabel.                  |
| `/confirm-email-change?`        | Link konfirmasi ganti email, dengan aturan yang sama.                                       |

Pemindai email membuka setiap tautan, jadi `/verify-email` dan `/confirm-email-change` tidak mengirim apa pun saat dibuka, disorot, atau di-prefetch. Hanya tombolnya yang mengirim `POST api/v1/public/email/verify` atau `.../change`, dengan query persis seperti yang diterima, tanpa body, cookie, atau token CSRF (gmedia/sakala-api#308, `SAKALA_EMAIL_LINK_CONFIRMATION_ENABLED`). Hasilnya tampil di `/email-verified` dan `/email-changed`, yang menggantikan entri riwayatnya, sehingga query bertanda tangan itu hilang dari address bar. `campus=1` di query berarti tombolnya juga menyalakan verifikasi kampus; halaman wajib menyebutnya di dekat tombol, juga saat mencoba lagi, dan hasilnya dibawa sebagai `campus=verified` atau `campus=refused`. Selama flag di API mati, tidak ada tautan yang membuka kedua halaman ini.

Query itu berlaku sebagai kredensial. Jangan disimpan di storage, ditulis ke log, atau dimasukkan ke alamat lain. Halamannya tidak mengirim Referer: daftar alamatnya di `src/lib/config/no-referrer.ts`, dan `docker/Caddyfile` harus memuat daftar yang sama.

Token reset tidak boleh disimpan di storage atau ditulis ke log. Tautan kelas (`/kelas/gabung/{token}`, ADR-026) bisa dibuka tanpa sesi. Kalau orangnya perlu masuk dulu, token disimpan di `sessionStorage` tab itu dan `returnTo` hanya `/kelas/gabung`, supaya token tidak ikut ke `return_url` OAuth di API, ke `localStorage`, atau ke alamat halaman login; `/kelas/gabung` mengambilnya sekali lalu menghapusnya. Akibatnya, memuat ulang halaman reset menghilangkan token, dan halaman meminta user mengambil tautan baru.

Teks lupa kata sandi dan kirim ulang verifikasi selalu generik ("kalau email ini terdaftar..."), mengikuti API yang menjawab sama untuk email terdaftar maupun tidak. Aturan kata sandi di UI hanya minimal 8 karakter, sesuai `Password::defaults()` di `sakala-api`.

### Logout

`useLogout()` (`src/lib/features/auth/mutations.ts`) memanggil `queryClient.clear()` setelah logout success, ini menghapus seluruh cache TanStack Query.
