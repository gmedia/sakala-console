import { resolveRoute } from '$app/paths';
import { ApiError, LOG_SEARCH_TOO_BROAD, NetworkError } from '$lib/api/errors';
import {
	parseTooBroadSuggestion,
	type RuntimeLogBudget,
	type RuntimeLogLine
} from '$lib/api/resources/runtime-logs';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import { normalizeLogMessage } from '$lib/features/deployments/deployment-logs';
import { linePermalinkHash } from '$lib/features/deployments/log-tools';
import { formatBytes } from '$lib/utils/bytes';

/** What the agent puts before every runtime line (a wire contract, AGENT_API.md in sakala-api). */
export const RUNTIME_LINE_PREFIX = '[runtime] ';

/** From this share of the daily budget on, the page says the day is nearly full. */
export const BUDGET_NEAR_RATIO = 0.8;

/** Loaded pages kept on screen: 20 of 100 lines. Past that, narrowing the search is the way on. */
export const RUNTIME_LOG_MAX_PAGES = 20;

const DAY_MS = 24 * 60 * 60 * 1_000;

export const RUNTIME_LOG_COPY = {
	tab: 'Log',
	title: 'Log runtime',
	searchLabel: 'Cari di log runtime',
	searchPlaceholder: 'Cari teks, misalnya ECONNREFUSED',
	searchButton: 'Cari',
	windowLabel: 'Rentang',
	processLabel: 'Proses',
	allProcesses: 'Semua proses',
	streamLabel: 'Stream',
	allStreams: 'Semua stream',
	clearFilters: 'Hapus filter',
	reload: 'Muat ulang',
	loadOlder: 'Muat lebih lama',
	loadingOlder: 'Memuat...',
	loading: 'Memuat log runtime...',
	lineCount: (count: number) => `${count.toLocaleString('id-ID')} baris`,
	more: 'Ada baris yang lebih lama.',
	pageCap: 'Sudah 2.000 baris. Persempit pencarian untuk melihat yang lebih lama.',
	retention: (days: number) => `Log runtime disimpan ${days} hari.`,
	sinceLink: (time: string) => `Sejak ${time}`,
	emptyTitle: (phrase: string) => `Belum ada log runtime dalam ${phrase}`,
	emptySinceTitle: 'Belum ada log runtime sejak waktu itu',
	emptyDescription: 'Log muncul di sini saat aplikasimu menulis ke stdout atau stderr.',
	noMatchTitle: 'Tidak ada baris yang cocok',
	noMatchDescription: 'Ubah kata pencarian atau filternya, atau perlebar rentang waktunya.',
	widen: 'Cari 7 hari',
	unavailableTitle: 'Pencarian log belum tersedia',
	unavailableDescription:
		'Sakala ini belum menyalakan pencarian log runtime. Log tiap deployment tetap ada di Riwayat.',
	openHistory: 'Buka Riwayat',
	tooBroadTitle: 'Pencarian terlalu luas',
	narrowTo: (label: string) => `Persempit ke ${label}`,
	invalidTitle: 'Pencarian ini tidak bisa dijalankan',
	resetSearch: 'Mulai dari awal',
	rateLimited: (seconds: number | undefined) =>
		seconds
			? `Terlalu banyak pencarian. Coba lagi dalam ${seconds} detik.`
			: 'Terlalu banyak pencarian. Coba lagi sebentar lagi.',
	offline: 'Sakala tidak bisa dihubungi. Periksa koneksi internetmu, lalu coba lagi.',
	failed: 'Log runtime belum bisa dimuat. Coba lagi sebentar lagi.',
	retry: 'Coba lagi',
	lineLink: (sequence: number, deployment: number) =>
		`Buka baris ${sequence} di log deployment #${deployment}`,
	deploymentLabel: (deployment: number) => `#${deployment}`,
	today: 'Hari ini',
	yesterday: 'Kemarin'
} as const;

/**
 * Whether the installation searches runtime logs (`pilot-limits.runtime_log_search.enabled`). Off
 * until the limits arrive, and from an API before the feature: no Log tab then.
 */
export function runtimeLogSearchEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.runtime_log_search?.enabled === true;
}

/** The line as shown: without the wire prefix, colours, and terminal redraws. */
export function displayRuntimeMessage(message: string): string {
	const text = message.startsWith(RUNTIME_LINE_PREFIX)
		? message.slice(RUNTIME_LINE_PREFIX.length)
		: message;
	return normalizeLogMessage(text);
}

