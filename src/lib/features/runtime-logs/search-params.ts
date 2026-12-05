import {
	RUNTIME_LOG_STREAMS,
	type RuntimeLogSearch,
	type RuntimeLogStream
} from '$lib/api/resources/runtime-logs';
import type { ParamPatch } from '$lib/features/admin/url-state';
import { PROCESS_RULES, WEB_PROCESS } from '$lib/features/workloads/rules';

/*
 * The search lives in the query string, like the admin lists and the metrics range (`useListUrl`):
 * a search can be shared, reloaded, and walked back. The uptime email links here with `?since=`.
 * Anything the API would refuse is dropped while reading, so a bad link opens the default search.
 */

export const RUNTIME_LOG_PARAMS = {
	query: 'q',
	window: 'window',
	since: 'since',
	until: 'until',
	process: 'process',
	stream: 'stream'
} as const;

const HOUR_MS = 60 * 60 * 1_000;

export type RuntimeLogWindowOption = {
	value: string;
	label: string;
	/** How the empty state names it: `dalam 24 jam terakhir`. */
	phrase: string;
	hours: number;
};

/** The windows offered, shortest first. The longest is the API's `max_window_days` (7). */
export const RUNTIME_LOG_WINDOWS = [
	{ value: '1h', label: '1 jam', phrase: '1 jam terakhir', hours: 1 },
	{ value: '24h', label: '24 jam', phrase: '24 jam terakhir', hours: 24 },
	{ value: '7d', label: '7 hari', phrase: '7 hari terakhir', hours: 7 * 24 }
] as const satisfies readonly RuntimeLogWindowOption[];

export type RuntimeLogWindow = (typeof RUNTIME_LOG_WINDOWS)[number]['value'];

/** The API's own default when `since` is left out. */
export const DEFAULT_RUNTIME_LOG_WINDOW: RuntimeLogWindow = '24h';

/**
 * The browser's clock and the API's differ by seconds. The widest window starts this much later,
 * so `until` minus `since` never passes `max_window_days` and earns a 422.
 */
export const WIDEST_WINDOW_CLOCK_MARGIN_MS = 60_000;

/** SearchRuntimeLogsRequest: `q` is at most 200 characters. */
export const RUNTIME_LOG_QUERY_MAX_LENGTH = 200;

export type RuntimeLogFilters = {
	query: string;
	window: RuntimeLogWindow;
	/** A start picked by a link (the uptime email), ISO 8601. It wins over `window`. */
	since: string | null;
	until: string | null;
	/** `web`, a worker's name, or `''` for every process. */
	process: string;
	stream: RuntimeLogStream | '';
};

export function runtimeLogWindowOption(value: RuntimeLogWindow): RuntimeLogWindowOption {
	return (
		RUNTIME_LOG_WINDOWS.find((option) => option.value === value) ??
		(RUNTIME_LOG_WINDOWS.find(
			(option) => option.value === DEFAULT_RUNTIME_LOG_WINDOW
		) as RuntimeLogWindowOption)
	);
}

function readInstant(raw: string | null): string | null {
	if (!raw) return null;
	const time = Date.parse(raw);
	return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function readProcess(raw: string | null): string {
	const value = raw?.trim() ?? '';
	if (value.length > PROCESS_RULES.nameMaxLength) return '';
	return value === WEB_PROCESS || PROCESS_RULES.namePattern.test(value) ? value : '';
}

export function readRuntimeLogFilters(search: URLSearchParams): RuntimeLogFilters {
	const window = search.get(RUNTIME_LOG_PARAMS.window);
	const stream = search.get(RUNTIME_LOG_PARAMS.stream);
	const since = readInstant(search.get(RUNTIME_LOG_PARAMS.since));
	const until = readInstant(search.get(RUNTIME_LOG_PARAMS.until));
	return {
		query: (search.get(RUNTIME_LOG_PARAMS.query) ?? '')
			.trim()
			.slice(0, RUNTIME_LOG_QUERY_MAX_LENGTH),
		window: RUNTIME_LOG_WINDOWS.some((option) => option.value === window)
			? (window as RuntimeLogWindow)
			: DEFAULT_RUNTIME_LOG_WINDOW,
		since,
		// An end without a start, or before it, means nothing to the API.
		until: since && until && Date.parse(until) > Date.parse(since) ? until : null,
		process: readProcess(search.get(RUNTIME_LOG_PARAMS.process)),
		stream: (RUNTIME_LOG_STREAMS as readonly string[]).includes(stream ?? '')
			? (stream as RuntimeLogStream)
			: ''
	};
}

/** Picking a window drops a start from a link: one way to say when, never two. */
export function windowPatch(window: RuntimeLogWindow): ParamPatch {
	return {
		[RUNTIME_LOG_PARAMS.window]: window === DEFAULT_RUNTIME_LOG_WINDOW ? null : window,
		[RUNTIME_LOG_PARAMS.since]: null,
		[RUNTIME_LOG_PARAMS.until]: null
	};
}

/** The filters that changed what is searched, without the window. */
export function hasNarrowingFilters(filters: RuntimeLogFilters): boolean {
	return filters.query !== '' || filters.process !== '' || filters.stream !== '';
}

/** Back to everything in the default window. */
export const CLEAR_FILTERS_PATCH: ParamPatch = Object.fromEntries(
	Object.values(RUNTIME_LOG_PARAMS).map((key) => [key, null])
);

/**
 * What the first page asks the API. A preset window is counted back from now when the page is
 * read, so a reload moves it; a start from a link stays where it is.
 */
export function toRuntimeLogSearch(filters: RuntimeLogFilters, nowMs: number): RuntimeLogSearch {
	const window = runtimeLogWindowOption(filters.window);
	const widest = RUNTIME_LOG_WINDOWS[RUNTIME_LOG_WINDOWS.length - 1];
	const margin = window.value === widest.value ? WIDEST_WINDOW_CLOCK_MARGIN_MS : 0;
	return {
		q: filters.query || undefined,
		since: filters.since ?? new Date(nowMs - window.hours * HOUR_MS + margin).toISOString(),
		until: filters.since ? (filters.until ?? undefined) : undefined,
		process: filters.process || undefined,
		stream: filters.stream || undefined
	};
}

/**
 * The narrower preset to offer after `LOG_SEARCH_TOO_BROAD`: the widest one within the API's
 * suggestion that is narrower than what was searched. `null` when the search is already that narrow,
 * and only a more specific word or filter helps. A start from a link counts as wider than any preset.
 */
export function suggestedWindow(
	suggestedHours: number,
	filters: RuntimeLogFilters
): RuntimeLogWindow | null {
	const current = filters.since ? Infinity : runtimeLogWindowOption(filters.window).hours;
	const option = [...RUNTIME_LOG_WINDOWS]
		.reverse()
		.find((item) => item.hours <= suggestedHours && item.hours < current);
	return option?.value ?? null;
}
