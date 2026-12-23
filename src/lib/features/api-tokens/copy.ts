import type { ApiTokenScope } from '$lib/api/resources/api-tokens';

/**
 * The words of the Token API tab, from the approved design (audit/DESIGN_API_TOKENS_CLI_2026-12-12.md,
 * section 5). Changed only where the real API shape differs; those places say so.
 */
export const API_TOKEN_COPY = {
	tabLabel: 'Token API',
	title: 'Token API',
	intro:
		'Token API dipakai CLI Sakala, CI, atau agent AI untuk membuka proyekmu tanpa Console. Perlakukan token seperti kata sandi.',
	emptyBody: 'Belum ada token. Buat satu kalau kamu ingin deploy atau membaca log dari terminal.',
	create: 'Buat token',
	creating: 'Membuat token...',
	cancel: 'Batal',
	loading: 'Memuat token API',
	loadFailed: 'Daftar token belum bisa dimuat.',
	retry: 'Coba lagi',

	formTitle: 'Token baru',
	nameLabel: 'Nama token',
	nameHint: 'Contoh: laptop-kampus atau github-actions. Hanya untuk kamu kenali.',
	nameRequired: 'Isi nama token.',
	nameTooLong: (max: number) => `Nama token paling banyak ${max} karakter.`,
	nameControl: 'Nama token tidak boleh berisi karakter kontrol.',
	workspaceLabel: 'Workspace',
	workspaceHint: 'Token hanya bisa membuka proyek di workspace ini.',
	/** After an option's name: tokens cannot be made for a workspace that is closed to the account. */
	workspaceClosed: 'perlu verifikasi dua langkah',
	workspaceRefused: (workspace: string) =>
		`${workspace} mewajibkan verifikasi dua langkah. Aktifkan dulu di Akun dan keamanan.`,
	workspacesFailed: 'Daftar workspace belum bisa dimuat.',
	scopesLabel: 'Izin',
	presetsLabel: 'Pilihan cepat',
	scopesRequired: 'Pilih paling tidak satu izin.',
	/** The design names the viewer role; the API's `minimum_role` lets any role be the reason. */
	scopeDisabled: (role: string) =>
		`Peranmu di workspace ini ${role}, jadi izin ini tidak tersedia.`,
	/** The design's disabled sentence, naming what the API refused. */
	scopeRefused: (role: string, scopes: string) =>
		`Peranmu di workspace ini ${role}, jadi izin ini tidak tersedia: ${scopes}.`,
	expiryLabel: 'Berlaku selama',
	expiryOption: (days: number) => `${days} hari`,
	expiryHint: (date: string) => `Berakhir ${date}.`,

	onceTitle: 'Salin token sekarang',
	onceBody:
		'Token ini hanya ditampilkan sekali. Simpan di tempat aman, misalnya secret CI. Kalau hilang, buat token baru.',
	onceFor: (name: string) => `Token ${name}`,
	leaveUnsaved:
		'Token ini belum disalin dan tidak bisa ditampilkan lagi. Kalau kamu pergi, kamu harus membuat token baru.',
	copy: 'Salin',
	copied: 'Tersalin',
	copySuccess: 'Token disalin. Simpan di tempat yang aman.',
	copyFailure: 'Browser menolak akses clipboard. Pilih tokennya lalu salin manual.',
	saved: 'Sudah kusimpan',

	listTitle: 'Token kamu',
	activeCount: (count: number, limit: number) => `${count} dari ${limit} token aktif`,
	columns: {
		name: 'Nama',
		workspace: 'Workspace',
		scopes: 'Izin',
		lastUsed: 'Terakhir dipakai',
		expires: 'Berakhir'
	},
	neverUsed: 'Belum pernah dipakai',
	lastUsedFrom: (when: string, ip: string) => `${when} dari ${ip}`,
	expiringIn: (days: number) => `Berakhir ${days} hari lagi`,
	expired: 'Sudah berakhir',
	active: 'Aktif',
	/** Not expired, but every scope is inactive, so the token opens nothing. */
	inactive: 'Tidak berlaku',
	/** The workspace waits for the account's two-factor authentication; the token is not revoked. */
	paused: 'Dijeda',
	pausedNote: (workspace: string) =>
		`${workspace} mewajibkan verifikasi dua langkah. Token ini berfungsi lagi begitu kamu mengaktifkannya.`,
	pausedAction: 'Aktifkan verifikasi dua langkah',
	noExpiry: 'Tidak ada tanggal',
	/** A token whose workspace is gone (legacy rows); the API refuses it. */
	noWorkspace: 'Tidak ada workspace',
	inactiveScopes: 'Sebagian izin tidak berlaku lagi karena peranmu berubah.',
	/** The role is too low for every scope, but the owner is still a member. */
	allScopesAboveRole: 'Semua izin token ini tidak berlaku lagi karena peranmu berubah.',
	/** Every scope inactive: the owner left the workspace, so the token opens nothing. */
	allScopesInactive: 'Token ini tidak berlaku lagi karena kamu bukan anggota workspace ini.',
	inactiveMark: 'tidak berlaku',

	regenerate: 'Buat ulang',
	regenerateLabel: (name: string) => `Buat ulang token ${name}`,
	regenerateTitle: (name: string) => `Buat ulang token ${name}?`,
	regenerateBody:
		'Token lama langsung berhenti berlaku, jadi pasang token baru di tempat token lama dipakai.',
	regenerateConfirm: 'Buat ulang token',
	regenerateFailed: 'Token belum dibuat ulang. Coba lagi.',

	revoke: 'Cabut',
	revokeLabel: (name: string) => `Cabut token ${name}`,
	revokeTitle: (name: string) => `Cabut token ${name}?`,
	revokeBody:
		'Apa pun yang memakai token ini langsung berhenti bisa membuka Sakala. Ini tidak bisa dibatalkan.',
	revokeConfirm: 'Cabut token',
	revoked: (name: string) => `Token ${name} dicabut.`,
	revokeFailed: 'Token belum dicabut. Coba lagi.',

	revokeAllTitle: 'Cabut semua token',
	passwordNote: 'Mengganti kata sandi mencabut semua token.',
	revokeAll: 'Cabut semua token',
	revokeAllDialogTitle: 'Cabut semua token?',
	revokeAllBody: (count: number) =>
		`Apa pun yang memakai ${count} token ini langsung berhenti bisa membuka Sakala. Ini tidak bisa dibatalkan.`,
	revokedAll: 'Semua token dicabut.',
	revokeAllFailed: 'Token belum dicabut. Coba lagi.',

	atLimit: (limit: number) =>
		`Kamu sudah punya ${limit} token aktif. Cabut yang tidak dipakai dulu.`,
	createFailed: 'Token belum dibuat. Coba lagi.'
} as const;

