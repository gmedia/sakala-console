import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

type GeneratedUsage = components['schemas']['WorkspaceUsageResource'];
type GeneratedDay = GeneratedUsage['days'][number];
type GeneratedProject = GeneratedUsage['projects'][number];
type GeneratedQuotas = components['schemas']['WorkspaceQuotasResource'];
type GeneratedGauge = GeneratedQuotas['quotas'][number];

/*
 * Metered usage and current use against the limits (sakala-api #288, docs/USAGE_METERING.md there).
 * States, quota names, and levels stay plain strings, so a value from a newer API is shown as
 * unknown or left out instead of failing the page. `null` is never zero in either answer.
 */

const count = z.number().int().nonnegative();
const amount = z.number().nonnegative();

const computeFields = {
	/** Minutes with a running container, added up over the replicas. */
	web_container_minutes: count,
	worker_container_minutes: count,
	job_seconds: count,
	build_seconds: count,
	memory_mb_minutes: count,
	cpu_core_minutes: amount,
	/** `null` when no container ran or should have run, such as a static site. */
	coverage_ratio: amount.nullable(),
	/** `false`: the figures are a lower bound. `null` with `coverage_ratio`. */
	is_complete: z.boolean().nullable()
};
const computeSchema = z.object(computeFields) satisfies z.ZodType<
	NonNullable<GeneratedDay['compute']>
>;

const storedBytesSchema = z.object({
	bytes_max: count.nullable(),
	byte_hours: count.nullable()
});
const storageFields = {
	/** Each kind is `null` when the workspace had none, its figures when no size was ever known. */
	database: storedBytesSchema.nullable(),
	bucket: storedBytesSchema.nullable(),
	valkey: z
		.object({ used_bytes_max: count.nullable(), reserved_byte_hours: count.nullable() })
		.nullable(),
	coverage_ratio: amount,
	is_complete: z.boolean()
};
const storageSchema = z.object(storageFields) satisfies z.ZodType<
	NonNullable<GeneratedDay['storage']>
>;

const daySchema = z.object({
	/** A WIB day, `YYYY-MM-DD`. */
	day: z.iso.date(),
	/** Read before the figures: `closed`, `metered`, `pending`, `missed`, or `unavailable`. */
	state: z.string(),
	computed_at: z.string().nullable(),
	compute: computeSchema.nullable(),
	storage: storageSchema.nullable()
}) satisfies z.ZodType<Omit<GeneratedDay, 'state'> & { state: string }>;

const projectSchema = z.object({
	project_id: z.string(),
	/** `present`, `deleted` (waits for its purge), or `gone` (purged, or in another workspace now). */
	state: z.string(),
	name: z.string().nullable(),
	slug: z.string().nullable(),
	...computeFields,
	incomplete_days: count
}) satisfies z.ZodType<Omit<GeneratedProject, 'state'> & { state: string }>;

const workspaceUsageSchema = z.object({
	workspace_id: z.string(),
	period: z.object({
		from: z.iso.date(),
		to: z.iso.date(),
		timezone: z.string(),
		is_final: z.boolean(),
		closed_days: count,
		metered_days: count,
		pending_days: count,
		missed_days: count,
		unavailable_days: count
	}),
	/** Sums over the counted days; `null` while there is none. */
	totals: z.object({
		compute: z.object({ ...computeFields, incomplete_days: count }).nullable(),
		storage: z.object({ ...storageFields, incomplete_days: count }).nullable()
	}),
	/** Every day of the period, oldest first. */
	days: z.array(daySchema),
	/** At most 100, the most container time first; `projects_count` counts them all. */
	projects: z.array(projectSchema),
	projects_count: count
}) satisfies z.ZodType<
	Omit<GeneratedUsage, 'days' | 'projects'> & {
		days: (Omit<GeneratedDay, 'state'> & { state: string })[];
		projects: (Omit<GeneratedProject, 'state'> & { state: string })[];
	}
>;

export type WorkspaceUsage = z.output<typeof workspaceUsageSchema>;
export type UsageDay = WorkspaceUsage['days'][number];
export type UsageCompute = NonNullable<UsageDay['compute']>;
export type UsageStorage = NonNullable<UsageDay['storage']>;
export type UsageProject = WorkspaceUsage['projects'][number];

const gaugeSchema = z.object({
	quota: z.string(),
	unit: z.string(),
	/** `null`: a bucket or Valkey store its node has not measured yet. */
	used: amount.nullable(),
	/** `null`: no limit. `0`: this workspace may have none. */
	limit: amount.nullable(),
	level: z.string().nullable(),
	/** The bucket or store of `bucket_usage` and `valkey_usage`. */
	resource: z.object({ id: z.string(), name: z.string() }).nullable()
}) satisfies z.ZodType<
	Omit<GeneratedGauge, 'quota' | 'unit' | 'level'> & {
		quota: string;
		unit: string;
		level: string | null;
	}
>;

const workspaceQuotasSchema = z.object({
	workspace_id: z.string(),
	/** Share of a limit, in percent, from which `level` is `warning`. */
	warning_percent: amount,
	quotas: z.array(gaugeSchema)
});

export type WorkspaceQuotas = z.output<typeof workspaceQuotasSchema>;
export type QuotaGauge = WorkspaceQuotas['quotas'][number];

/**
 * Whose route answers: members read their workspaces, admins have a route of their own for any
 * workspace, and the API refuses each on the other's.
 */
export type UsageScope = 'app' | 'admin';

const workspacePath = (scope: UsageScope, workspaceId: string) =>
	`api/v1/${scope}/workspaces/${encodeURIComponent(workspaceId)}`;

export function parseWorkspaceUsage(response: unknown): WorkspaceUsage {
	return z.object({ data: workspaceUsageSchema }).parse(response).data;
}

export function parseWorkspaceQuotas(response: unknown): WorkspaceQuotas {
	return z.object({ data: workspaceQuotasSchema }).parse(response).data;
}

/** Up to today. Without `from` the API answers the last 30 WIB days. 404 while metering is off. */
export async function getWorkspaceUsage(
	scope: UsageScope,
	workspaceId: string,
	from?: string
): Promise<WorkspaceUsage> {
	return parseWorkspaceUsage(
		await apiRequest<unknown>(`${workspacePath(scope, workspaceId)}/usage`, { params: { from } })
	);
}

/** Works with metering on or off. */
export async function getWorkspaceQuotas(
	scope: UsageScope,
	workspaceId: string
): Promise<WorkspaceQuotas> {
	return parseWorkspaceQuotas(
		await apiRequest<unknown>(`${workspacePath(scope, workspaceId)}/quotas`)
	);
}
