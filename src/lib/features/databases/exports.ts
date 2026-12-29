import { ApiError, DATABASE_EXPORT_ERROR_CODES, getErrorMessage } from '$lib/api/errors';
import { rateLimitWait } from '$lib/api/rate-limit';
import {
	DATABASE_EXPORT_STATUS as STATUS,
	type DatabaseExport,
	type DatabaseExportState
} from '$lib/api/resources/database-exports';
import type { Database } from '$lib/api/resources/databases';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { formatBytes } from '$lib/utils/bytes';
import { formatShortDateTime } from '$lib/utils/date';
import type { DatabaseAccess } from './access';
import { isOnNode } from './presentation';

/** A dump takes seconds to ten minutes, and may wait up to an hour for its turn. */
export const EXPORT_POLL_MS = 5_000;

/** Another database's export holds this one up: worth noticing when it ends, not worth a rush. */
export const EXPORT_BLOCKED_POLL_MS = 30_000;

/** After `retry_at`, for a clock that runs a little ahead of the server's. */
const RETRY_AT_MARGIN_MS = 5_000;

/** Id of the section's heading, where focus goes when the button that had it is gone. */
export const EXPORT_TITLE_ID = 'database-export-title';

const countFormat = new Intl.NumberFormat('id-ID');

export const EXPORT_COPY = {
	title: 'Unduh isi database',
	lead: 'Satu berkas berisi semua tabel dan datanya.',
	loading: 'Memuat status ekspor',
	loadFailed: 'Status ekspor belum bisa dimuat.',
	retry: 'Coba lagi',
	ownerOnly: 'Hanya pemilik workspace yang bisa membuat dan mengunduh ekspor.',

	none: 'Belum ada ekspor.',
	noneForOwner: 'Belum ada berkas. Buat ekspor dulu, lalu unduh di sini.',
	queued: 'Menunggu giliran di server database.',
	running: 'Server database sedang membuat berkasnya. Halaman ini memperbarui sendiri.',
	ready: (expiresAt: string) => `Siap diunduh sampai ${expiresAt}, lalu dihapus otomatis.`,
	/** While downloads are closed; the refusal below it says why. */
	kept: (expiresAt: string) => `Berkasnya tersimpan sampai ${expiresAt}, lalu dihapus otomatis.`,
	unknown: 'Status ini belum dikenal Console. Muat ulang halaman untuk melihat yang terbaru.',

	size: 'Ukuran',
	requested: 'Diminta',
	lastLink: 'Tautan terakhir diambil',
	noLink: 'Belum pernah',
	deletedAccount: 'Akun yang sudah dihapus',

	request: 'Buat ekspor',
	requestAgain: 'Buat ekspor baru',
	requesting: 'Meminta...',
	requestFailed: 'Ekspor belum bisa diminta. Muat ulang halaman, lalu coba lagi.',
	requestDialogTitle: 'Buat ekspor isi database?',
	/** From the design (section 9), word for word: Sakala cannot protect the file once it is saved. */
	personalData:
		'Berkas ini bisa berisi data pribadi pengguna aplikasimu. Simpan di tempat aman dan hapus kalau sudah tidak dipakai.',
	availability: (hours: number) =>
		`Berkasnya bisa diunduh sampai ${countFormat.format(hours)} jam setelah diminta.`,
	replacesOwn: 'Berkas yang sekarang langsung dihapus.',
	replacesOther:
		'Kalau workspace ini masih menyimpan berkas ekspor database lain, berkas itu langsung dihapus.',
	ownersTold: 'Semua pemilik workspace diberi tahu.',

	download: 'Unduh',
	preparing: 'Menyiapkan...',
	started: 'Unduhan dimulai.',
	downloadFailed: 'Unduhan belum bisa dimulai. Muat ulang halaman, lalu coba lagi.',

	stop: 'Hentikan',
	stopDialogTitle: 'Hentikan ekspor?',
	stopDialogBody: 'Berkasnya batal dibuat. Database tidak berubah.',
	stopConfirm: 'Hentikan ekspor',
	remove: 'Hapus berkas',
	removeDialogTitle: 'Hapus berkas ekspor?',
	removeDialogBody:
		'Berkasnya tidak bisa diunduh lagi. Database dan salinan yang sudah kamu unduh tidak berubah.',
	removing: 'Menghapus...',
	stopping: 'Menghentikan...',
	/** The dialog was opened for an export that has moved on, so its question no longer fits. */
	changed: 'Status ekspornya sudah berubah. Tutup dialog ini, lalu lihat yang terbaru.',
	removeFailed: 'Berkas belum terhapus. Muat ulang halaman, lalu coba lagi.',

	limits: 'Batas',
	limitsTopic: 'ekspor',
	restore: 'Cara memulihkan',
	checksum: 'SHA-256',
	checksumHint: 'Cocokkan dengan hasil sha256sum untuk memastikan unduhanmu utuh.',
	restoreHint: 'Pulihkan ke database kosong dengan pg_restore 17 atau lebih baru:',
	restoreCommand: 'pg_restore --no-owner --no-acl -d "$TUJUAN" nama-berkas.dump',
	guide: 'Panduan mengambil isi database',

	beforeDelete: 'Berkas ekspor di Sakala ikut terhapus bersama database.',
	beforeDeleteAdvice: 'Kalau datanya masih perlu, unduh dulu.',
	/** The API forgets an export 30 days after it ended. */
	noRecentExport: 'Belum ada ekspor dalam 30 hari terakhir.',
	lastExport: (askedAt: string, label: string) =>
		`Ekspor terakhir diminta ${askedAt} (${label.toLowerCase()}).`,
	beforeDeleteLink: 'Unduh isi database dulu',

	account: 'Isi database di workspace pribadimu ikut hilang. Unduh dulu kalau masih perlu:',
	accountFailed:
		'Isi database di workspace pribadimu ikut hilang, tetapi daftarnya belum bisa dimuat. Cek dulu di',
	accountAll: 'halaman Database'
} as const;

