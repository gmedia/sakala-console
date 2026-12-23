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
		action: 'Hentikan proyek yang tidak dipakai, atau kurangi replika dan worker.'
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
		full: 'Semua database di workspace ini dikunci sampai isinya berkurang.',
		action: 'Hapus data atau database yang tidak dipakai.'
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
		// The API does not say the mode here, and a cache running full is ordinary use.
		full: 'Mode cache membuang data lama sendiri, jadi ini wajar. Mode lain menolak data baru, termasuk job antrean.',
		action: 'Kalau bukan cache, hapus data yang tidak dipakai atau perbesar Valkey ini.'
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

function quotaRow(gauge: QuotaGauge & { quota: QuotaKind }): QuotaRow {
	const copy = QUOTAS[gauge.quota];
	const format = gauge.unit === 'bytes' ? formatBytes : formatCount;
	const { used, limit } = gauge;
	const level = LEVELS[gauge.level ?? ''] ?? 'ok';
	const near = level !== 'ok';

	let text: string;
	if (used === null) {
		text = limit === null ? 'Belum diukur' : `Belum diukur, kuota ${format(limit)}`;
	} else {
		text =
			limit === null ? `${format(used)}, tanpa batas` : `${format(used)} dari ${format(limit)}`;
	}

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
						level,
						label: text,
						accessibleLabel: `${text}, ${formatCount(Math.floor(ratio * 100))}%`
					},
		text,
		level,
		consequence: near
			? level === 'full'
				? copy.full
				: `Kalau penuh: ${lowerFirst(copy.full)}`
			: null,
		action: near ? copy.action : null
	};
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The quotas this workspace can use, in the API's order, under the question each one answers. */
export function quotaGroups(
	gauges: readonly QuotaGauge[],
	limits: PilotLimits | undefined
): QuotaGroup[] {
	const rows = gauges
		.filter(isKnown)
		.filter((gauge) => !isOutOfReach(gauge, limits))
		.map(quotaRow);
	return (Object.keys(QUOTA_GROUP_TITLES) as QuotaGroupId[])
		.map((id) => ({
			id,
			title: QUOTA_GROUP_TITLES[id],
			rows: rows.filter((row) => QUOTAS[row.kind].group === id)
		}))
		.filter((group) => group.rows.length > 0);
}

/** One sentence that answers "do I have to do something?" before any meter is read. */
export function quotaSummary(groups: readonly QuotaGroup[]): { text: string; near: boolean } {
	const rows = groups.flatMap((group) => group.rows);
	const full = rows.filter((row) => row.level === 'full').length;
	const warning = rows.filter((row) => row.level === 'warning').length;
	if (full === 0 && warning === 0) return { text: 'Semua masih di bawah batas.', near: false };
	const parts = [
		full > 0 ? `${formatCount(full)} batas sudah penuh` : null,
		warning > 0
			? full > 0
				? `${formatCount(warning)} hampir penuh`
				: `${formatCount(warning)} batas hampir penuh`
			: null
	].filter((part) => part !== null);
	return { text: `${parts.join(', ')}.`, near: true };
}
