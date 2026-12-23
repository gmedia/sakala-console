import type { UsageDay, WorkspaceUsage } from '$lib/api/resources/usage';
import { formatDay, formatDays, formatLongDay } from './format';

/**
 * What a chart may say about one day. Only `counted` and `incomplete` days have a value, and a value
 * of 0 is a real zero; every other mark is a day without one, drawn and worded as itself.
 */
export type DayMark =
	/** Counted in full. */
	| 'counted'
	/** Counted, but part of the day was not seen: the value is the least it can have been. */
	| 'incomplete'
	/** Not counted yet: today, or a night that was missed. */
	| 'pending'
	/** Never can be counted: nothing was recorded. */
	| 'missed'
	/** The workspace had nothing of this kind that day, such as no bucket. */
	| 'none'
	/** There was something, or may have been, but its size is not known. */
	| 'unknown';

export type ChartDay = {
	day: string;
	mark: DayMark;
	/** One value per series, bottom first. Empty when the mark has none. */
	values: number[];
	/** Counted, but may change until the day is closed. */
	provisional: boolean;
};

const SECONDS_PER_MINUTE = 60;
const COUNTED_STATES = ['closed', 'metered'];
/** Before metering began on this server: not a gap in anything, so the charts start after it. */
const BEFORE_METERING = 'unavailable';

const isCounted = (day: UsageDay) => COUNTED_STATES.includes(day.state);

/** The days since metering began: an empty stretch before it would only read as "nothing used". */
export function recordedDays(usage: Pick<WorkspaceUsage, 'days'>): UsageDay[] {
	const first = usage.days.findIndex((day) => day.state !== BEFORE_METERING);
	return first === -1 ? [] : usage.days.slice(first);
}

/** A day the API gives no figures for. A state this Console does not know is only "not known". */
function gapMark(state: string): DayMark {
	if (state === 'pending') return 'pending';
	if (state === 'missed') return 'missed';
	return 'unknown';
}

const gap = (day: string, mark: DayMark): ChartDay => ({
	day,
	mark,
	values: [],
	provisional: false
});

/** Seconds per series, read from a counted day's compute figures. */
export type ComputeReader = (compute: NonNullable<UsageDay['compute']>) => number;

export const readWeb: ComputeReader = (compute) =>
	compute.web_container_minutes * SECONDS_PER_MINUTE;
export const readWorker: ComputeReader = (compute) =>
	compute.worker_container_minutes * SECONDS_PER_MINUTE;
export const readJobs: ComputeReader = (compute) => compute.job_seconds;
export const readBuilds: ComputeReader = (compute) => compute.build_seconds;

export function computeDays(
	days: readonly UsageDay[],
	readers: readonly ComputeReader[]
): ChartDay[] {
	return days.map((day) => {
		if (!isCounted(day) || !day.compute) return gap(day.day, gapMark(day.state));
		const { compute } = day;
		return {
			day: day.day,
			mark: compute.is_complete === false ? 'incomplete' : 'counted',
			values: readers.map((read) => read(compute)),
			provisional: day.state === 'metered'
		};
	});
}

export type StorageKind = 'database' | 'bucket' | 'valkey';

/** The largest size of that kind seen in the day, in bytes. */
export function storageDays(days: readonly UsageDay[], kind: StorageKind): ChartDay[] {
	return days.map((day) => {
		if (!isCounted(day) || !day.storage) return gap(day.day, gapMark(day.state));
		const { storage } = day;
		const stored = kind === 'valkey' ? storage.valkey : storage[kind];
		// With hours missing, "had none" is not certain either (docs/USAGE_METERING.md in sakala-api).
		if (stored === null) return gap(day.day, storage.is_complete ? 'none' : 'unknown');
		const bytes = 'bytes_max' in stored ? stored.bytes_max : stored.used_bytes_max;
		if (bytes === null) return gap(day.day, 'unknown');
		return {
			day: day.day,
			mark: storage.is_complete ? 'counted' : 'incomplete',
			values: [bytes],
			provisional: day.state === 'metered'
		};
	});
}

export const hasValue = (day: ChartDay) => day.values.length > 0;
export const dayTotal = (day: ChartDay) => day.values.reduce((sum, value) => sum + value, 0);

/** The day with the most, the newest one when several tie. `null` without any counted day. */
export function peakDay(days: readonly ChartDay[]): ChartDay | null {
	return days
		.filter(hasValue)
		.reduce<ChartDay | null>(
			(peak, day) => (peak === null || dayTotal(day) >= dayTotal(peak) ? day : peak),
			null
		);
}

