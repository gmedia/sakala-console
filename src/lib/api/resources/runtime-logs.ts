import { z } from 'zod';
import { apiRequest } from '../client';
import type { components, operations } from '../generated/schema';

type GeneratedSearch = components['schemas']['RuntimeLogSearchResource'];
type GeneratedLine = components['schemas']['RuntimeLogLineResource'];
type SearchOperation = operations['v1.app.projects.runtime-logs.index'];
export type RuntimeLogQuery = NonNullable<SearchOperation['parameters']['query']>;
type TooBroadBody = Extract<
	SearchOperation['responses'][422]['content']['application/json'],
	{ code: 'LOG_SEARCH_TOO_BROAD' }
>;

/** The streams the API stores and filters on (`LogStream` in sakala-api). */
export const RUNTIME_LOG_STREAMS = [
	'stdout',
	'stderr',
	'system'
] as const satisfies readonly components['schemas']['LogStream'][];
export type RuntimeLogStream = (typeof RUNTIME_LOG_STREAMS)[number];

/** `per_page` is 1 to 200 on the API; the Console asks for 100 at a time, the API's default. */
export const RUNTIME_LOG_PAGE_SIZE = 100;

/**
 * One line, as `GET .../runtime-logs` sends it. `stream` stays a plain string, like the deployment
 * log, so a stream an older Console does not know still shows.
 */
const runtimeLogLineSchema = z.object({
	id: z.number().int(),
	/** A UUID: it goes into the line's link, so a malformed one drops the line, not the page. */
	deployment_id: z.uuid(),
	/** The deployment's number in the project's history. */
	deployment_sequence: z.number().int(),
	/** The line's number in its deployment's log, the one `#L{sequence}` points at. */
	sequence: z.number().int(),
	stream: z.string(),
	/** A worker's name; `null` for the web process. */
	process: z.string().nullable(),
	/** Starts with `[runtime] `, the agent's wire prefix. */
	message: z.string(),
	recorded_at: z.string()
}) satisfies z.ZodType<Omit<GeneratedLine, 'stream'> & { stream: string }>;

/** A broken line is dropped on its own, like a broken metric point, instead of failing the page. */
const linesSchema = z.array(z.unknown()).transform((items) =>
	items.flatMap((item) => {
		const parsed = runtimeLogLineSchema.safeParse(item);
		return parsed.success ? [parsed.data] : [];
	})
);

const searchResponseSchema = z.object({
	data: linesSchema,
	meta: z.object({
		per_page: z.number().int(),
		/** Pass back as `cursor`, with the same filters and window, for the next older page. */
		next_cursor: z.string().nullable(),
		/** The window searched, after the API's defaults and clamping to the retention. */
		window: z.object({ since: z.string(), until: z.string() }),
		retention_days: z.number().int(),
		/** The project's runtime log budget for the current UTC day. */
		today: z.object({
			/** The UTC day, `YYYY-MM-DD`. */
			day: z.string(),
			limit_bytes: z.number().int().nonnegative(),
			used_bytes: z.number().int().nonnegative(),
			/** Lines the agent sent after the budget ran out, which were not stored. */
			dropped_lines: z.number().int().nonnegative()
		})
	})
}) satisfies z.ZodType<unknown, Omit<GeneratedSearch, 'data'> & { data: unknown[] }>;

export type RuntimeLogLine = z.output<typeof runtimeLogLineSchema>;
export type RuntimeLogPage = z.output<typeof searchResponseSchema>;
export type RuntimeLogBudget = RuntimeLogPage['meta']['today'];

export function parseRuntimeLogPage(response: unknown): RuntimeLogPage {
	return searchResponseSchema.parse(response);
}

/** What the Console filters on. The window is ISO 8601; leaving it out lets the API decide. */
export type RuntimeLogSearch = {
	q?: string;
	since?: string;
	until?: string;
	process?: string;
	stream?: RuntimeLogStream;
	cursor?: string;
};

/**
 * Searches a project's runtime logs, newest first. Lines containing `sakala-uptime` (the uptime
 * check's own requests) stay out, as the API's default `include_probes=false`.
 */
export async function searchRuntimeLogs(
	projectId: string,
	search: RuntimeLogSearch
): Promise<RuntimeLogPage> {
	const params = {
		q: search.q || undefined,
		since: search.since,
		until: search.until,
		process: search.process,
		stream: search.stream,
		cursor: search.cursor,
		per_page: RUNTIME_LOG_PAGE_SIZE
	} satisfies RuntimeLogQuery;
	const response = await apiRequest<unknown>(
		`/api/v1/app/projects/${encodeURIComponent(projectId)}/runtime-logs`,
		{ params }
	);
	return parseRuntimeLogPage(response);
}

const tooBroadDetailsSchema = z.object({
	suggested_window_hours: z.number().int().positive()
}) satisfies z.ZodType<Pick<TooBroadBody, 'suggested_window_hours'>>;

/**
 * The window a `LOG_SEARCH_TOO_BROAD` refusal suggests trying instead, in hours. `null` when the
 * field is missing, so the caller falls back to the API's own message.
 */
export function parseTooBroadSuggestion(details: Record<string, unknown>): number | null {
	const parsed = tooBroadDetailsSchema.safeParse(details);
	return parsed.success ? parsed.data.suggested_window_hours : null;
}
