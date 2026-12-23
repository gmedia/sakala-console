import { z } from 'zod';
import { apiRequest } from '../../client';
import type { components } from '../../generated/schema';
import { paginated, single, type Paginated, type QueryParams } from './common';

/*
 * Abuse reports and appeals, for admins (docs/ABUSE.md in sakala-api, #294 to #296). Every endpoint
 * answers 404 while `SAKALA_ABUSE_REPORTS_ENABLED` is off. Checked against tests/fixtures/abuse.
 *
 * Everything a reporter sent (`target_url`, `target_host`, `description`) is hostile input: show it
 * as text, never as HTML or a link. `reporter` and the notes stay on the admin's own pages.
 */

export type AbuseCategory = components['schemas']['AbuseReportCategory'];
export type AbuseSeverity = components['schemas']['AbuseReportSeverity'];
export type AbuseSource = components['schemas']['AbuseReportSource'];
export type AbuseStatus = components['schemas']['AbuseReportStatus'];

const personSchema = z.object({ id: z.number(), name: z.string() });
const reportRefSchema = z.object({ id: z.string(), reference: z.string() });
/** PHP writes an empty map as `[]`. */
const mapSchema = z
	.union([z.record(z.string(), z.unknown()), z.array(z.unknown())])
	.nullable()
	.transform((value): Record<string, unknown> => (Array.isArray(value) ? {} : (value ?? {})));

const matchedProjectSchema = z.object({
	id: z.string(),
	name: z.string(),
	slug: z.string(),
	status: z.string()
});

export const abuseReportSchema = z.object({
	id: z.string(),
	/** `LP-` and ten characters; what a reporter or an appellant quotes. */
	reference: z.string(),
	/** Enum-like fields stay strings: a value from a newer API shows as itself. */
	source: z.string(),
	category: z.string(),
	status: z.string(),
	severity: z.string().nullable(),
	target_url: z.string().nullable(),
	target_host: z.string().nullable(),
	project: matchedProjectSchema.nullable(),
	workspace_id: z.string().nullable(),
	occurrences: z.number(),
	first_seen_at: z.string().nullable(),
	last_seen_at: z.string().nullable(),
	has_reporter_contact: z.boolean(),
	assigned_to: personSchema.nullable(),
	resolved_at: z.string().nullable(),
	created_at: z.string().nullable()
});

const workspaceSchema = z.object({ id: z.string(), name: z.string(), type: z.string() });

const ownerProjectSchema = matchedProjectSchema.extend({ workspace: workspaceSchema.nullable() });

const ownerSchema = personSchema.extend({
	username: z.string().nullable(),
	/** Every live project in the workspaces this account owns, the reported one included. */
	projects: z.array(ownerProjectSchema)
});

const eventSchema = z.object({
	id: z.number(),
	type: z.string(),
	actor: personSchema.nullable(),
	note: z.string().nullable(),
	metadata: mapSchema,
	created_at: z.string().nullable()
});

const appealSchema = z.object({
	appellant: personSchema.nullable(),
	/** `lifted`, `upheld`, `withdrawn`, or null while nobody has decided. */
	decision: z.string().nullable(),
	/** The suspension in question: what its people were told, when, and by whom. */
	suspension: z
		.object({
			reason: z.string().nullable(),
			suspended_at: z.string().nullable(),
			suspended_by: personSchema.nullable(),
			/** A detector made it, so `suspended_by` is null. Absent before sakala-api #296. */
			automatic: z.boolean().optional()
		})
		.nullable(),
	suspended_by_you: z.boolean()
});

export const abuseReportDetailSchema = z.object({
	report: abuseReportSchema,
	description: z.string().nullable(),
	reporter: z.object({ name: z.string().nullable(), email: z.string().nullable() }),
	/** A detector's numbers, empty for a person's report; read with `readEvidence()`. */
	evidence: mapSchema,
	/** A starting reason per category, without anything about the reporter. */
	reason_template: z.string(),
	/** Set when this report is an appeal. */
	appeal: appealSchema.nullable(),
	resolution: z.string().nullable(),
	resolved_by: personSchema.nullable(),
	duplicate_of: reportRefSchema.nullable(),
	workspace: workspaceSchema.nullable(),
	owners: z.array(ownerSchema),
	domains: z.array(
		z.object({
			id: z.string(),
			hostname: z.string(),
			status: z.string(),
			admin_disabled: z.boolean()
		})
	),
	buckets: z.array(z.object({ id: z.string(), name: z.string(), status: z.string() })),
	valkeys: z.array(z.object({ id: z.string(), name: z.string(), status: z.string() })),
	/** Oldest first. */
	events: z.array(eventSchema)
});

const ownerSuspensionSchema = z.object({
	project_id: z.string(),
	slug: z.string(),
	/** `suspended`, `already_suspended`, or `failed`. */
	outcome: z.string()
});

export type AbuseReport = z.output<typeof abuseReportSchema>;
export type AbuseReportDetail = z.output<typeof abuseReportDetailSchema>;
export type AbuseReportOwner = z.output<typeof ownerSchema>;
export type AbuseReportEvent = z.output<typeof eventSchema>;
export type AbuseAppeal = z.output<typeof appealSchema>;
export type OwnerSuspension = z.output<typeof ownerSuspensionSchema>;

