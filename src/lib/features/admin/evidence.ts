import type { AbuseReportDetail } from '$lib/api/resources/admin/abuse-reports';
import type { AlignedColumns } from '$lib/features/projects/monitoring/chart-data';
import { formatNumber } from './format';

/*
 * What a detector measured (docs/ABUSE.md "Detektor" in sakala-api), read field by field. Evidence is
 * a snapshot that lives as long as its report, written by whichever API ran then: a part that is
 * missing or in another shape is left out, and never takes the page down.
 */

export type EvidenceMinute = {
	/** Unix seconds. */
	t: number;
	values: Record<string, number>;
	/** What makes this minute's numbers a lower bound; empty for a whole minute. */
	gaps: string[];
};

export type Evidence = {
	rule: string | null;
	severity: string | null;
	/** Limits per measure; `minutes` apart from them. */
	thresholds: Record<string, number>;
	requiredMinutes: number | null;
	peak: Record<string, number>;
	ports: { protocol: string; port: number; connections: number | null }[];
	container: {
		process: string | null;
		replica: number | null;
		cpuLimitMillis: number | null;
	} | null;
	hadRequests: boolean | null;
	/** Oldest first. */
	minutes: EvidenceMinute[];
	/** Parts this Console does not know, to show as they came. */
	other: [key: string, value: unknown][];
};

type Raw = Record<string, unknown>;

/** As the API: watched for less than this, a minute may have missed part of what happened. */
const COMPLETE_MINUTE_SECONDS = 45;
const KNOWN_KEYS = [
	'rule',
	'severity',
	'thresholds',
	'peak',
	'top_dst_ports',
	'container',
	'had_requests',
	'minutes'
];

const isRaw = (value: unknown): value is Raw =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isRaw) : []);
const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
const number = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) ? value : null;

const numbers = (value: unknown): Record<string, number> =>
	Object.fromEntries(
		Object.entries(isRaw(value) ? value : {}).filter(
			(entry): entry is [string, number] => number(entry[1]) !== null
		)
	);

function minuteGaps(raw: Raw): string[] {
	const observed = number(raw.observed_seconds);
	const lost = raw.lost_events;
	return [
		observed !== null && observed < COMPLETE_MINUTE_SECONDS ? `diamati ${observed} detik` : null,
		typeof lost === 'number' && lost > 0 ? `${formatNumber(lost)} event hilang` : null,
		lost === null ? 'jumlah event hilang tidak diketahui' : null,
		raw.distinct_capped === true ? 'mencapai batas hitung' : null
	].filter((gap) => gap !== null);
}

/** Null when there is nothing to show at all: a person's report, or a detector that sent nothing. */
export function readEvidence(raw: AbuseReportDetail['evidence']): Evidence | null {
	if (Object.keys(raw).length === 0) return null;
	const { minutes: requiredMinutes = null, ...thresholds } = numbers(raw.thresholds);
	const container = isRaw(raw.container) ? raw.container : null;
	return {
		rule: text(raw.rule),
		severity: text(raw.severity),
		thresholds,
		requiredMinutes,
		peak: numbers(raw.peak),
		ports: list(raw.top_dst_ports).flatMap((item) => {
			const port = number(item.port);
			return port === null
				? []
				: [{ protocol: text(item.protocol) ?? '?', port, connections: number(item.new_conns) }];
		}),
		container: container && {
			process: text(container.process),
			replica: number(container.replica),
			cpuLimitMillis: number(container.cpu_limit_millis)
		},
		hadRequests: typeof raw.had_requests === 'boolean' ? raw.had_requests : null,
		minutes: list(raw.minutes)
			.flatMap((item) => {
				const t = Date.parse(text(item.ended_at) ?? '') / 1000;
				return Number.isFinite(t) ? [{ t, values: numbers(item), gaps: minuteGaps(item) }] : [];
			})
			.sort((a, b) => a.t - b.t),
		other: Object.entries(raw).filter(([key]) => !KNOWN_KEYS.includes(key))
	};
}

