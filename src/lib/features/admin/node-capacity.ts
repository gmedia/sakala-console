import type { AdminAgent, AdminAgentCapacity } from '$lib/api/resources/admin/agents';
import { formatBytes } from '$lib/utils/bytes';

/**
 * How full a runtime node is, from its last heartbeat (sakala-api `AgentNodeCapacityResource`).
 * Every number comes from the agent; nothing here is a guess, and a value the node did not report
 * reads "Tidak dilaporkan", never zero.
 */

export type CapacityLevel = 'ok' | 'warning' | 'critical';

/**
 * From this share of a limit a meter turns amber, for every metric. The same 80 % as storage quotas
 * (`STORAGE_WARNING_RATIO`), so amber means the same thing across the Console.
 */
export const NODE_CAPACITY_WARNING_RATIO = 0.8;

/** Every container slot taken: the scheduler sends nothing new to this node. */
export const CONTAINER_CRITICAL_RATIO = 1;

/** Less than a tenth of the memory still available: the kernel starts killing processes soon. */
export const MEMORY_CRITICAL_RATIO = 0.9;

/** A one-minute load equal to the core count: from here on, work waits for a CPU. */
export const CPU_CRITICAL_RATIO = 1;

// Disk has no ratio of its own for red: it turns red where the agent itself stops, below
// `disk_minimum_free_bytes` (`SAKALA_MIN_WORKSPACE_FREE_MB`), because builds fail from there.

export type CapacityMetric = 'containers' | 'memory' | 'cpu' | 'disk';

export type CapacityMeter = {
	metric: CapacityMetric;
	name: string;
	/** Whether the node reported this metric at all. */
	reported: boolean;
	/** 0 to 1 for the bar's width, or `null` when there is nothing to draw against. */
	ratio: number | null;
	/** Rounded share of the limit for `aria-valuenow`; can pass 100 for CPU load. */
	percent: number | null;
	level: CapacityLevel;
	/** The level in words, so amber and red never rest on colour alone. */
	levelText: string | null;
	/** For a table cell: `17/20`, `65%`. */
	short: string;
	/** For the detail page: `5,2 GB dari 8 GB`. */
	figure: string;
	/** What a screen reader hears for the bar. */
	accessibleLabel: string;
};

export type NodeCapacity = {
	meters: CapacityMeter[];
	/** Whether the node reported any of the four. */
	reported: boolean;
	/** When the numbers were measured (the heartbeat), or `null` before the first one. */
	reportedAt: string | null;
	/** The node is offline, so the numbers are its last report, not now. */
	stale: boolean;
	/** The worst level of the four, for a summary. */
	level: CapacityLevel;
};

export const CAPACITY_COPY = {
	notReported: 'Tidak dilaporkan',
	names: { containers: 'Container', memory: 'Memori', cpu: 'CPU', disk: 'Disk' },
	levels: {
		containers: { warning: 'hampir penuh', critical: 'penuh' },
		memory: { warning: 'hampir habis', critical: 'kritis' },
		cpu: { warning: 'sibuk', critical: 'kewalahan' },
		disk: { warning: 'hampir penuh', critical: 'build ditolak' }
	}
} as const satisfies {
	notReported: string;
	names: Record<CapacityMetric, string>;
	levels: Record<CapacityMetric, Record<Exclude<CapacityLevel, 'ok'>, string>>;
};

const percentFormat = new Intl.NumberFormat('id-ID', { style: 'percent' });

/** The folded explanation, built from the thresholds above so the two never disagree. */
export const CAPACITY_HELP = {
	source:
		'Dari heartbeat terakhir node. Container dihitung per replika dan worker; disk adalah partisi workspace agent.',
	thresholds: `Kuning mulai ${percentFormat.format(NODE_CAPACITY_WARNING_RATIO)}. Merah saat container penuh, memori ${percentFormat.format(MEMORY_CRITICAL_RATIO)}, load CPU ${percentFormat.format(CPU_CRITICAL_RATIO)} dari jumlah core, atau sisa disk di bawah batas minimum build agent.`
} as const;

const LEVEL_ORDER: Record<CapacityLevel, number> = { ok: 0, warning: 1, critical: 2 };

const countFormat = new Intl.NumberFormat('id-ID');
const loadFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

function present(value: number | null | undefined): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function levelFor(ratio: number, criticalRatio: number): CapacityLevel {
	if (ratio >= criticalRatio) return 'critical';
	if (ratio >= NODE_CAPACITY_WARNING_RATIO) return 'warning';
	return 'ok';
}

function percentOf(ratio: number): number {
	return Math.round(ratio * 100);
}

function meter(
	metric: CapacityMetric,
	fields: Omit<CapacityMeter, 'metric' | 'name' | 'levelText' | 'reported'>,
	reported = true
): CapacityMeter {
	return {
		metric,
		name: CAPACITY_COPY.names[metric],
		reported,
		levelText: fields.level === 'ok' ? null : CAPACITY_COPY.levels[metric][fields.level],
		...fields
	};
}

