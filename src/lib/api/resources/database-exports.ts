import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Files with the contents of a managed database (docs/API_CONVENTIONS.md "Ekspor isi database" in
 * sakala-api). The schemas satisfy the generated types and are checked against responses captured
 * from the API in tests/fixtures/database-exports.
 */

type GeneratedExport = components['schemas']['DatabaseExportResource'];
type GeneratedStatus = components['schemas']['DatabaseExportStatusResource'];
type GeneratedLink = components['schemas']['DatabaseExportLinkResource'];

export const DATABASE_EXPORT_STATUS = {
	queued: 'queued',
	running: 'running',
	ready: 'ready',
	failed: 'failed',
	deleted: 'deleted'
} as const satisfies Record<string, GeneratedExport['status']>;

const personSchema = z.object({ id: z.number(), name: z.string() });
/** The API's own Indonesian words for a code; they are shown as they are. */
const reasonSchema = z.object({ code: z.string(), message: z.string() });

/** `status` stays a plain string, so a value from a newer API still renders. */
const databaseExportSchema = z.object({
	id: z.string(),
	status: z.string(),
	/** `null` until the file is ready, like `sha256`. */
	size_bytes: z.number().nullable(),
	sha256: z.string().nullable(),
	/** `null` once that account is deleted. */
	requested_by: personSchema.nullable(),
	created_at: z.string(),
	started_at: z.string().nullable(),
	ready_at: z.string().nullable(),
	/** When the file is deleted, known from the start. */
	expires_at: z.string(),
	/** The newest link that was handed out. Whether that download finished is not known. */
	last_link: z.object({ at: z.string(), by: personSchema.nullable() }).nullable(),
	/** Only while `failed`. */
	failure: reasonSchema.nullable(),
	/** Only while `deleted`. */
	deletion: z.object({ reason: z.string(), message: z.string() }).nullable()
}) satisfies z.ZodType<Omit<GeneratedExport, 'status'> & { status: string }>;

export type DatabaseExport = z.output<typeof databaseExportSchema>;

const databaseExportStatusSchema = z.object({
	/** The newest export, also a failed or deleted one; `null` when there is none to speak of. */
	export: databaseExportSchema.nullable(),
	/** Owners only: ask for an export and take links. */
	can_request: z.boolean(),
	/** Owners and admins, while there is an `export`. */
	can_delete: z.boolean(),
	/** Why asking now would be refused, for anyone; `null` when it would not. */
	refusal: reasonSchema.extend({ retry_at: z.string().nullable() }).nullable(),
	limits: z.object({
		max_database_bytes: z.number(),
		max_file_bytes: z.number(),
		/** Both per 24 hours. */
		max_per_database: z.number(),
		max_per_workspace: z.number(),
		lifetime_hours: z.number()
	})
}) satisfies z.ZodType<
	Omit<GeneratedStatus, 'export'> & {
		export: (Omit<GeneratedExport, 'status'> & { status: string }) | null;
	}
>;

export type DatabaseExportState = z.output<typeof databaseExportStatusSchema>;

const linkSchema = z.object({
	/** Checked, because the browser is sent there: never `javascript:` or another scheme. */
	url: z.url({ protocol: /^https?$/ }),
	expires_at: z.string(),
	filename: z.string(),
	size_bytes: z.number().nullable(),
	sha256: z.string().nullable()
}) satisfies z.ZodType<GeneratedLink>;

export const parseDatabaseExport = (response: unknown) =>
	z.object({ data: databaseExportSchema }).parse(response).data;
export const parseDatabaseExportState = (response: unknown) =>
	z.object({ data: databaseExportStatusSchema }).parse(response).data;
export const parseDatabaseExportLink = (response: unknown) =>
	z.object({ data: linkSchema }).parse(response).data;

const segment = (value: string) => encodeURIComponent(value);
const exportsPath = (workspaceId: string, databaseId: string) =>
	`/api/v1/app/workspaces/${segment(workspaceId)}/databases/${segment(databaseId)}/exports`;

/** `403` for a viewer, `404` while exports are off for this workspace. */
export async function getDatabaseExportState(
	workspaceId: string,
	databaseId: string
): Promise<DatabaseExportState> {
	return parseDatabaseExportState(await apiRequest<unknown>(exportsPath(workspaceId, databaseId)));
}

/** `202`, `queued`. Needs a recent confirmation, and deletes the workspace's previous file. */
export async function requestDatabaseExport(
	workspaceId: string,
	databaseId: string
): Promise<DatabaseExport> {
	return parseDatabaseExport(
		await apiRequest<unknown>(exportsPath(workspaceId, databaseId), { method: 'POST' })
	);
}

/**
 * The address of the file, good for five minutes and for anyone who holds it: it downloads without
 * signing in. Open it at once (`features/databases/export-download.ts`); never return it from a
 * query or a mutation, keep it in state, show it, or log it. Needs a confirmation made after the
 * export was asked for.
 */
export async function takeDatabaseExportLink(
	workspaceId: string,
	databaseId: string,
	exportId: string
): Promise<string> {
	return parseDatabaseExportLink(
		await apiRequest<unknown>(`${exportsPath(workspaceId, databaseId)}/${segment(exportId)}/link`, {
			method: 'POST',
			cache: 'no-store'
		})
	).url;
}

/** Stops an export that is still open, or deletes its file. Again changes nothing. */
export async function deleteDatabaseExport(
	workspaceId: string,
	databaseId: string,
	exportId: string
): Promise<DatabaseExport> {
	return parseDatabaseExport(
		await apiRequest<unknown>(`${exportsPath(workspaceId, databaseId)}/${segment(exportId)}`, {
			method: 'DELETE'
		})
	);
}