const MEASURES: Record<string, string> = {
	new_conns: 'Koneksi baru',
	distinct_dst_ips: 'Alamat berbeda',
	distinct_dst_pairs: 'Pasangan alamat dan port',
	distinct_dst_ports: 'Port berbeda',
	off_web_pairs: 'Pasangan di luar port web',
	cpu_percent_of_limit: 'CPU dari batasnya'
};
const PERCENT_MEASURES = ['cpu_percent_of_limit'];

/** A measure from a newer API shows as itself. */
export const measureLabel = (measure: string) => MEASURES[measure] ?? measure;
export const formatMeasure = (measure: string, value: number) =>
	`${formatNumber(value)}${PERCENT_MEASURES.includes(measure) ? '%' : ''}`;

export type RuleText = {
	label: string;
	/** When the rule is met, in words, with the limits that applied. */
	meaning: string;
	/** What the same numbers can also come from. */
	caveat: string;
};

/** "minimal 200 alamat", or "banyak alamat" when the limit did not come along. */
const atLeast = (value: number | null | undefined, what: string) =>
	value == null ? `banyak ${what}` : `minimal ${formatNumber(value)} ${what}`;
const during = (minutes: number | null, rest = '') =>
	minutes === null ? '' : ` selama ${formatNumber(minutes)} menit${rest}`;

export const DETECTOR_RULE_LABELS: Record<string, string> = {
	scan_severe: 'Pemindaian ke luar port web',
	scan_suspect: 'Dugaan pemindaian',
	fanout_sustained: 'Koneksi ke banyak alamat terus-menerus',
	cpu_sustained: 'CPU di batasnya terus-menerus'
};
export const detectorRuleLabel = (rule: string) => DETECTOR_RULE_LABELS[rule] ?? rule;

export function describeRule({ rule, thresholds, requiredMinutes }: Evidence): RuleText {
	const label = rule ? detectorRuleLabel(rule) : 'Aturan tidak tercatat';
	switch (rule) {
		case 'scan_severe':
			return {
				label,
				meaning: `Satu container menghubungi ${atLeast(thresholds.off_web_pairs, 'pasangan alamat dan port')} berbeda di luar port web dan DNS dalam satu menit${during(requiredMinutes, ' berturut-turut (satu menit boleh tidak teramati)')}.`,
				caveat:
					'Aplikasi peer-to-peer seperti BitTorrent dan WebRTC, dan FTP pasif, juga memakai ratusan port acak tanpa memindai.'
			};
		case 'scan_suspect':
			return {
				label,
				meaning: `Proyek ini menghubungi ${atLeast(thresholds.distinct_dst_pairs, 'pasangan alamat dan port')} atau ${atLeast(thresholds.distinct_dst_ips, 'alamat')} berbeda per menit${requiredMinutes === null ? '' : `, pada ${formatNumber(requiredMinutes)} dari 5 menit terakhir`}${thresholds.off_web_pairs === undefined ? '' : `. Satu menit saja juga cukup kalau ada minimal ${formatNumber(thresholds.off_web_pairs)} pasangan di luar port web dan DNS`}.`,
				caveat:
					'Pemeriksa tautan, crawler, dan pengirim webhook juga menghubungi banyak alamat. Lihat port tujuannya: kalau hampir semuanya 443 dan 80, pemindaian kurang mungkin tapi belum tersingkir.'
			};
		case 'fanout_sustained':
			return {
				label,
				meaning: `Proyek ini menghubungi ${atLeast(thresholds.distinct_dst_ips, 'alamat')} berbeda per menit${during(requiredMinutes, ' dalam setengah jam')}.`,
				caveat:
					'Proxy terlihat seperti ini, tapi crawler dan pengirim webhook yang terus bekerja juga.'
			};
		case 'cpu_sustained':
			return {
				label,
				meaning: `Satu container memakai ${thresholds.cpu_percent_of_limit === undefined ? 'hampir seluruh' : `minimal ${formatNumber(thresholds.cpu_percent_of_limit)}% dari`} batas CPU-nya${during(requiredMinutes, ' dalam satu jam')}.`,
				caveat:
					'Worker yang memang sibuk, misalnya render video, terlihat sama dengan penambang kripto.'
			};
		default:
			return {
				label,
				meaning: 'Console ini belum mengenal aturannya, jadi angkanya ditampilkan apa adanya.',
				caveat: 'Cek aplikasinya dulu sebelum menindak.'
			};
	}
}

