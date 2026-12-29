# Testing

Salin `.env.example` menjadi `.env` dan pasang Chromium sekali per mesin, lalu jalankan test sesuai kebutuhan. Test tidak butuh `sakala-api`, karena API-nya di-mock.

```bash
pnpm exec playwright install chromium

pnpm test:unit        # Vitest di Node
pnpm test:component   # Vitest Browser dengan Chromium
pnpm test:e2e         # Playwright, build dan preview otomatis
```

## Unit

Gunakan Vitest node untuk utility, parsing, API error mapping, query key, dan logic tanpa browser.

Schema workspace diuji terhadap respons asli sakala-api di `tests/fixtures/workspaces`, yang dibaca lewat `src/lib/testing/workspace-fixtures.ts`. Component test dan mock e2e (`tests/e2e/fixtures/workspaces.ts`) memakai fixture yang sama, jadi bentuk respons dan pesan error-nya tidak dikarang ulang.

Schema database diuji dengan cara yang sama terhadap `tests/fixtures/databases`, lewat `src/lib/testing/database-fixtures.ts`. `errorFromDatabaseFixture()` ikut membawa field tambahan penolakan (`limit`, `projects`, `database_region`) ke `ApiError.details`. Mock e2e `tests/e2e/fixtures/databases.ts` memakai fixture yang sama dan menyimpan perubahan di memori, jadi buat, pasang, lepas, dan hapus terlihat di baca berikutnya seperti di API.

