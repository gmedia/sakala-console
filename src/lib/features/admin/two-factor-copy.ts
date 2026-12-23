import { formatWibDate } from './format';

/** Two-factor authentication in the admin area: what admins must do, and what a reset does. */
export const ADMIN_TWO_FACTOR_COPY = {
	/** The name of the setting, the same as in the account settings. */
	name: 'Verifikasi dua langkah',

	// The page an admin without it gets instead of the admin area
	gateTitle: 'Aktifkan verifikasi dua langkah',
	gateLead: 'Area admin hanya terbuka untuk admin yang memakainya.',
	gateBody: 'Siapkan HP-mu, sekitar 2 menit. Setelah selesai, kamu kembali ke halaman ini.',
	gateAction: 'Aktifkan sekarang',
	gateLeave: 'Buka proyek',
	gateCheck: 'Sudah aktif? Periksa lagi',
	gateChecking: 'Memeriksa...',
	gateStillOff: 'Belum aktif di akun ini.',

	// The user list and detail
	on: 'Aktif',
	off: 'Belum aktif',
	since: (date: string) => `Sejak ${date}`,
	onSince: (date: string) => `Aktif sejak ${date}`,

	promoteWithout:
		'Akun ini belum memakai verifikasi dua langkah, jadi area admin baru terbuka setelah pemiliknya mengaktifkannya.',

	// The reset
	reset: 'Reset verifikasi dua langkah',
	resetZone: 'Untuk pemilik yang kehilangan HP dan semua kode cadangannya.',
	resetAdminFirst:
		'Verifikasi dua langkah admin baru bisa direset setelah peran adminnya dicabut. Kembalikan perannya setelah pemiliknya mengaktifkannya lagi.',
	resetTitle: 'Reset verifikasi dua langkah?',
	resetConsequence:
		'Sampai pemiliknya mengaktifkannya lagi, akun ini terbuka hanya dengan kata sandi, GitHub, atau Google.',
	resetEffects: [
		'Akun ini dikeluarkan dari semua perangkat.',
		'Semua token API-nya dicabut, jadi CLI dan CI yang memakainya berhenti.',
		'Kata sandinya tidak berubah, dan pemiliknya diberi tahu.'
	],
	verifyTitle: 'Pastikan dulu ini pemiliknya',
	verify: (emailVerifiedAt: string | null) => [
		'Tulis email baru ke alamat akun ini berisi kode acak, lalu minta kodenya dikirim balik. Jangan membalas email yang masuk.',
		'Minta satu bukti lagi di luar email, misalnya tatap muka atau video call.',
		emailVerifiedAt
			? `Lihat Aktivitas terbaru. Email akun ini diverifikasi ${formatWibDate(emailVerifiedAt)}; kalau itu baru saja, tahan dulu resetnya.`
			: 'Lihat Aktivitas terbaru. Kalau ada yang tidak dikenali pemiliknya, tahan dulu resetnya.',
		'Jangan pernah meminta kata sandi, kode autentikator, atau kode cadangan.'
	],
	resetReasonHint:
		'Tulis cara kamu memastikan orangnya dan nomor tiketnya, tanpa email atau data pribadi lain. Alasan ini masuk audit log.',
	resetDone: (name: string) =>
		`Verifikasi dua langkah ${name} direset. Minta pemiliknya segera masuk, mengganti kata sandi, lalu mengaktifkannya lagi.`
} as const;