/** The line in its deployment's log, where the lines around it can be read. */
export function runtimeLineHref(
	projectId: string,
	line: Pick<RuntimeLogLine, 'deployment_id' | 'sequence'>
): string {
	const page = resolveRoute('/(app)/projects/[id]/deployments/[deploymentId]', {
		id: projectId,
		deploymentId: line.deployment_id
	});
	return `${page}${linePermalinkHash(line.sequence)}`;
}

/** Search results arrive newest first; this keeps that order and adds a heading per local day. */
export type RuntimeLogDay = { key: string; label: string; lines: RuntimeLogLine[] };

const dayFormat = new Intl.DateTimeFormat('id-ID', {
	weekday: 'long',
	day: 'numeric',
	month: 'short',
	year: 'numeric'
});
const hourMinuteFormat = new Intl.DateTimeFormat('id-ID', {
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});
const shortDateTimeFormat = new Intl.DateTimeFormat('id-ID', {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

function localDayKey(date: Date): string {
	return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function runtimeDayLabel(date: Date, now: Date): string {
	const key = localDayKey(date);
	if (key === localDayKey(now)) return RUNTIME_LOG_COPY.today;
	if (key === localDayKey(new Date(now.getTime() - DAY_MS))) return RUNTIME_LOG_COPY.yesterday;
	return dayFormat.format(date);
}

export function groupRuntimeLinesByDay(
	lines: readonly RuntimeLogLine[],
	now: Date
): RuntimeLogDay[] {
	const days: RuntimeLogDay[] = [];
	for (const line of lines) {
		const date = new Date(line.recorded_at);
		const key = localDayKey(date);
		const last = days.at(-1);
		if (last?.key === key) last.lines.push(line);
		else days.push({ key, label: runtimeDayLabel(date, now), lines: [line] });
	}
	return days;
}

/** `5 Des 14.46`, for a start that came from a link. */
export function formatSince(iso: string): string {
	return shortDateTimeFormat.format(new Date(iso));
}

export type BudgetNotice = { tone: 'warning' | 'info'; title: string; detail: string };

/**
 * A notice about today's runtime log budget, only when it matters: nearly full, or full and lines
 * are being dropped. The day is a UTC day, so it ends at 07.00 WIB; the time is said locally.
 */
export function budgetNotice(budget: RuntimeLogBudget): BudgetNotice | null {
	const { limit_bytes: limit, used_bytes: used, dropped_lines: dropped } = budget;
	if (limit <= 0) return null;
	const dayEnd = Date.parse(`${budget.day}T00:00:00Z`) + DAY_MS;
	const reset = Number.isNaN(dayEnd) ? null : hourMinuteFormat.format(new Date(dayEnd));
	const until = reset ? ` sampai pukul ${reset}` : '';
	if (dropped > 0 || used >= limit) {
		return {
			tone: 'warning',
			title: `Batas log hari ini (${formatBytes(limit)}) tercapai`,
			detail:
				dropped > 0
					? `${dropped.toLocaleString('id-ID')} baris baru tidak disimpan. Penyimpanan lanjut${until}.`
					: `Baris baru tidak disimpan${until}.`
		};
	}
	if (used / limit >= BUDGET_NEAR_RATIO) {
		return {
			tone: 'info',
			title: `Log hari ini ${formatBytes(used)} dari ${formatBytes(limit)}`,
			detail: `Setelah batasnya tercapai, baris baru tidak disimpan${until}.`
		};
	}
	return null;
}

export type RuntimeLogFailure =
	| { kind: 'too_broad'; message: string; suggestedHours: number | null }
	| { kind: 'unavailable' }
	| { kind: 'invalid'; message: string }
	| { kind: 'rate_limited'; message: string }
	| { kind: 'failed'; message: string };

/** What a failed search means for the person reading. */
export function runtimeLogFailure(error: unknown): RuntimeLogFailure {
	if (error instanceof ApiError) {
		if (error.code === LOG_SEARCH_TOO_BROAD) {
			return {
				kind: 'too_broad',
				message: error.message,
				suggestedHours: parseTooBroadSuggestion(error.details)
			};
		}
		if (error.status === 404) return { kind: 'unavailable' };
		if (error.isValidationError) return { kind: 'invalid', message: error.message };
		if (error.isRateLimited) {
			return {
				kind: 'rate_limited',
				message: RUNTIME_LOG_COPY.rateLimited(error.retryAfterSeconds)
			};
		}
	}
	if (error instanceof NetworkError) return { kind: 'failed', message: RUNTIME_LOG_COPY.offline };
	return { kind: 'failed', message: RUNTIME_LOG_COPY.failed };
}

/** A 4xx answer will not change by asking again; a network hiccup or a 5xx might. */
export function retryRuntimeLogSearch(failureCount: number, error: unknown): boolean {
	if (error instanceof ApiError && error.status < 500) return false;
	return failureCount < 1;
}