Schema pemakaian diuji dengan cara yang sama terhadap `tests/fixtures/usage`, lewat `src/lib/testing/usage-fixtures.ts`. Fixture itu diambil dari sakala-api main 536af89 (#288) lewat test Pest sekali jalan; notifikasi, preferensi, dan berhenti berlangganan kategori `quota` dari a25d668 (#289). `usage.json` satu bulan yang memuat setiap jenis hari: tidak tercatat, belum dihitung, kurang lengkap, masih bisa berubah, dan nol sungguhan. Mock e2e-nya `tests/e2e/fixtures/usage.ts`, dengan jam yang dibekukan di 3 Februari 2027.

Schema bucket diuji dengan cara yang sama terhadap `tests/fixtures/buckets`, lewat `src/lib/testing/bucket-fixtures.ts`. Fixture itu diambil dari branch gmedia/sakala-api#204 lewat test Pest sekali jalan yang tidak di-commit ke API, termasuk penolakan dengan field tambahannya (`limit`, `limit_mb`, `current_mb`, `requested_mb`, `bucket`). Mock e2e `tests/e2e/fixtures/buckets.ts` memakai fixture yang sama dan menyimpan perubahan di memori.

Schema worker dan jadwal (ADR-022) diuji terhadap `tests/fixtures/workloads`, lewat `src/lib/testing/workload-fixtures.ts`. Fixture itu diambil dari sakala-api main ea7287b lewat test Pest sekali jalan yang tidak di-commit, dengan flag menyala kecuali yang berakhiran `-off`. Test aturan form membandingkan pesan Console dengan pesan validasi API di fixture, jadi perbedaan kata ketahuan. Mock e2e `tests/e2e/fixtures/workloads.ts` memakai fixture yang sama dan menyimpan perubahan di memori.

Schema Valkey (ADR-023) diuji terhadap `tests/fixtures/valkeys`, lewat `src/lib/testing/valkey-fixtures.ts`. Fixture itu diambil dari sakala-api main fc93ff9 lewat test Pest sekali jalan yang tidak di-commit, dengan flag menyala kecuali yang berakhiran `-off`, termasuk penolakan dengan field tambahannya (`limit`, `limit_mb`, `current_mb`, `requested_mb`, `valkey`, `projects`). Mock e2e `tests/e2e/fixtures/valkeys.ts` memakai fixture yang sama, menyimpan perubahan di memori, dan menjawab 404 untuk semua endpoint Valkey selama flag mati.

Tombol di balik tautan email diuji terhadap `tests/fixtures/email-links`, lewat `src/lib/testing/email-link-fixtures.ts`. Fixture itu diambil dari branch gmedia/sakala-api#308 (b1b9452) lewat test Pest sekali jalan yang tidak di-commit. `tests/e2e/email-links.spec.ts` memeriksa bahwa membuka halaman tidak mengirim apa pun dan query bertanda tangannya tidak bocor; `EMAIL_LINK_SCREENSHOTS=folder` menyimpan tangkapan layarnya.

Schema custom domain (ADR-024) diuji terhadap `tests/fixtures/domains`, lewat `src/lib/testing/domain-fixtures.ts`. Fixture itu diambil dari sakala-api main 4943fbd lewat test Pest sekali jalan yang tidak di-commit, dengan resolver DNS palsu milik API dan flag menyala kecuali yang berakhiran `-off`; 429 menyimpan `Retry-After` di `headers`. Test nama domain membandingkan pesan Console dengan pesan validasi API di fixture. Mock e2e `tests/e2e/fixtures/domains.ts` memakai fixture yang sama, menyimpan perubahan di memori, dan menjawab 404 untuk semua endpoint domain selama flag mati.

Schema verifikasi email kampus (ADR-025) diuji terhadap `tests/fixtures/campus`, lewat `src/lib/testing/campus-fixtures.ts`. Fixture itu diambil dari sakala-api main bda5a5f lewat test Pest sekali jalan yang tidak di-commit, dengan flag menyala kecuali yang berakhiran `-off`, termasuk penolakan per kode, profil kampus dengan field dasar `null`, dan jawaban `422` saat `PATCH` mengirim `null` untuk field itu. Berkas `status-offer*` diambil dengan cara yang sama dari sakala-api 0358aa0 (#306). Mock e2e `tests/e2e/fixtures/campus.ts` memakai fixture yang sama, menyimpan status di memori (kirim kode, konfirmasi dengan `MOCK_CODE`, lepas), dan menjawab 404 selama flag mati.

Schema Sakala Learn (ADR-026) diuji terhadap `tests/fixtures/learn`, lewat `src/lib/testing/learn-fixtures.ts`. Fixture itu diambil dari sakala-api main ed468ed lewat test Pest sekali jalan yang tidak di-commit, dengan flag menyala kecuali yang berakhiran `-off`, termasuk setiap penolakan dengan field tambahannya, staf, daftar peserta dengan keempat status, pratinjau CSV dengan semua kode isu, dan batas email harian. Mock e2e `tests/e2e/fixtures/learn.ts` memakai fixture yang sama dan menyimpan kelas, tautan, staf, daftar peserta, dan undangannya di memori; sisi peserta mulai tanpa sesi, masuk lewat form email, lalu bergabung.

Schema laporan penyalahgunaan dan banding diuji terhadap `tests/fixtures/abuse`, lewat `src/lib/testing/abuse-fixtures.ts`. Fixture itu diambil dari sakala-api 374c57d (#294 dan #295) lewat test Pest sekali jalan yang tidak di-commit, termasuk setiap penolakan. Fixture `detector-*` diambil dengan cara yang sama dari sakala-api main d2e7c53 (#296), dari detektor yang benar-benar dijalankan.

Schema verifikasi dua langkah diuji terhadap `tests/fixtures/two-factor`, lewat `src/lib/testing/two-factor-fixtures.ts`. Fixture itu diambil dari sakala-api main a9bc30a (#285), dan yang tidak berubah sejak itu dari #278 (14e8649), lewat test Pest sekali jalan yang tidak di-commit; berkas `team-*` diambil dari main 0476b91 (#292); secret dan kode cadangan acaknya diganti contoh dari dokumen kontrak dan kode bertuliskan `C0NT0`. Mock e2e `tests/e2e/fixtures/two-factor.ts` memakai fixture yang sama dan menyimpan akun dan session di memori.

## Component

Gunakan Vitest Browser + Playwright untuk behavior component yang membutuhkan DOM. Jangan menguji detail class visual yang mudah berubah; uji role, label, state, dan interaction.

Import ikon satu per satu (`phosphor-svelte/lib/Check`), dan ESLint menolak import dari barrel. Barrel `phosphor-svelte` di-prebundle Vite menjadi 20 MB JavaScript, dan dengan cache Vite yang kosong, seperti di CI, renderer Chromium crash di 8 dari 10 run dengan pesan `Browser connection was closed`. Kalau pesan itu muncul di mesinmu, cek dulu apakah ada import dari barrel. Untuk mengulang kondisi CI, hapus `node_modules/.vite` lalu jalankan `pnpm test:component`.

## End-to-End

Gunakan Playwright untuk user flow bernilai tinggi: login redirect, protected route, create project, deployment progress, dan error recovery. API dapat di-mock pada console test sampai integration environment tersedia.

Mock harus memakai bentuk respons API yang sebenarnya, bukan bentuk yang paling rapi. Misalnya PHP mengirim map kosong sebagai `[]`, jadi `metadata` di fixture event ditulis `[]`, bukan `null`. Mock yang terlalu rapi pernah meloloskan timeline yang rusak di semua deployment sungguhan.

CI memasang Chromium sekali, lalu menjalankan unit, component, build, dan E2E test.

`tests/e2e/a11y-floor.spec.ts` membuka semua route di lebar 320, 768, 1024, 1280, dan 1366 px, dengan data biasa dan string sangat panjang, lalu mengukur DOM yang benar-benar dirender lewat `tests/e2e/fixtures/dom-audit.ts`: tidak ada yang melewati viewport, kontras teks 4,5:1, tepi input 3:1, target minimal 24 px (44 px untuk aksi utama di bawah 768 px), satu `h1`, satu `main`, dan `<title>` sendiri. Spec yang sama berjalan lewat keyboard: skip link, focus trap drawer, focus yang terlihat, dan debounce pencarian.

`tests/e2e/runtime-config.spec.ts` mengganti `/runtime-config.js` dan memastikan bundle hasil build memanggil API yang disebut di sana. Entrypoint container diuji tanpa Docker di `src/lib/config/entrypoint.spec.ts`, dan terhadap image sungguhan lewat `tests/container/runtime-config.sh` (butuh Docker, tidak dijalankan CI; tambahkan `BROWSER=1` untuk cek Chromium). Skrip yang sama memastikan file yang tidak ada di bawah `/_app/` dijawab `404` tanpa `text/html`, sementara deep link tetap mendapat `index.html` dengan `Cache-Control: no-cache`.

`tests/e2e/databases.spec.ts` menjalankan perjalanan database: daftar dan status, buat (termasuk penolakan kuota), pasang dan lepas, hapus yang diblokir, kredensial per peran, rotasi password, extension, sisi proyek, dan audit DOM di 320 dan 1280 px. Screenshot untuk PR ditulis kalau `DATABASE_SCREENSHOTS` berisi folder tujuan, misalnya `DATABASE_SCREENSHOTS=/tmp/console-databases-screens pnpm test:e2e tests/e2e/databases.spec.ts`; tanpa itu test screenshot dilewati.

`tests/e2e/database-exports.spec.ts` menjalankan unduh isi database: minta, tunggu, dan unduh lewat keyboard dengan dua kali konfirmasi, tautan yang tidak tertinggal di halaman, riwayat, storage, atau console, polling yang berhenti, flag mati, API lama, dan viewer tanpa satu pun request, admin di luar workspace (pilot-limits `403`, seperti API-nya) yang daftar workspace-nya tidak dibaca ulang, petunjuk di dialog hapus database dan hapus akun, serta audit DOM setiap keadaan dan dialog di 320, 360, dan 1280 px. Screenshot ditulis kalau `DATABASE_EXPORT_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/buckets.spec.ts` menjalankan perjalanan bucket: kapan menu Bucket muncul (API tanpa bucket, kuota 0, server tanpa penyimpanan), daftar dan kuota, buat (juga dari proyek dengan `project_id`), pasang, secret key per peran, rotasi dengan redeploy dan status `unknown`, ubah kuota, lepas lalu hapus, tab Variabel, dan audit DOM di 320 dan 1280 px. Screenshot ditulis kalau `BUCKET_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/workers.spec.ts` dan `tests/e2e/schedules.spec.ts` menjalankan perjalanan ADR-022: flag mati (tidak ada yang baru dan tidak ada request), daftar worker dengan crash, tambah worker dari saran Laravel dengan keyboard, viewer, filter proses di log, daftar dan buat jadwal dengan pratinjau WIB, riwayat run dengan run gagal dan terlewat, log run, Run now dan penolakannya, Stop run, jadwal yang dijeda otomatis, 320 px, dan audit DOM di 320 dan 1280 px. Screenshot ditulis kalau `WORKLOAD_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/valkeys.spec.ts` menjalankan perjalanan Valkey: kapan menu Valkey muncul (flag mati tanpa request apa pun, kuota 0, server tanpa node Valkey), daftar dengan peringatan memori dan status dikunci, halaman buat (juga dari proyek dengan `project_id`, penolakan kuota, dan lewat keyboard), pasang dan penolakan beda server, password per peran, rotasi dengan redeploy dan status `unknown`, ubah ukuran, lepas lalu hapus, tab Variabel (variabel tersembunyi, saran Laravel, pasang dan lepas dari proyek, redeploy yang ditolak), dan audit DOM di 320 dan 1280 px. Screenshot ditulis kalau `VALKEY_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/domains.spec.ts` menjalankan perjalanan custom domain: flag mati (tidak ada yang baru dan tidak ada request), tambah subdomain dengan URL tempelan dan salin record, petunjuk apex dengan "Pakai www", penolakan sebelum dan sesudah dikirim, kuota penuh dan nol, keyboard, hasil per pemeriksaan, DNS error, "Periksa sekarang" sampai aktif dan 429, semua state sesudah ditambahkan (satu kalimat per state), hapus, viewer, alamat proyek di header dan Ringkasan, halaman admin (filter, nonaktifkan dengan alasan, aktifkan lagi, flag mati), dan audit DOM di 320 dan 1280 px. Screenshot ditulis kalau `DOMAIN_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/campus.spec.ts` menjalankan perjalanan verifikasi kampus: flag mati (tab tidak ada dan tidak ada request), kirim kode, kode yang bukan 6 angka ditolak sebelum dikirim, kode salah, terverifikasi, setiap penolakan per kode di tempatnya, verifikasi ulang mulai 60 hari sebelum berakhir (jam browser dipasang dengan `page.clock`), lepas verifikasi lewat dialog, dicabut, profil admin yang menang, dan sisi admin (menu dan halaman hanya dengan flag menyala, filter, cabut, izinkan klaim ulang, domain institusi, detail pengguna, profil kampus yang tidak bisa dihapus dan field kosongnya tidak dikirim). Ajakan di daftar proyek diuji dari kartu sampai form yang sudah terisi, disembunyikan, dan diaudit di 320 dan 1280 px; screenshot ditulis kalau `CAMPUS_SCREENSHOTS` berisi folder tujuan. Audit DOM di 320 dan 1440 px untuk halaman barunya ada di `tests/e2e/page-templates.spec.ts`.

`tests/e2e/two-factor.spec.ts` menjalankan verifikasi dua langkah: aktifkan (dengan step-up, kode salah, dan kode cadangan yang diunduh), masuk dengan kode dan dengan kode cadangan, matikan, pendaratan GitHub dan Google, muat ulang dan batal, flag mati, serta audit DOM setiap langkah di 320 px (layar sentuh) dan 1280 px. Test pertamanya juga memastikan tidak ada yang rahasia tertinggal di halaman, storage, atau log, dan tidak ada request ke pihak ketiga. Screenshot ditulis kalau `TWO_FACTOR_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/two-factor-admin.spec.ts` menjalankan tempat lain yang dijaganya: buat dan buat ulang token API dengan step-up (batal tidak menghapus isian), admin yang belum mengaktifkan diarahkan lalu kembali ke halaman yang dituju tanpa area admin sempat tampil, server yang baru mewajibkan saat Overview terbuka (polling berhenti), reset oleh admin, sesi yang berakhir di tengah aksi, serta audit DOM di 320 px (layar sentuh) dan 1280 px. Folder screenshot-nya sama.

`tests/e2e/two-factor-team.spec.ts` menjalankan kewajiban di tim, dengan `tests/e2e/fixtures/two-factor-team.ts` yang menolak semua request tentang tim itu selama akunnya belum memenuhi dan mencatat setiap penolakan: pemilik mewajibkan lalu berhenti dengan step-up, pemilik yang harus mengaktifkan miliknya dulu, anggota yang membuka tautan proyek lalu mengaktifkan dan kembali ke tautan itu tanpa isi yang sempat tampil, workspace tertutup yang tidak ditanya apa pun, kewajiban yang datang saat halaman proyek terbuka (polling berhenti), pindah workspace, keluar dari tim, undangan, serta audit DOM di 320 px (layar sentuh) dan 1280 px. Folder screenshot-nya juga `TWO_FACTOR_SCREENSHOTS`.

`tests/e2e/learn.spec.ts` menjalankan perjalanan Kelas: flag mati (tidak ada menu dan tidak ada request kelas), tim tanpa kuota kelas, pengajar membuat kelas lalu membuat, menyalin ulang setelah muat ulang, mengganti, dan mencabut tautan, kuota penuh, hapus kelas kosong dan alasan kelas berisi peserta, mentor yang hanya membaca, ruang peserta yang dibuka pengajar sebagai pengamat, dan tim host yang tidak bisa dihapus. Sisi peserta: halaman gabung dengan `Referrer-Policy: no-referrer` dan meta tag-nya, membuka tautan tanpa sesi, masuk (token menunggu di `sessionStorage`, bukan di alamat login), NIM, bergabung, lalu masuk ruang kelas; tidak ada request ke pihak ketiga dan tidak ada `Referer`; ruang kelas tanpa tombol kelola; dan setiap penolakan. Header yang sama di image diuji `tests/container/runtime-config.sh` dengan Caddy sungguhan. `tests/e2e/learn-roster.spec.ts` menjalankan irisan kedua: unggah CSV, pratinjau, undang, lalu daftar menampilkan Diundang; batas email harian dengan `remaining`; kirim ulang dan cabut undangan; filter status lewat alamat; mentor tanpa tombol; tambah staf dari anggota tim, pengajar terakhir, dan `CLASSROOM_LAST_TEACHER`; serta halaman gabung untuk undangan email. Audit DOM di 320 dan 1440 px untuk halaman barunya ada di `tests/e2e/page-templates.spec.ts`, lewat daftar halaman bersama `tests/e2e/fixtures/learn-pages.ts`. Screenshot ditulis kalau `LEARN_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/learn-lifecycle.spec.ts` menjalankan akhir kelas (irisan C5 dan C6), dengan fixture yang diambil dari branch integrasi sakala-api #237, #238, dan #240 (5450ba3) lewat test Pest sekali jalan yang tidak di-commit, disimpan di memori oleh `tests/e2e/fixtures/learn-lifecycle.ts`: pemberitahuan ruang kelas yang selesai atau dikeluarkan, pindah proyek ke workspace pribadi (kuota tidak muat lalu berhasil, setiap alasan `PROJECT_MOVE_BLOCKED`), deploy yang ditolak kelas, posisi antrean, pengajar mengakhiri lalu membuka lagi kelas, masa arsip yang terlalu pendek, kelas yang diakhiri admin dan yang datanya dihapus, mengeluarkan peserta, survei pengajar, walk keyboard, serta admin (akhiri, tunjuk pengajar, cabut pengajar terakhir, filter daftar, metrik kelas, masukan survei, field host di profil batas). Audit DOM di 320 dan 1440 px untuk halaman barunya ada di `tests/e2e/page-templates.spec.ts` lewat `LIFECYCLE_PAGES`, dan screenshot ditulis kalau `LEARN_SCREENSHOTS` berisi folder tujuan.

`tests/e2e/abuse.spec.ts` menjalankan laporan penyalahgunaan dan banding: antrean dan filter, jalur mendesak di 320 px (buka, lihat, tangguhkan), isi laporan yang bermusuhan, identitas pelapor yang tidak keluar dari halaman, triase, catat laporan, sisi proyek per peran, dan flag mati atau tidak dikenal API. Setiap keadaan diaudit dengan `auditDom()` di 320 dan 1280 px; `ABUSE_SCREENSHOTS=<folder>` menyimpan gambarnya.

`tests/e2e/admin.spec.ts` menjalankan perjalanan utama area admin terhadap `tests/e2e/fixtures/admin.ts`, mock yang menyajikan respons asli API dari `tests/fixtures/admin`, termasuk penolakan untuk akun bukan admin. Spec yang sama mengukur semua halaman admin di 320 dan 1280 px dengan `auditDom`.

Token warna diuji terpisah di `src/lib/design-tokens.spec.ts`, jadi perubahan nilai di `app.css` yang menjatuhkan kontras gagal tanpa perlu browser.

## Tip: host dengan jaringan tidak stabil

Ini opsional. Kalau jaringan host sering putus dan test browser ikut gagal, jalankan test di network namespace yang hanya punya loopback, dengan batas waktu supaya tidak menggantung:

```bash
timeout 400 unshare -rn bash -c 'ip link set lo up; exec pnpm -s test:component'
```

Perintah yang sama berlaku untuk `test:e2e`, dengan syarat folder `build/` sudah ada dan server preview dijalankan di namespace yang sama. Instalasi Chromium tetap perlu dilakukan di luar namespace, karena di dalamnya tidak ada internet.
