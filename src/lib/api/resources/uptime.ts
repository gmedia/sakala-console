import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

type GeneratedUptime = components['schemas']['ProjectUptimeResource'];
type GeneratedIncident = components['schemas']['ProjectUptimeIncidentResource'];

/*
 * The enums stay plain strings, like `status` elsewhere (docs/API_CLIENT.md): a value from a newer
 * API still shows, and every label has a fallback. The known values are listed for the copy.
 */
export const UPTIME_STATUSES = [
	'unknown',
	'up',
	'down',
	'not_monitored'
] as const satisfies readonly components['schemas']['UptimeStatus'][];
export type UptimeStatus = (typeof UPTIME_STATUSES)[number];

export const UPTIME_NOT_MONITORED_REASONS = [
	'sleeping',
	'stopped',
	'deploying',
	'suspended',
	'static_files',
	'node_unsupported',
	'no_recent_checks'
] as const satisfies readonly components['schemas']['UptimeNotMonitoredReason'][];
export type UptimeNotMonitoredReason = (typeof UPTIME_NOT_MONITORED_REASONS)[number];

export const UPTIME_FAILURE_REASONS = [
	'http_5xx',
	'no_connection',
	'timeout',
	'unresolved'
] as const satisfies readonly components['schemas']['UptimeFailureReason'][];
export type UptimeFailureReason = (typeof UPTIME_FAILURE_REASONS)[number];

type Widened<T, K extends keyof T> = Omit<T, K> & {
	[P in K]: null extends T[P] ? string | null : string;
};

const incidentSchema = z.object({
	id: z.string(),
	/** The deployment that was serving; `null` once it is deleted. */
	deployment_id: z.string().nullable(),
	/** The first failed check. */
	started_at: z.string(),
	/** `null` while the app still does not answer. */
	ended_at: z.string().nullable(),
	reason: z.string(),
	/** For `http_5xx`. */
	status_code: z.number().int().nullable(),
	/** `recovered`, `not_monitored` (checking stopped), or `null` while open. */
	ended_reason: z.string().nullable(),
	/** Whether the down email went to someone. */
	notified: z.boolean()
}) satisfies z.ZodType<Widened<GeneratedIncident, 'reason' | 'ended_reason'>>;

const uptimeSchema = z.object({
	status: z.string(),
	/** Why it is not checked now; `null` unless `status` is `not_monitored`. */
	not_monitored_reason: z.string().nullable(),
	/** When the stored status last changed; `null` before the first check. */
	status_since: z.string().nullable(),
	/** The last check counted; written at most every 5 minutes while nothing changes. */
	last_checked_at: z.string().nullable(),
	consecutive_failures: z.number().int().nonnegative(),
	last_failure: z
		.object({
			reason: z.string(),
			status_code: z.number().int().nullable(),
			checked_at: z.string().nullable()
		})
		.nullable(),
	/** Seconds the app did not answer in the last 7 days, an open incident included. */
	downtime_seconds_7d: z.number().int().nonnegative(),
	/** The last 7 days, newest first, at most 20. */
	incidents: z.array(incidentSchema),
	/** Checks in a row that make an app down, and up again. */
	policy: z.object({
		failures_before_alert: z.number().int().positive(),
		successes_before_recovery: z.number().int().positive()
	})
}) satisfies z.ZodType<
	Omit<
		Widened<GeneratedUptime, 'status' | 'not_monitored_reason'>,
		'last_failure' | 'incidents'
	> & {
		last_failure: { reason: string; status_code: number | null; checked_at: string | null } | null;
		incidents: z.output<typeof incidentSchema>[];
	}
>;

const uptimeResponseSchema = z.object({ data: uptimeSchema });

export type ProjectUptime = z.output<typeof uptimeSchema>;
export type UptimeIncident = z.output<typeof incidentSchema>;

export function parseProjectUptimeResponse(response: unknown): ProjectUptime {
	return uptimeResponseSchema.parse(response).data;
}

/** Answers 404 while `SAKALA_UPTIME_ALERTS_ENABLED` is off. */
export async function getProjectUptime(projectId: string): Promise<ProjectUptime> {
	const response = await apiRequest<unknown>(
		`/api/v1/app/projects/${encodeURIComponent(projectId)}/uptime`
	);
	return parseProjectUptimeResponse(response);
}