const listSchema = paginated(abuseReportSchema);
const detailSchema = single(abuseReportDetailSchema);
const ownerSuspensionsSchema = z.object({ data: z.array(ownerSuspensionSchema) });

export const parseAbuseReports = (r: unknown): Paginated<AbuseReport> => listSchema.parse(r);
export const parseAbuseReport = (r: unknown): AbuseReportDetail => detailSchema.parse(r).data;
export const parseOwnerSuspensions = (r: unknown): OwnerSuspension[] =>
	ownerSuspensionsSchema.parse(r).data;

const REPORTS = 'api/v1/admin/abuse-reports';

/**
 * Newest first. `status`, `open` (`1` or `0`), `source`, `category`, `matched` (`1` or `0`),
 * `project_id`, `search` (reference or host, never the reporter), `page`, `per_page`.
 */
export async function listAbuseReports(params: QueryParams) {
	return parseAbuseReports(await apiRequest<unknown>(REPORTS, { params }));
}

export async function getAbuseReport(id: string) {
	return parseAbuseReport(await apiRequest<unknown>(`${REPORTS}/${encodeURIComponent(id)}`));
}

async function post(id: string, action: string, json: object, idempotencyKey?: string) {
	return apiRequest<unknown>(`${REPORTS}/${encodeURIComponent(id)}/${action}`, {
		method: 'POST',
		json,
		...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {})
	});
}

export type RecordAbuseReport = {
	source: Extract<AbuseSource, 'email' | 'admin'>;
	category: AbuseCategory;
	severity?: AbuseSeverity;
	target_url?: string;
	project_id?: string;
	description?: string;
	reporter_email?: string;
	reporter_name?: string;
};

/**
 * Records a report that came by email or that an admin found. The same key returns the first report
 * whatever the body says, so a changed form needs a new key.
 */
export async function recordAbuseReport(report: RecordAbuseReport, idempotencyKey: string) {
	return parseAbuseReport(
		await apiRequest<unknown>(REPORTS, {
			method: 'POST',
			json: report,
			headers: { 'Idempotency-Key': idempotencyKey }
		})
	);
}

/** Left out means unchanged: a match or a severity can be changed but not taken away. */
export type AbuseTriage = {
	category?: AbuseCategory;
	severity?: AbuseSeverity;
	project_id?: string;
	note?: string;
};

/** Takes the report: status `triaging`, and the caller becomes its handler. */
export async function triageAbuseReport(id: string, triage: AbuseTriage) {
	return parseAbuseReport(await post(id, 'triage', triage));
}

/** Allowed on a closed report too. Not idempotent: a repeat adds a second note. */
export async function noteAbuseReport(id: string, note: string) {
	return parseAbuseReport(await post(id, 'notes', { note }));
}

export async function resolveAbuseReport(id: string, note: string) {
	return parseAbuseReport(await post(id, 'resolve', { note }));
}

export async function dismissAbuseReport(id: string, note: string) {
	return parseAbuseReport(await post(id, 'dismiss', { note }));
}

export async function markAbuseReportDuplicate(
	id: string,
	input: { duplicate_of: string; note?: string }
) {
	return parseAbuseReport(await post(id, 'duplicate', input));
}

/**
 * Suspends the matched project. `project_id` is the one the admin saw: 409
 * `ABUSE_REPORT_MATCH_CHANGED` when the report points at another by now. The project's people read
 * the reason word for word.
 */
export async function suspendReportedProject(
	id: string,
	input: { project_id: string; reason: string },
	idempotencyKey: string
) {
	return parseAbuseReport(await post(id, 'suspend-project', input, idempotencyKey));
}

/** Suspends every live project of the workspaces this account owns, and says how each one went. */
export async function suspendOwnerProjects(
	id: string,
	input: { user_id: number; reason: string },
	idempotencyKey: string
) {
	return parseOwnerSuspensions(await post(id, 'suspend-owner-projects', input, idempotencyKey));
}

export async function disableReportedDomain(
	id: string,
	input: { domain_id: string; reason: string }
) {
	return parseAbuseReport(await post(id, 'disable-domain', input));
}

/** Asks the storage node to lock it; it stays `ready` until the node reports. */
export async function lockReportedBucket(id: string, input: { bucket_id: string; reason: string }) {
	return parseAbuseReport(await post(id, 'lock-bucket', input));
}

export async function lockReportedValkey(id: string, input: { valkey_id: string; reason: string }) {
	return parseAbuseReport(await post(id, 'lock-valkey', input));
}

/** Decides an appeal by lifting the suspension; its people read the message. */
export async function liftSuspension(id: string, message: string, idempotencyKey: string) {
	return parseAbuseReport(await post(id, 'lift-suspension', { message }, idempotencyKey));
}

/** Decides an appeal by keeping the suspension; its people read the message and may appeal again. */
export async function upholdSuspension(id: string, message: string) {
	return parseAbuseReport(await post(id, 'uphold-suspension', { message }));
}
