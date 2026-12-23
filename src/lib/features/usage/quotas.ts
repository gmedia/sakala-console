import type { QuotaGauge } from '$lib/api/resources/usage';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { StorageLevel, StorageMeter } from '$lib/features/databases/presentation';
import { formatBytes } from '$lib/utils/bytes';
import { formatCount } from './format';

/** The quotas sakala-api reports (`WorkspaceQuota`). One this Console does not know is left out. */
type QuotaKind =
	| 'projects'
	| 'active_containers'
	| 'worker_containers'
	| 'schedules'
	| 'custom_domains'
	| 'active_deployments'
	| 'builds_per_hour'
	| 'databases'
	| 'database_storage'
	| 'buckets'
	| 'bucket_allocation'
	| 'bucket_usage'
	| 'valkeys'
	| 'valkey_allocation'
	| 'valkey_usage';

type QuotaCopy = {
	label: string;
	group: QuotaGroupId;
	/** What stops working at the limit, as sakala-api enforces it. */
	full: string;
	/** What someone who may change the workspace can do about it. */
	action: string;
	/** At the limit, when what helps before it no longer does. */
	actionWhenFull?: string;
};

type QuotaGroupId = 'apps' | 'deploys' | 'storage';

export const QUOTA_GROUP_TITLES: Record<QuotaGroupId, string> = {
	apps: 'Proyek dan container',
	deploys: 'Deployment',
	storage: 'Penyimpanan'
};

const QUOTAS: Record<QuotaKind, QuotaCopy> = {
	projects: {
		label: 'Proyek',
		group: 'apps',
		full: 'Proyek baru tidak bisa dibuat.',
		action: 'Hapus proyek yang tidak dipakai lagi.'
	},
	active_containers: {
		label: 'Container berjalan',
		group: 'apps',
		full: 'Proyek lain tidak bisa di-deploy, dan proyek yang tidur tidak bisa bangun.',
		action: 'Hapus proyek yang tidak dipakai, atau kurangi replika dan worker.'
	},
	worker_containers: {
		label: 'Container worker',
		group: 'apps',
		full: 'Deployment yang menambah worker ditolak.',
		action: 'Matikan worker yang tidak dipakai.'
	},
	schedules: {
		label: 'Jadwal aktif',
		group: 'apps',
		full: 'Jadwal lain tidak bisa diaktifkan.',
		action: 'Jeda atau hapus jadwal yang tidak dipakai.'
	},
	custom_domains: {
		label: 'Custom domain',
		group: 'apps',
		full: 'Domain baru tidak bisa ditambahkan.',
		action: 'Lepas domain yang tidak dipakai.'
	},
	active_deployments: {
		label: 'Deployment berjalan',
		group: 'deploys',
		full: 'Deployment baru ditolak.',
		action: 'Tunggu yang sedang berjalan selesai.'
	},
	builds_per_hour: {
		label: 'Build dalam 60 menit terakhir',
		group: 'deploys',
		full: 'Deployment yang mem-build ditolak.',
		action: 'Tunggu sampai build paling lama lewat dari 60 menit.'
	},
	databases: {
		label: 'Jumlah database',
		group: 'storage',
		full: 'Database baru tidak bisa dibuat.',
		action: 'Hapus database yang tidak dipakai.'
	},
	database_storage: {
		label: 'Isi semua database',
		group: 'storage',
		full: 'Semua database di workspace ini dikunci, dan aplikasi tidak bisa terhubung.',
		action: 'Hapus data atau database yang tidak dipakai.',
		// Locked databases take no connection, so their rows cannot be deleted any more.
		actionWhenFull: 'Hapus database yang tidak dipakai, atau minta kuotanya dinaikkan.'
	},
	buckets: {
		label: 'Jumlah bucket',
		group: 'storage',
		full: 'Bucket baru tidak bisa dibuat.',
		action: 'Hapus bucket yang tidak dipakai.'
	},
	bucket_allocation: {
		label: 'Jatah bucket yang dibagikan',
		group: 'storage',
		full: 'Bucket baru tidak bisa dibuat, dan kuota bucket tidak bisa dinaikkan.',
		action: 'Kecilkan kuota bucket yang terlalu besar.'
	},
	bucket_usage: {
		label: 'Isi bucket',
		group: 'storage',
		full: 'Upload baru ditolak.',
		action: 'Hapus berkas yang tidak dipakai, atau naikkan kuota bucket ini.'
	},
	valkeys: {
		label: 'Jumlah Valkey',
		group: 'storage',
		full: 'Valkey baru tidak bisa dibuat.',
		action: 'Hapus Valkey yang tidak dipakai.'
	},
	valkey_allocation: {
		label: 'Jatah memori Valkey yang dibagikan',
		group: 'storage',
		full: 'Valkey baru tidak bisa dibuat atau diperbesar.',
		action: 'Hapus Valkey yang tidak dipakai.'
	},
	valkey_usage: {
		label: 'Isi Valkey',
		group: 'storage',
		full: 'Data baru ditolak, termasuk job antrean.',
		action: 'Hapus data yang tidak dipakai, atau perbesar Valkey ini.'
	}
};