function unreported(metric: CapacityMetric): CapacityMeter {
	return meter(
		metric,
		{
			ratio: null,
			percent: null,
			level: 'ok',
			short: '-',
			figure: CAPACITY_COPY.notReported,
			accessibleLabel: CAPACITY_COPY.notReported
		},
		false
	);
}

/** `figure, 65%, hampir habis` for a screen reader. */
function spoken(figure: string, percent: number, metric: CapacityMetric, level: CapacityLevel) {
	const words = level === 'ok' ? '' : `, ${CAPACITY_COPY.levels[metric][level]}`;
	return `${figure}, ${countFormat.format(percent)}%${words}`;
}

function containerMeter(active: number | null, maximum: number | null): CapacityMeter {
	if (!present(active)) return unreported('containers');
	if (!present(maximum)) {
		// The noop driver and older agents run without a reported limit: a count, no bar.
		const figure = `${countFormat.format(active)} berjalan, batas tidak dilaporkan`;
		return meter('containers', {
			ratio: null,
			percent: null,
			level: 'ok',
			short: countFormat.format(active),
			figure,
			accessibleLabel: figure
		});
	}
	// A limit of 0 means the node takes no containers at all, which is already full.
	const raw = maximum === 0 ? CONTAINER_CRITICAL_RATIO : active / maximum;
	const level = levelFor(raw, CONTAINER_CRITICAL_RATIO);
	const figure = `${countFormat.format(active)} dari ${countFormat.format(maximum)} container`;
	return meter('containers', {
		ratio: Math.min(raw, 1),
		percent: percentOf(raw),
		level,
		short: `${countFormat.format(active)}/${countFormat.format(maximum)}`,
		figure,
		accessibleLabel: spoken(figure, percentOf(raw), 'containers', level)
	});
}

/** Memory and disk: used is total minus available, as the agent reports both. */
function usedMeter(
	metric: 'memory' | 'disk',
	total: number | null | undefined,
	available: number | null | undefined,
	critical: (ratio: number, available: number) => boolean
): CapacityMeter {
	if (!present(total) || !present(available) || total <= 0) return unreported(metric);
	const used = Math.max(total - available, 0);
	const raw = used / total;
	const level: CapacityLevel = critical(raw, available)
		? 'critical'
		: raw >= NODE_CAPACITY_WARNING_RATIO
			? 'warning'
			: 'ok';
	const figure = `${formatBytes(used)} dari ${formatBytes(total)}`;
	return meter(metric, {
		ratio: Math.min(raw, 1),
		percent: percentOf(raw),
		level,
		short: `${countFormat.format(percentOf(raw))}%`,
		figure,
		accessibleLabel: spoken(`${figure} terpakai`, percentOf(raw), metric, level)
	});
}

function cpuMeter(
	cores: number | null | undefined,
	load: number | null | undefined
): CapacityMeter {
	if (!present(load)) return unreported('cpu');
	if (!present(cores) || cores <= 0) {
		const figure = `Load ${loadFormat.format(load)}, jumlah core tidak dilaporkan`;
		return meter('cpu', {
			ratio: null,
			percent: null,
			level: 'ok',
			short: loadFormat.format(load),
			figure,
			accessibleLabel: figure
		});
	}
	const raw = load / cores;
	const level = levelFor(raw, CPU_CRITICAL_RATIO);
	const figure = `Load ${loadFormat.format(load)} dari ${countFormat.format(cores)} core`;
	return meter('cpu', {
		ratio: Math.min(raw, 1),
		percent: percentOf(raw),
		level,
		short: `${countFormat.format(percentOf(raw))}%`,
		figure,
		accessibleLabel: spoken(figure, percentOf(raw), 'cpu', level)
	});
}

export function nodeCapacity(
	agent: Pick<AdminAgent, 'status' | 'last_seen_at'> & { capacity?: AdminAgentCapacity }
): NodeCapacity {
	const capacity = agent.capacity;
	const minimumFree = capacity?.disk_minimum_free_bytes;
	const meters = [
		containerMeter(capacity?.active_workloads ?? null, capacity?.maximum_active_workloads ?? null),
		usedMeter(
			'memory',
			capacity?.memory_total_bytes,
			capacity?.memory_available_bytes,
			(ratio) => ratio >= MEMORY_CRITICAL_RATIO
		),
		cpuMeter(capacity?.cpu_total, capacity?.cpu_load_1m),
		usedMeter(
			'disk',
			capacity?.disk_total_bytes,
			capacity?.disk_available_bytes,
			(_ratio, available) => present(minimumFree) && available < minimumFree
		)
	];
	const level = meters.reduce<CapacityLevel>(
		(worst, item) => (LEVEL_ORDER[item.level] > LEVEL_ORDER[worst] ? item.level : worst),
		'ok'
	);
	return {
		meters,
		reported: meters.some((item) => item.reported),
		reportedAt: capacity?.reported_at ?? agent.last_seen_at,
		stale: agent.status === 'offline',
		level
	};
}