/** The scope options of the design, in the order of `pilot-limits.api_tokens.scopes`. */
export const SCOPE_LABELS: Record<ApiTokenScope, string> = {
	'projects:read': 'Lihat proyek dan status',
	'logs:read': 'Baca log',
	deploy: 'Deploy dan rollback',
	'variables:read': 'Lihat variabel',
	'variables:write': 'Ubah variabel'
};

/** The two scopes whose risk the design spells out under the option. */
export const SCOPE_HINTS: Partial<Record<ApiTokenScope, string>> = {
	'logs:read': 'Log bisa memuat data yang lolos dari penyaringan secret.',
	'variables:read': 'Nilai secret tidak pernah bisa dibaca lewat token.'
};

export type ApiTokenPresetId = 'read_only' | 'ci_deploy' | 'full';

/** The design's presets, in order; their scopes come from `pilot-limits.api_tokens.presets`. */
export const PRESET_LABELS: Record<ApiTokenPresetId, string> = {
	read_only: 'Baca saja',
	ci_deploy: 'Deploy dari CI',
	full: 'Lengkap'
};

/**
 * The title of the in-app notice sakala-api sends when a token is created
 * (`ApiTokenCreatedNotification::TITLE`, category `account_security`). The notice carries no ID,
 * so the title is how the bell knows to open the Token API tab. Kept here, free of the HTTP client,
 * so the notification presentation can import it.
 */
export const API_TOKEN_CREATED_NOTIFICATION_TITLE = 'Token API baru dibuat';