/**
 * Whether the workspace these limits belong to may export databases. Off until the limits arrive and
 * from an API before the feature, so nothing shows up and goes away.
 */
export function databaseExportsEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.database_exports?.enabled === true;
}

/**
 * Whether the page may ask for exports at all: the feature is on, the database is on its server, and
 * the user is no viewer (whom the API answers `403`). What someone may then do comes from the
 * answer's `can_request` and `can_delete`.
 */
export function showsDatabaseExport(
	limits: PilotLimits | undefined,
	access: DatabaseAccess,
	database: Pick<Database, 'status'>
): boolean {
	return databaseExportsEnabled(limits) && access.canManage && isOnNode(database);
}

/** `404`: exports went off, or the database went away, since the page was read. */
export function isExportsOff(error: unknown): boolean {
	return error instanceof ApiError && error.status === 404;
}

export function isExportOpen(item: Pick<DatabaseExport, 'status'>): boolean {
	return item.status === STATUS.queued || item.status === STATUS.running;
}

/** Asking again changes nothing: exports are off, or this account may not read them. */
export function isExportRefused(error: unknown): boolean {
	return isExportsOff(error) || (error instanceof ApiError && error.isForbidden);
}

/** When the status is due to change by itself, or `null` when only a person can change it. */
function nextExportRead(
	{ export: item, refusal }: Pick<DatabaseExportState, 'export' | 'refusal'>,
	now: number
): number | null {
	if (item && isExportOpen(item)) return EXPORT_POLL_MS;
	if (refusal?.code === DATABASE_EXPORT_ERROR_CODES.inProgress) return EXPORT_BLOCKED_POLL_MS;
	// Once: a refusal whose moment has passed is not asked about again.
	const wait = refusal?.retry_at ? Date.parse(refusal.retry_at) - now : 0;
	return wait > 0 ? wait + RETRY_AT_MARGIN_MS : null;
}

/** A refusal of the read ends it, and a rate limit is waited out. */
export function resolveExportPollInterval(
	state: Pick<DatabaseExportState, 'export' | 'refusal'> | undefined,
	error: unknown,
	now: number = Date.now()
): number | false {
	if (!state || isExportRefused(error)) return false;
	const next = nextExportRead(state, now);
	return next !== null && Math.max(next, rateLimitWait(error) ?? 0);
}

