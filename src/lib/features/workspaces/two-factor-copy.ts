/** A team that requires two-factor authentication of its members, as owners and members read it. */
export const TEAM_TWO_FACTOR_COPY = {
	title: 'Verifikasi dua langkah',

	// The owner's setting
	required: 'Wajib',
	optional: 'Tidak wajib',
	optionalLead: 'Anggota boleh membuka tim ini tanpa verifikasi dua langkah.',
	requiredLead: 'Tim ini hanya terbuka untuk anggota yang mengaktifkannya.',
	paused: 'Sedang tidak berlaku, karena verifikasi dua langkah dimatikan di server ini.',
	count: (enabled: number, total: number) =>
		enabled === total
			? 'Semua anggota sudah mengaktifkannya.'
			: `${enabled} dari ${total} anggota sudah mengaktifkannya.`,
	ownFirst: 'Aktifkan dulu di akunmu, supaya kamu tidak ikut kehilangan akses.',
	ownFirstAction: 'Aktifkan di akunku',
	unavailable: 'Verifikasi dua langkah sedang tidak tersedia, jadi belum bisa diwajibkan.',

	require: 'Wajibkan',
	requiring: 'Mewajibkan...',
	requireTitle: (team: string) => `Wajibkan verifikasi dua langkah di ${team}?`,
	losesAccess: (count: number) =>
		`Berlaku saat ini juga. ${count} anggota belum mengaktifkannya, dan tidak bisa membuka tim ini sampai mengaktifkannya:`,
	losesNothing: 'Berlaku saat ini juga. Semua anggota sudah mengaktifkannya.',
	losesUnknown:
		'Berlaku saat ini juga. Anggota yang belum mengaktifkannya tidak bisa membuka tim ini sampai mengaktifkannya.',
	andOthers: (count: number) => `dan ${count} lainnya`,
	tokensPause: 'Token API mereka untuk tim ini berhenti sementara, termasuk yang dipakai CI.',
	keepsRunning: 'Aplikasi yang berjalan dan auto-deploy tidak terganggu.',
	membersTold: 'Semua anggota diberi tahu.',
	requireFailed: 'Verifikasi dua langkah belum diwajibkan. Coba lagi.',

	stop: 'Berhenti mewajibkan',
	stopping: 'Menyimpan...',
	stopTitle: (team: string) => `Berhenti mewajibkan di ${team}?`,
	stopEffects: [
		'Anggota tanpa verifikasi dua langkah langsung bisa membuka tim ini lagi, begitu juga token API mereka.',
		'Verifikasi dua langkah di akun masing-masing tidak berubah.'
	],
	stopNoReturn: 'Untuk saat ini, setelah berhenti kamu tidak bisa mewajibkannya lagi.',
	stopFailed: 'Kewajibannya belum dicabut. Coba lagi.',

	// The member list, for owners
	memberOn: 'Verifikasi dua langkah aktif',
	memberOff: 'Verifikasi dua langkah belum aktif',

	// The page a member without it gets in place of the workspace
	closedTitle: 'Aktifkan verifikasi dua langkah',
	closedLead: (team: string) => `${team} mewajibkannya untuk semua anggota.`,
	closedSeatLead: 'Tim pengajar kelas ini mewajibkannya, jadi ruang peserta juga tertutup.',
	closedBody:
		'Siapkan HP-mu, sekitar 2 menit. Setelah selesai, kamu kembali ke halaman ini. Aplikasi yang sedang berjalan tidak terganggu.',
	closedAction: 'Aktifkan sekarang',
	closedCheck: 'Sudah aktif? Periksa lagi',
	closedChecking: 'Memeriksa...',
	closedStill: 'Belum aktif di akun ini.',
	closedCheckFailed: 'Statusnya belum bisa diperiksa. Cek koneksimu, lalu coba lagi.',
	closedLoading: 'Memuat workspace',
	openPersonal: 'Buka workspace pribadi',
	leave: 'Keluar dari tim',
	leaveLastOwner:
		'Kamu satu-satunya pemilik, jadi belum bisa keluar. Aktifkan verifikasi dua langkah dulu, lalu jadikan anggota lain pemilik.',

	// Elsewhere
	switcherClosed: 'Perlu verifikasi dua langkah',
	invitation:
		'Tim ini mewajibkan verifikasi dua langkah. Setelah bergabung, tim baru terbuka begitu kamu mengaktifkannya di akunmu, sekitar 2 menit.',
	invitationReady: 'Tim ini mewajibkan verifikasi dua langkah. Akunmu sudah memakainya.'
} as const;