/**
 * The features behind some quotas can be off on the whole server. Their limit is still reported,
 * but offering "0 dari 2" of something nobody can use here only raises questions.
 */
const FEATURE_ON: Partial<Record<QuotaKind, (limits: PilotLimits) => boolean | undefined>> = {
	worker_containers: (limits) => limits.workers?.enabled,
	schedules: (limits) => limits.schedules?.enabled,
	custom_domains: (limits) => limits.custom_domains?.enabled,
	valkeys: (limits) => limits.valkeys?.enabled,
	valkey_allocation: (limits) => limits.valkeys?.enabled
};

export type QuotaRow = {
	id: string;
	kind: QuotaKind;
	label: string;
	/** The bucket or store this row is about. */
	resource: QuotaGauge['resource'];
	/** `null` when there is no share to draw: no limit, or a size not measured yet. */
	meter: StorageMeter | null;
	/** `4 dari 5`, `231 MB dari 256 MB`, `3, tanpa batas`, `Belum diukur, kuota 512 MB`. */
	text: string;
	level: StorageLevel;
	/** Whether the level is something to act on, and counts in the summary. */
	needsAttention: boolean;
	/** Only near or at the limit: what stops there, and what to do. */
	consequence: string | null;
	action: string | null;
};

export type QuotaGroup = { id: QuotaGroupId; title: string; rows: QuotaRow[] };

const LEVELS: Record<string, StorageLevel> = { warning: 'warning', reached: 'full' };

function isKnown(gauge: QuotaGauge): gauge is QuotaGauge & { quota: QuotaKind } {
	return gauge.quota in QUOTAS;
}

/** Nothing used and nothing allowed, or a feature this server does not have. */
function isOutOfReach(gauge: QuotaGauge & { quota: QuotaKind }, limits: PilotLimits | undefined) {
	if (gauge.used !== 0) return false;
	return gauge.limit === 0 || (limits && FEATURE_ON[gauge.quota]?.(limits) === false);
}

/** Mode of each Valkey store by ID, where the reader may list them. */
export type ValkeyModes = Readonly<Record<string, string>>;

const VALKEY_CACHE_FULL = 'Mode cache membuang data lama sendiri, jadi penuh itu wajar.';
const VALKEY_MODE_UNKNOWN =
	'Mode cache membuang data lama sendiri, jadi penuh itu wajar. Mode lain menolak data baru.';

/** A cache runs full by design (the API sends no notice for it), and the quota does not say the mode. */
function fullByDesign(gauge: QuotaGauge & { quota: QuotaKind }, modes: ValkeyModes): string | null {
	if (gauge.quota !== 'valkey_usage') return null;
	const mode = modes[gauge.resource?.id ?? ''];
	if (mode === undefined) return VALKEY_MODE_UNKNOWN;
	return mode === 'cache' ? VALKEY_CACHE_FULL : null;
}

