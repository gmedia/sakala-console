import { formatDate } from '$lib/utils/date';

/**
 * The words of two-factor authentication, written for someone who never used it. "Verifikasi dua
 * langkah", "aplikasi autentikator", and "kode cadangan" are the only names for the three things.
 */
export const TWO_FACTOR_COPY = {
	title: 'Verifikasi dua langkah',

	// The code field, at login and in the step-up dialog.
	codeLabel: 'Kode 6 angka',
	codeHint: 'Dari aplikasi autentikator di HP-mu.',
	codeMissing: 'Isi 6 angka yang tampil di aplikasi autentikator.',
	codeMalformed: 'Kodenya harus 6 angka, misalnya 123456.',
	recoveryCodeLabel: 'Kode cadangan',
	recoveryCodeHint: 'Contoh: 7K2QM-X9D4T. Setiap kode hanya bisa dipakai sekali.',
	recoveryCodeMissing: 'Isi salah satu kode cadanganmu.',
	recoveryCodeMalformed: 'Kode cadangan berisi 10 huruf dan angka, misalnya 7K2QM-X9D4T.',
	useRecoveryCode: 'Pakai kode cadangan',
	useCode: 'Pakai kode dari aplikasi',

	// /login/verifikasi
	challengeLead: 'Satu langkah lagi untuk masuk ke akunmu.',
	challengeSubmit: 'Verifikasi dan masuk',
	challengeSubmitting: 'Memeriksa...',
	challengeFailed: 'Kode belum bisa diperiksa. Coba lagi.',
	challengeLoading: 'Memuat verifikasi',
	challengeLoadFailed: 'Halaman verifikasi belum bisa dimuat.',
	remaining: (time: string) => `Selesaikan dalam ${time}.`,
	remainingLow: 'Sisa waktu kurang dari 1 menit.',
	waitButton: (time: string) => `Coba lagi dalam ${time}`,
	rateLimited: (time: string) => `Terlalu banyak percobaan. Coba lagi dalam ${time}.`,
	rateLimitedPastExpiry: (time: string) =>
		`Terlalu banyak percobaan. Tunggu ${time}, lalu masuk lagi dari awal.`,
	cancelLogin: 'Batal, kembali ke halaman masuk',
	expiredTitle: 'Masuk lagi dari awal',
	expiredBody:
		'Proses masuk ini sudah tidak berlaku. Demi keamanan, kode harus diisi dalam 5 menit.',
	loginAgain: 'Masuk lagi',
	troubleLabel: 'Kode ditolak atau HP hilang?',
	trouble: [
		'Kode berganti setiap 30 detik. Pakai yang sedang tampil, dan pastikan jam HP-mu diatur otomatis.',
		'HP hilang atau aplikasinya terhapus? Pakai salah satu kode cadangan yang kamu simpan.'
	],
	/** Followed by a link to the terms (`PUBLIC_TERMS_URL`), whose Kontak section has the address. */
	troubleNoCodes:
		'Kode cadangan juga tidak ada? Tulis ke admin Sakala dari alamat email akunmu. Alamatnya ada di bagian Kontak',
	troubleTerms: 'Syarat Layanan',

	// Akun dan keamanan
	on: 'Aktif',
	off: 'Belum aktif',
	offLead: 'Setiap masuk, Sakala juga meminta kode dari HP-mu.',
	turnOn: 'Aktifkan',
	starting: 'Menyiapkan...',
	startFailed: 'Verifikasi dua langkah belum bisa disiapkan. Coba lagi.',
	notAvailable: 'Verifikasi dua langkah sedang tidak bisa diaktifkan.',
	onSince: (date: string) => `Aktif sejak ${formatDate(date)}.`,
	codesLeft: (left: number, total: number) => `${left} dari ${total} kode cadangan tersisa`,
	codesLow: 'Kode cadanganmu tinggal sedikit. Buat yang baru sebelum habis.',
	codesGone: 'Kode cadanganmu habis. Tanpa itu, kamu tidak bisa masuk kalau HP hilang.',
	loadFailed: 'Status verifikasi dua langkah belum bisa dimuat.',
	retry: 'Coba lagi',
	learnTopic: 'verifikasi dua langkah',
	learn: [
		'Kata sandi yang bocor saja tidak cukup untuk membuka akunmu, karena kodenya hanya ada di HP-mu.',
		'Kodenya dari aplikasi autentikator gratis, misalnya Google Authenticator, Microsoft Authenticator, atau Aegis. Aplikasi itu tidak butuh internet.',
		'Kode cadangan dipakai kalau HP hilang. Simpan di luar HP itu: tanpa keduanya, akunmu bisa terkunci.'
	],
	learnNewPhone: 'Ganti HP? Matikan dulu dari sini, lalu aktifkan lagi di HP yang baru.',
	learnNewPhoneRequired:
		'Ganti HP? Pindahkan akunnya dengan fitur transfer di aplikasi autentikator yang lama.',

	// Enrolment
	enrolLead: 'Tiga langkah, sekitar 2 menit. Siapkan HP-mu.',
	installTitle: 'Pasang aplikasi autentikator di HP',
	installBody:
		'Google Authenticator, Microsoft Authenticator, atau Aegis, dari Play Store atau App Store. Sudah punya? Lanjut.',
	scanTitle: 'Tambahkan akun Sakala',
	scanBody: 'Di aplikasi itu, tekan tambah (+), lalu pindai kode QR ini.',
	openApp: 'Buka di aplikasi autentikator',
	qrLabel: 'Kode QR untuk aplikasi autentikator',
	qrFailed: 'Kode QR belum bisa dibuat. Ketik kuncinya saja.',
	secretLabel: 'Tidak bisa memindai? Ketik kunci ini:',
	copySecret: 'Salin kunci',
	secretCopied: 'Kunci disalin. Tempel di aplikasi autentikator.',
	secretCopyFailed: 'Browser menolak akses clipboard. Pilih kuncinya lalu salin manual.',
	secretWarning: 'Jangan bagikan kode QR atau kunci ini ke siapa pun.',
	enterTitle: 'Masukkan kode yang tampil',
	confirm: 'Aktifkan verifikasi',
	confirming: 'Memeriksa...',
	confirmFailed: 'Kode belum bisa diperiksa. Coba lagi.',
	enrolmentExpired: 'Kode QR tadi sudah tidak berlaku. Tekan Aktifkan untuk membuat yang baru.',
	enrolmentLeaving:
		'Kodemu sedang diperiksa. Kode cadangan hanya tampil sekali, di sini, setelah pemeriksaan selesai.',
	leaveAnyway: 'Pergi saja',
	/** Turned on, but the answer with the recovery codes never arrived. */
	codesNeverSeen:
		'Verifikasi dua langkah sudah aktif, tapi kode cadangannya belum sempat tampil. Buat ulang kode cadangan sekarang.',
	confirmUnanswered:
		'Jawaban server tadi tidak sampai. Kalau statusnya sudah Aktif, buat ulang kode cadangan sekarang.',
	alreadyOn: 'Verifikasi dua langkah ternyata sudah aktif di akun ini.',
	alreadyOff: 'Verifikasi dua langkah ternyata sudah tidak aktif di akun ini.',
	cancel: 'Batal',

	// Recovery codes, shown once
	codesTitle: 'Simpan kode cadangan',
	codesTurnedOn:
		'Verifikasi dua langkah sudah aktif. Perangkat lain perlu masuk lagi. Sekarang simpan kode ini.',
	codesReplaced: 'Kode cadangan yang lama sudah tidak berlaku. Ganti dengan yang ini.',
	codesUse:
		'Kalau HP-mu hilang, masuk dengan salah satu kode ini. Setiap kode hanya sekali pakai, dan daftar ini tidak ditampilkan lagi.',
	codesWhere: 'Simpan di luar HP itu: pengelola kata sandi, atau dicetak.',
	codesList: 'Kode cadangan',
	copyCodes: 'Salin semua',
	copied: 'Tersalin',
	codesCopied: 'Kode cadangan disalin. Simpan di tempat yang aman.',
	codesCopyFailed: 'Browser menolak akses clipboard. Unduh, atau pilih kodenya lalu salin manual.',
	download: 'Unduh .txt',
	saved: 'Kode cadangan ini sudah kusimpan.',
	savedRequired: 'Simpan dulu kodenya, lalu centang kotak ini.',
	done: 'Selesai',
	leaveUnsaved:
		'Kode cadangan ini belum disimpan dan tidak bisa ditampilkan lagi. Kalau kamu pergi, kamu harus membuat yang baru.',
	fileTitle: 'Kode cadangan Sakala',
	fileUse: 'Setiap kode hanya bisa dipakai sekali, saat aplikasi autentikator tidak ada.',

	// Managing it
	regenerate: 'Buat ulang kode cadangan',
	regenerateTitle: 'Buat ulang kode cadangan?',
	regenerateBody: 'Semua kode cadangan yang lama langsung tidak berlaku.',
	regenerateConfirm: 'Buat ulang',
	regenerating: 'Membuat kode...',
	regenerateFailed: 'Kode cadangan belum dibuat ulang. Coba lagi.',
	regenerateUnanswered:
		'Jawaban server tidak sampai, dan kode cadangan yang lama mungkin sudah tidak berlaku. Buat ulang sekali lagi.',
	turnOff: 'Matikan',
	turnOffTitle: 'Matikan verifikasi dua langkah?',
	turnOffEffects: [
		'Akunmu kembali bisa dibuka tanpa kode dari HP.',
		'Semua perangkat dikeluarkan, termasuk yang ini. Kamu perlu masuk lagi.',
		'Semua token API dicabut, jadi CLI dan CI yang memakainya berhenti.'
	],
	turnOffNoReturn: 'Untuk saat ini, setelah dimatikan kamu tidak bisa mengaktifkannya lagi.',
	turnOffConfirm: 'Matikan',
	turningOff: 'Mematikan...',
	turnOffFailed: 'Verifikasi dua langkah belum dimatikan. Coba lagi.',
	/** Accounts that must have it (`required`): admins. */
	requiredOff: 'Akun admin wajib memakainya. Area admin terbuka setelah ini aktif.',
	requiredOn: 'Wajib untuk akun admin, jadi tidak bisa dimatikan.',
	disableRefused: 'Tidak dimatikan: akun admin wajib memakai verifikasi dua langkah.',
	backToAdmin: 'Kembali ke area admin',
	/** Owners of teams that require it (`team_owner`). The names follow as links to the teams. */
	requiredByTeams: 'Tidak bisa dimatikan, karena tim yang kamu miliki mewajibkannya:',
	requiredByTeamsHow: 'Untuk mematikannya, berhenti mewajibkannya di pengaturan tim itu dulu.',
	/** The same while the names cannot be read. */
	requiredByUnknownTeams:
		'Tidak bisa dimatikan, karena tim yang kamu miliki mewajibkannya. Berhenti mewajibkannya di pengaturan tim itu dulu.',
	disableRefusedByTeams: 'Verifikasi dua langkah tidak dimatikan.',
	closedTeams: (names: string) => `Dibutuhkan untuk membuka ${names}.`,
	closedSeats: 'Dibutuhkan untuk membuka ruang peserta di kelasmu.',
	turnOffCloses: (names: string) =>
		`${names} mewajibkannya, jadi tertutup untukmu sampai kamu mengaktifkannya lagi.`,
	backToPage: 'Kembali ke halaman tadi',
	turnedOff: 'Verifikasi dua langkah sudah dimatikan. Masuk lagi untuk melanjutkan.',

	// Step-up
	stepUpTitle: 'Pastikan ini kamu',
	stepUpBody: 'Demi keamanan, konfirmasi dulu sebelum melanjutkan.',
	stepUpLoginBody:
		'Demi keamanan, masuk ulang dulu. Setelah kembali ke halaman ini, ulangi langkahnya.',
	stepUpUnsupported: 'Keluar, masuk lagi, lalu ulangi langkahnya.',
	stepUpPassword: 'Kata sandi saat ini',
	stepUpPasswordMissing: 'Isi kata sandimu.',
	stepUpConfirm: 'Konfirmasi',
	stepUpFailed: 'Konfirmasi belum berhasil. Coba lagi.'
} as const;

/** `45 detik`, `4 menit`: rounded up, so nobody is told a shorter wait than it is. */
export function formatWait(seconds: number): string {
	return seconds < 60
		? `${Math.max(Math.ceil(seconds), 1)} detik`
		: `${Math.ceil(seconds / 60)} menit`;
}