export const MARK_LABELS: Record<Exclude<DayMark, 'counted'>, string> = {
	incomplete: 'Kurang lengkap',
	pending: 'Belum dihitung',
	missed: 'Tidak tercatat',
	none: 'Tidak ada',
	unknown: 'Tidak diketahui'
};

export const PROVISIONAL_LABEL = 'Masih bisa berubah';

/** What stands beside a day's figures, or instead of them, in the table and the readout. */
export function dayRemark(day: ChartDay, noneLabel: string = MARK_LABELS.none): string | null {
	const remarks = [
		day.mark === 'none' ? noneLabel : day.mark === 'counted' ? null : MARK_LABELS[day.mark],
		day.provisional ? PROVISIONAL_LABEL : null
	].filter((remark) => remark !== null);
	if (remarks.length === 0) return null;
	const [first, ...rest] = remarks;
	return [first, ...rest.map((remark) => remark.toLowerCase())].join(', ');
}

export type SeriesText = { label: string };

/** One day as a sentence, for the readout and for a screen reader on the chart. */
export function describeDay(
	day: ChartDay,
	series: readonly SeriesText[],
	formatValue: (value: number) => string,
	noneLabel?: string
): string {
	const values = day.values.map((value, index) =>
		series.length > 1 ? `${series[index].label} ${formatValue(value)}` : formatValue(value)
	);
	const remark = dayRemark(day, noneLabel);
	return `${formatLongDay(day.day)}: ${[...values, ...(remark ? [remark.toLowerCase()] : [])].join(', ')}.`;
}

/** Today and, until about 00.30 WIB, yesterday. */
const DAYS_NORMALLY_PENDING = 2;

/** Whether a night was missed: a day that should have been counted by now is not. */
export function isOverdue(usage: Pick<WorkspaceUsage, 'days'>): boolean {
	return usage.days.slice(0, -DAYS_NORMALLY_PENDING).some((day) => day.state === 'pending');
}

export type DataNote = { id: string; title: string; days: string; text: string };

/**
 * Every kind of day that is not a full, final count, named once for the whole page: which days, and
 * what it means for the numbers. In the order they matter to someone reading the totals.
 */
export function dataNotes(usage: WorkspaceUsage): DataNote[] {
	const days = recordedDays(usage);
	const daysWhere = (test: (day: UsageDay) => boolean) => days.filter(test).map((day) => day.day);

	const incomplete = daysWhere(
		(day) =>
			isCounted(day) && (day.compute?.is_complete === false || day.storage?.is_complete === false)
	);
	const missed = daysWhere((day) => day.state === 'missed');
	const pending = daysWhere((day) => day.state === 'pending');
	const provisional = daysWhere((day) => day.state === 'metered');
	const start = days[0]?.day;

	const notes: (DataNote | null)[] = [
		incomplete.length > 0
			? {
					id: 'incomplete',
					title: MARK_LABELS.incomplete,
					days: formatDays(incomplete),
					text: 'Sebagian jamnya tidak terpantau, jadi pemakaian sebenarnya bisa lebih besar.'
				}
			: null,
		missed.length > 0
			? {
					id: 'missed',
					title: MARK_LABELS.missed,
					days: formatDays(missed),
					text: 'Pencatatan terhenti di hari itu. Pemakaiannya tidak diketahui, bukan nol.'
				}
			: null,
		pending.length > 0
			? {
					id: 'pending',
					title: MARK_LABELS.pending,
					days: formatDays(pending),
					text: isOverdue(usage)
						? 'Hitungannya tertunda, dan menyusul di malam berikutnya.'
						: 'Setiap hari dihitung setelah hari itu selesai, biasanya sekitar pukul 00.30 WIB.'
				}
			: null,
		provisional.length > 0
			? {
					id: 'provisional',
					title: PROVISIONAL_LABEL,
					days: formatDays(provisional),
					text: 'Angkanya final tiga hari setelah hari itu dimulai.'
				}
			: null,
		start !== undefined && usage.period.unavailable_days > 0
			? {
					id: 'start',
					title: 'Pencatatan dimulai',
					days: formatDay(start),
					text: 'Sebelum itu tidak ada data.'
				}
			: null
	];
	return notes.filter((note) => note !== null);
}