function quotaText({ used, limit }: QuotaGauge, format: (value: number) => string): string {
	if (used === null)
		return limit === null ? 'Belum diukur' : `Belum diukur, kuota ${format(limit)}`;
	return limit === null ? `${format(used)}, tanpa batas` : `${format(used)} dari ${format(limit)}`;
}

/** What stops, and what helps, for a level that needs someone. */
function levelAdvice(copy: QuotaCopy, level: StorageLevel) {
	if (level === 'full') {
		return { consequence: copy.full, action: copy.actionWhenFull ?? copy.action };
	}
	return { consequence: `Kalau penuh: ${lowerFirst(copy.full)}`, action: copy.action };
}

function quotaRow(gauge: QuotaGauge & { quota: QuotaKind }, modes: ValkeyModes): QuotaRow {
	const copy = QUOTAS[gauge.quota];
	const { used, limit } = gauge;
	const text = quotaText(gauge, gauge.unit === 'bytes' ? formatBytes : formatCount);
	const level = LEVELS[gauge.level ?? ''] ?? 'ok';
	const byDesign = fullByDesign(gauge, modes);
	const needsAttention = level !== 'ok' && byDesign === null;
	const advice = needsAttention
		? levelAdvice(copy, level)
		: { consequence: level === 'ok' ? null : byDesign, action: null };

	// A limit of 0 with something held is over its limit, not a division by zero.
	const ratio = used === null || limit === null ? null : limit === 0 ? 1 : used / limit;
	return {
		id: `${gauge.quota}:${gauge.resource?.id ?? ''}`,
		kind: gauge.quota,
		label: copy.label,
		resource: gauge.resource,
		meter:
			ratio === null
				? null
				: {
						ratio: Math.min(ratio, 1),
						// No warning colour or word for a store that may be full on purpose.
						level: needsAttention ? level : 'ok',
						label: text,
						accessibleLabel: `${text}, ${formatCount(Math.floor(ratio * 100))}%`
					},
		text,
		level,
		needsAttention,
		...advice
	};
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The quotas this workspace can use, in the API's order, under the question each one answers. */
export function quotaGroups(
	gauges: readonly QuotaGauge[],
	limits: PilotLimits | undefined,
	modes: ValkeyModes = {}
): QuotaGroup[] {
	const rows = gauges
		.filter(isKnown)
		.filter((gauge) => !isOutOfReach(gauge, limits))
		.map((gauge) => quotaRow(gauge, modes));
	return (Object.keys(QUOTA_GROUP_TITLES) as QuotaGroupId[])
		.map((id) => ({
			id,
			title: QUOTA_GROUP_TITLES[id],
			rows: rows.filter((row) => QUOTAS[row.kind].group === id)
		}))
		.filter((group) => group.rows.length > 0);
}

export type QuotaSummary = {
	text: string;
	/** `check`: a store is near full, and only its mode says whether that matters. */
	state: 'ok' | 'check' | 'near';
};

/** One sentence that answers "do I have to do something?" before any meter is read. */
export function quotaSummary(groups: readonly QuotaGroup[]): QuotaSummary {
	const leveled = groups.flatMap((group) => group.rows).filter((row) => row.level !== 'ok');
	const rows = leveled.filter((row) => row.needsAttention);
	const full = rows.filter((row) => row.level === 'full').length;
	const warning = rows.filter((row) => row.level === 'warning').length;
	if (rows.length === 0) {
		return leveled.length > 0
			? {
					text: 'Ada Valkey yang penuh atau hampir penuh. Lihat keterangannya di bawah.',
					state: 'check'
				}
			: { text: 'Semua masih di bawah batas.', state: 'ok' };
	}
	const parts = [
		full > 0 ? `${formatCount(full)} batas sudah penuh` : null,
		warning > 0
			? full > 0
				? `${formatCount(warning)} hampir penuh`
				: `${formatCount(warning)} batas hampir penuh`
			: null
	].filter((part) => part !== null);
	return { text: `${parts.join(', ')}.`, state: 'near' };
}
