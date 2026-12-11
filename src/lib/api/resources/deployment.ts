import { z } from 'zod';
import { apiRequest } from '../client';
import type { components, operations, paths } from '../generated/schema';
import {
	BUILT_FROM_SCRATCH,
	DEPLOYMENT_BUILD_FALLBACK_REASONS,
	toFallbackReason
} from './deployment-build';

export type GeneratedDeployment = components['schemas']['DeploymentResource'];
/**
 * `status` and `trigger` stay plain strings, as the schema below parses them: a value added by a
 * newer API still renders, and `status-config.ts` falls back for a status it does not know.
 */
export type Deployment = Omit<
	GeneratedDeployment,
	'status' | 'trigger' | RollbackDeploymentField
> & {
	status: string;
	trigger: string;
} & Partial<Pick<GeneratedDeployment, RollbackDeploymentField>>;

/** Added by the API with rollback and `triggered_by`, so an older one leaves them out. */
type RollbackDeploymentField = 'triggered_by' | 'rollback' | 'rollback_target';
export type DeploymentTriggeredBy = GeneratedDeployment['triggered_by'];
export type DeploymentRollback = NonNullable<GeneratedDeployment['rollback']>;
export type DeploymentRollbackTarget = NonNullable<GeneratedDeployment['rollback_target']>;

export type { DeploymentBuild, DeploymentBuildFallbackReason } from './deployment-build';

export type GeneratedDeploymentEvent = components['schemas']['DeploymentEventResource'];
/** What the parser returns: an event without `occurred_at` is dropped, so it is never `null` here. */
export type DeploymentEvent = z.output<typeof deploymentEventSchema>;

export type GeneratedDeploymentLog = components['schemas']['DeploymentLogResource'];
/** What the parser returns: a row without `recorded_at` is dropped, so it is never `null` here. */
export type DeploymentLog = z.output<typeof deploymentLogSchema>;

type DeploymentResponse = Omit<
	operations['projects.deployments.show']['responses'][200]['content']['application/json'],
	'data'
> & { data: Deployment };

// These routes have no name, so their generated operation id comes from the controller and changes
// with it. The path is the stable key.
type DeploymentEventsPath = paths['/v1/app/projects/{project}/deployments/{deployment}/events'];
type DeploymentLogsPath = paths['/v1/app/projects/{project}/deployments/{deployment}/logs'];
type GeneratedDeploymentEventsResponse =
	DeploymentEventsPath['get']['responses'][200]['content']['application/json'];
export type DeploymentEventsResponse = Omit<GeneratedDeploymentEventsResponse, 'data'> & {
	data: DeploymentEvent[];
};
type GeneratedDeploymentLogsResponse =
	DeploymentLogsPath['get']['responses'][200]['content']['application/json'];
export type DeploymentLogsResponse = Omit<GeneratedDeploymentLogsResponse, 'data'> & {
	data: DeploymentLog[];
};

export class DeploymentEventsTruncationError extends Error {
	readonly name = 'DeploymentEventsTruncationError';
	readonly isRetryable = false;

	constructor(
		readonly deploymentId: string,
		readonly pagesFetched: number,
		readonly eventsFetched: number,
		readonly remainingCursor: string
	) {
		super(
			`[getAllDeploymentEvents] Truncated at ${pagesFetched} pages ` +
				`(${eventsFetched} events) for deployment ${deploymentId}; ` +
				`next_cursor still present: ${remainingCursor}. ` +
				`Increase MAX_EVENT_PAGES or add "since_sequence" on the backend.`
		);
	}
}

const MAX_EVENT_PAGES = 50;
/** The most the API allows. Its default of 6 would cost one request per 6 events on every read. */
const EVENT_PAGE_SIZE = 10;

/**
 * These fields only decorate a screen, and PHP encodes an empty map as `[]`. A surprise in one of
 * them must not take the whole deployment page down, so it reads as "not known".
 */
function decorative<T extends z.ZodType>(schema: T) {
	return schema.nullable().catch(({ issues, input }) => {
		// An empty list is just how PHP says "empty". Anything else is drift someone should see.
		if (input !== undefined && !(Array.isArray(input) && input.length === 0)) {
			console.warn('[deployment] field diabaikan karena bentuknya tidak dikenal', issues);
		}
		return null;
	});
}

const deploymentFailureSchema = z.object({
	code: z.string(),
	category: z.string(),
	summary: z.string(),
	recovery_hint: z.string(),
	user_fixable: z.boolean(),
	detail: z.string().nullable(),
	stage: z
		.enum(['queued', 'cloning', 'analyzing', 'building', 'deploying', 'routing', 'health_checking'])
		.nullable()
		.catch(null)
});

const requestedResourcesSchema = z.object({
	memory_mb: z.number().nullable(),
	cpu_millis: z.number().nullable(),
	pids_limit: z.number().nullable()
});

const appliedResourcesSchema = z.object({
	memory_mb: z.number().nullable(),
	cpu_millis: z.number().nullable(),
	pids_limit: z.number().nullable()
});