/** The one measure to draw: the one furthest over its limit, or the first the minutes have. */
export function chartMeasure({ thresholds, minutes }: Evidence): string | null {
	const top = (measure: string) =>
		Math.max(...minutes.map((minute) => minute.values[measure] ?? -Infinity));
	const measured = (measure: string) => top(measure) > -Infinity;
	const ranked = Object.keys(thresholds)
		.filter((measure) => measured(measure) && thresholds[measure] > 0)
		.sort((a, b) => top(b) / thresholds[b] - top(a) / thresholds[a]);
	return ranked[0] ?? Object.keys(MEASURES).find(measured) ?? null;
}

/** The API adds these up over containers; `off_web_pairs` is the highest of a single one. */
const SUMMED_DESTINATIONS = ['distinct_dst_ips', 'distinct_dst_pairs', 'distinct_dst_ports'];

/** Whether two containers reaching one destination may have counted it twice. */
export const countsAcrossContainers = ({ minutes }: Evidence, measure: string) =>
	SUMMED_DESTINATIONS.includes(measure) &&
	minutes.some((minute) => (minute.values.containers ?? 0) > 1);

const MINUTE_SECONDS = 60;

export type EvidenceChart = {
	measure: string;
	limit: number | null;
	/** `[times, value]`, and the limit as a third column when there is one. */
	columns: AlignedColumns;
	xRange: [number, number];
	/** Whether the minutes lie on more than one day, so a time alone would not say which. */
	spansDays: boolean;
	highest: { t: number; value: number };
};

export function evidenceChart(evidence: Evidence): EvidenceChart | null {
	const measure = chartMeasure(evidence);
	if (measure === null) return null;
	const points = evidence.minutes.flatMap(({ t, values }) =>
		values[measure] === undefined ? [] : [{ t, value: values[measure] }]
	);
	const first = points[0].t;
	const last = points[points.length - 1].t;
	const limit = evidence.thresholds[measure] ?? null;
	// One point before the first bar, so the limit is a line even beside a single minute.
	const times = [first - MINUTE_SECONDS, ...points.map((point) => point.t)];
	const columns: AlignedColumns = [times, [null, ...points.map((point) => point.value)]];
	if (limit !== null) columns.push(times.map(() => limit));
	return {
		measure,
		limit,
		columns,
		xRange: [first - MINUTE_SECONDS, last + MINUTE_SECONDS],
		spansDays: last - first > 12 * 3600,
		highest: points.reduce((best, point) => (point.value > best.value ? point : best))
	};
}

/** Ports an admin meets often. Anything can listen on them, so the number always leads. */
const PORT_NAMES: Record<number, string> = {
	22: 'SSH',
	23: 'Telnet',
	25: 'SMTP',
	53: 'DNS',
	80: 'HTTP',
	443: 'HTTPS',
	445: 'SMB',
	3306: 'MySQL',
	3389: 'RDP',
	5432: 'PostgreSQL',
	6379: 'Redis'
};
export const portLabel = ({ protocol, port }: { protocol: string; port: number }) =>
	`${port}/${protocol}${PORT_NAMES[port] ? ` (${PORT_NAMES[port]})` : ''}`;

const WEB_PROCESS = 'web';

/** What visitors, or none of them, say about a container at its limit. */
export function describeVisitors({ hadRequests, container }: Evidence): string | null {
	if (hadRequests === null) return null;
	if (hadRequests) return 'Ada pengunjung selama jam itu, jadi bebannya bisa dari mereka.';
	return container?.process && container.process !== WEB_PROCESS
		? 'Tidak ada pengunjung selama jam itu, dan itu wajar untuk worker.'
		: 'Tidak ada pengunjung selama jam itu.';
}