export type ExportView = {
	badge: { label: string; tone: BadgeTone } | null;
	/** One sentence; the API's own for a failed or deleted export. */
	text: string;
	failed: boolean;
};

export function databaseExportView(
	{ export: item, can_request, refusal }: DatabaseExportState,
	now: Date = new Date()
): ExportView {
	if (!item) {
		const text = can_request && !refusal ? EXPORT_COPY.noneForOwner : EXPORT_COPY.none;
		return { badge: null, text, failed: false };
	}
	const view = (label: string, tone: BadgeTone, text: string): ExportView => ({
		badge: { label, tone },
		text,
		failed: item.status === STATUS.failed
	});
	switch (item.status) {
		case STATUS.queued:
			return view('Mengantre', 'queued', EXPORT_COPY.queued);
		case STATUS.running:
			return view('Sedang dibuat', 'running', EXPORT_COPY.running);
		case STATUS.ready:
			return view(
				'Siap',
				'success',
				(linksClosed({ refusal }) ? EXPORT_COPY.kept : EXPORT_COPY.ready)(
					formatShortDateTime(item.expires_at, now)
				)
			);
		case STATUS.failed:
			return view('Gagal', 'error', item.failure?.message ?? EXPORT_COPY.unknown);
		case STATUS.deleted:
			return view('Dihapus', 'muted', item.deletion?.message ?? EXPORT_COPY.unknown);
		default:
			return view(item.status, 'neutral', EXPORT_COPY.unknown);
	}
}

/** `Rani Puspita, 09.00`: who did it and when. */
export function exportActor(
	by: { name: string } | null,
	at: string,
	now: Date = new Date()
): string {
	return `${by?.name ?? EXPORT_COPY.deletedAccount}, ${formatShortDateTime(at, now)}`;
}

/** For the dialog that deletes the database: when its contents were last exported, and how that went. */
export function lastExportText(state: DatabaseExportState, now: Date = new Date()): string {
	const label = databaseExportView(state, now).badge?.label;
	return state.export && label
		? EXPORT_COPY.lastExport(formatShortDateTime(state.export.created_at, now), label)
		: EXPORT_COPY.noRecentExport;
}

/** Why a new export cannot be asked for, unless that is only the export already on the card. */
export function shownRefusal({ export: item, refusal }: DatabaseExportState): string | null {
	if (!refusal || (item && isExportOpen(item))) return null;
	return refusal.message;
}

/** The refusals the API gives for links too; every other one is only about a new export. */
const LINK_REFUSALS: readonly string[] = [
	DATABASE_EXPORT_ERROR_CODES.suspended,
	DATABASE_EXPORT_ERROR_CODES.credentialsNew,
	DATABASE_EXPORT_ERROR_CODES.ownerNew
];

export function linksClosed({ refusal }: Pick<DatabaseExportState, 'refusal'>): boolean {
	return refusal !== null && LINK_REFUSALS.includes(refusal.code);
}

export function exportLimitLines(limits: DatabaseExportState['limits']): string[] {
	return [
		`Database sampai ${formatBytes(limits.max_database_bytes)}, dan berkas sampai ${formatBytes(limits.max_file_bytes)}.`,
		`Dalam 24 jam, paling banyak ${countFormat.format(limits.max_per_database)} ekspor per database dan ${countFormat.format(limits.max_per_workspace)} per workspace. Yang gagal di tengah jalan ikut dihitung.`,
		`Satu workspace menyimpan satu berkas, dan berkasnya dihapus ${countFormat.format(limits.lifetime_hours)} jam setelah diminta.`
	];
}

/** Our own refusals explain themselves; a bare 403 or 404 does not. */
export function exportErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError && !error.code) {
		if (error.isForbidden) return EXPORT_COPY.ownerOnly;
		if (error.status === 404) return fallback;
	}
	return getErrorMessage(error, fallback);
}