const effectiveResourcesSchema = z.object({
	resources: z.object({
		memory_mb: z.number(),
		cpu_millis: z.number(),
		pids_limit: z.number()
	}),
	timeouts: z.object({
		build_timeout_seconds: z.number(),
		start_timeout_seconds: z.number(),
		command_timeout_seconds: z.number()
	}),
	log_bounds: z.object({
		max_line_length: z.number(),
		max_batch_lines: z.number(),
		max_total_bytes: z.number()
	})
});

const deploymentBuildSchema = z
	.object({
		mode: z.enum(['built', 'reused']).catch('built'),
		image_source_deployment_id: z.string().nullable().catch(null),
		image_source_sequence: z.number().nullable().catch(null),
		fallback_reason: z
			.enum(DEPLOYMENT_BUILD_FALLBACK_REASONS)
			.nullable()
			.catch(({ input }) => (input == null ? null : toFallbackReason(input)))
	})
	.catch(({ issues, input }) => {
		if (input !== undefined) {
			console.warn('[deployment] build diabaikan karena bentuknya tidak dikenal', issues);
		}
		return BUILT_FROM_SCRATCH;
	});

export const deploymentSchema = z.object({
	id: z.string(),
	project_id: z.string(),
	sequence: z.number(),
	branch: z.string(),
	status: z.string(),
	trigger: z.string(),
	commit_sha: z.string().nullable(),
	commit_message: z.string().nullable(),
	// Parsed for the contract, never shown: a node-local tag and a node ID. See docs/API_CLIENT.md.
	image_reference: z.string().nullable(),
	requested_resources: decorative(requestedResourcesSchema),
	effective_resources: decorative(effectiveResourcesSchema),
	applied_resources: decorative(appliedResourcesSchema),
	finalization_deferred: z.boolean(),
	finalization_deferred_reason: decorative(z.enum(['grace_elapsed', 'runtime_error'])),
	agent_node_id: z.string().nullable(),
	is_active: z.boolean(),
	cancel_requested_at: z.string().nullable(),
	queue_state: decorative(z.enum(['assigned', 'waiting_for_node', 'waiting_for_inspection'])),
	/**
	 * An estimate of the place in its node's build queue while `queue_state` is `assigned`: 1 means
	 * nothing is ahead. Null otherwise, and missing from an API before sakala-api #237.
	 */
	queue_position: z.number().int().positive().nullable().default(null),
	started_at: z.string().nullable(),
	finished_at: z.string().nullable(),
	cancelled_at: z.string().nullable(),
	failure_code: z.string().nullable(),
	failure_summary: z.string().nullable(),
	failure: decorative(deploymentFailureSchema),
	build: deploymentBuildSchema,
	// A kind this Console does not know reads as no actor, so the trigger keeps its plain label.
	triggered_by: z
		.object({
			kind: z.enum(['user', 'github_push', 'system']),
			name: z.string().nullable(),
			user_id: z.number().nullable()
		})
		.optional()
		.catch(undefined),
	rollback: decorative(
		z.object({
			target_deployment_id: z.string().nullable(),
			target_sequence: z.number().nullable()
		})
	).optional(),
	rollback_target: decorative(z.object({ image_expected: z.boolean() })).optional(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable()
}) satisfies z.ZodType<Deployment>;

const deploymentEventSchema = z.object({
	sequence: z.number(),
	level: z.enum(['info', 'warning', 'error']),
	type: z.string().nullable(),
	message: z.string(),
	metadata: decorative(z.record(z.string(), z.unknown())),
	occurred_at: z.string()
}) satisfies z.ZodType<GeneratedDeploymentEvent>;

const deploymentResponseSchema = z.object({
	data: deploymentSchema
}) satisfies z.ZodType<DeploymentResponse>;

/**
 * One log line. `process` names the worker, or `job` for a scheduled run's output (ADR-022); `null`
 * for the deployment's own lines (build, release command, web), and for an API before workers.
 */
export const deploymentLogSchema = z.object({
	sequence: z.number(),
	stream: z.enum(['stdout', 'stderr', 'system']),
	process: z.string().nullable().optional(),
	message: z.string(),
	recorded_at: z.string()
}) satisfies z.ZodType<
	Omit<GeneratedDeploymentLog, 'process'> & { process?: string | null },
	unknown
>;

export const cursorLinksSchema = z.object({
	first: z.string().nullable(),
	last: z.string().nullable(),
	prev: z.string().nullable(),
	next: z.string().nullable()
});

export const cursorMetaSchema = z.object({
	path: z.string().nullable(),
	per_page: z.number(),
	next_cursor: z.string().nullable(),
	prev_cursor: z.string().nullable()
});

/** One bad row is dropped and reported, so the rows around it still reach the screen. */
export function tolerantList<T extends z.ZodType>(item: T, label: string) {
	return z.array(z.unknown()).transform((rows) =>
		rows.flatMap((row) => {
			const parsed = item.safeParse(row);
			if (parsed.success) return [parsed.data as z.output<T>];
			console.warn(`[deployment] ${label} dilewati karena bentuknya tidak dikenal`, parsed.error);
			return [];
		})
	);
}

const deploymentEventsResponseSchema = z.object({
	data: tolerantList(deploymentEventSchema, 'event'),
	links: cursorLinksSchema,
	meta: cursorMetaSchema
}) satisfies z.ZodType<GeneratedDeploymentEventsResponse>;

const deploymentLogsResponseSchema = z.object({
	data: tolerantList(deploymentLogSchema, 'baris log'),
	links: cursorLinksSchema,
	meta: cursorMetaSchema
}) satisfies z.ZodType<DeploymentLogsResponse>;

export async function getDeployment(
	project: string,
	deployment: string
): Promise<DeploymentResponse> {
	const response = await apiRequest<unknown>(
		`api/v1/app/projects/${project}/deployments/${deployment}`
	);

	try {
		return parseDeploymentResponse(response);
	} catch (error) {
		console.error('[getDeployment] ZodError', error);
		console.error('[getDeployment] response', response);
		throw error;
	}
}

export async function getDeploymentEvents(
	project: string,
	deployment: string,
	params?: { cursor?: string; per_page?: number }
): Promise<DeploymentEventsResponse> {
	const response = await apiRequest<unknown>(
		`api/v1/app/projects/${project}/deployments/${deployment}/events`,
		{ params }
	);

	return parseDeploymentEventsResponse(response);
}

/**
 * One page of logs. With `order=desc` the first page holds the newest lines and `next_cursor` walks
 * back through older ones. `per_page` goes up to 200.
 */
export async function getDeploymentLogs(
	project: string,
	deployment: string,
	params?: { cursor?: string; per_page?: number; order?: 'asc' | 'desc' }
): Promise<DeploymentLogsResponse> {
	const response = await apiRequest<unknown>(
		`api/v1/app/projects/${project}/deployments/${deployment}/logs`,
		{ params }
	);

	return parseDeploymentLogsResponse(response);
}

/**
 * Asks the API to stop a deployment. A queued one is cancelled at once; a running one keeps its
 * status and gets `cancel_requested_at` until its node has stopped it. The API repeats 200 for one
 * that is already cancelled and answers 409 `DEPLOYMENT_ALREADY_FINISHED` for a finished one.
 */
export async function cancelDeployment(
	project: string,
	deployment: string
): Promise<DeploymentResponse> {
	const response = await apiRequest<unknown>(
		`api/v1/app/projects/${project}/deployments/${deployment}/cancel`,
		{ method: 'POST' }
	);

	return parseDeploymentResponse(response);
}

/**
 * Deploys the version of an earlier successful deployment again, as a new deployment with trigger
 * `rollback`. The same key for the same target returns the same deployment, so a retry after a lost
 * answer starts nothing twice. Refused with 409 `DEPLOYMENT_NOT_ROLLBACK_TARGET`, or as a deploy is.
 */
export async function rollbackDeployment(
	project: string,
	deployment: string,
	idempotencyKey: string
): Promise<DeploymentResponse> {
	const response = await apiRequest<unknown>(
		`api/v1/app/projects/${project}/deployments/${deployment}/rollback`,
		{ method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }
	);

	return parseDeploymentResponse(response);
}

/** Where the next read starts: the page it ended on, since new events land at the end of that page. */
export type DeploymentEventsRead = DeploymentEventsResponse & { resumeCursor?: string };

/**
 * Events are only ever added, so a read after the first goes on from the page the last one ended on
 * instead of walking the list again from the start.
 */
export async function getAllDeploymentEvents(
	project: string,
	deployment: string,
	previous?: DeploymentEventsRead
): Promise<DeploymentEventsRead> {
	const bySequence = new Map<number, DeploymentEvent>(
		previous?.data.map((event) => [event.sequence, event])
	);
	let cursor = previous?.resumeCursor;
	let pageCount = 0;
	let fetched = 0;
	let lastResponse: DeploymentEventsResponse | null = null;

	while (pageCount < MAX_EVENT_PAGES) {
		pageCount++;
		lastResponse = await getDeploymentEvents(project, deployment, {
			cursor,
			per_page: EVENT_PAGE_SIZE
		});
		fetched += lastResponse.data.length;
		for (const event of lastResponse.data) bySequence.set(event.sequence, event);

		const nextCursor = lastResponse.meta.next_cursor;
		if (!nextCursor) {
			const data = [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
			return {
				data,
				links: lastResponse.links,
				meta: {
					path: lastResponse.meta.path,
					per_page: data.length,
					next_cursor: null,
					prev_cursor: null
				},
				resumeCursor: cursor
			};
		}

		cursor = nextCursor;
	}

	throw new DeploymentEventsTruncationError(
		deployment,
		pageCount,
		fetched,
		lastResponse?.meta.next_cursor ?? 'unknown'
	);
}

export function parseDeploymentResponse(response: unknown): DeploymentResponse {
	return deploymentResponseSchema.parse(response);
}

export function parseDeploymentEventsResponse(response: unknown): DeploymentEventsResponse {
	return deploymentEventsResponseSchema.parse(response);
}

export function parseDeploymentLogsResponse(response: unknown): DeploymentLogsResponse {
	return deploymentLogsResponseSchema.parse(response);
}
