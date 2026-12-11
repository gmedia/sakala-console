import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Sakala Learn slice A2 (ADR-026, sakala-api docs/LEARN.md): a class's staff, its roster, CSV
 * imports, and the invitations they send. Checked against responses captured from sakala-api main
 * e1b96f0 in tests/fixtures/learn.
 */

type Schemas = components['schemas'];

const classroomPath = (id: string) => `/api/v1/app/classrooms/${encodeURIComponent(id)}`;

/** `role` stays a plain string, so a role a later API adds still shows (docs/API_CLIENT.md). */
type StaffContract = Omit<Schemas['ClassroomStaffResource'], 'role'> & { role: string };

export const classroomStaffSchema = z.object({
	/** The staff row, for PATCH and DELETE; not the user ID. */
	id: z.string(),
	/** `teacher` or `mentor`. */
	role: z.string(),
	added_at: z.string().nullable(),
	/** Never an email address. */
	user: z.object({
		id: z.number().int(),
		name: z.string(),
		username: z.string(),
		avatar_url: z.string().nullable()
	})
}) satisfies z.ZodType<StaffContract>;
export type ClassroomStaff = z.output<typeof classroomStaffSchema>;

export type ClassroomStaffRole = Schemas['ClassroomStaffRole'];

type ParticipantContract = Omit<Schemas['ClassroomParticipantResource'], 'status' | 'source'> & {
	status: string;
	source: string;
};

export const classroomParticipantSchema = z.object({
	/** The enrollment; for an invitation also `{invitation}` to send again and revoke. */
	id: z.string(),
	/**
	 * `invited`, `expired`, `active`, `removed` (a teacher took them out; the seat sleeps until
	 * `seat_deletes_at`), or `ended` (the account was deleted, or the class was purged). Worked out
	 * when read, so an expired invitation shows as expired without waiting for the sweep.
	 */
	status: z.string(),
	/** `link` or `csv`. */
	source: z.string(),
	/** The CSV row's name and lower-cased address; null for link rows and once ended. */
	invited_name: z.string().nullable(),
	invited_email: z.string().nullable(),
	/** Null while the class does not ask for one, or none was given yet. */
	student_number: z.string().nullable(),
	/**
	 * The account that joined or accepted, which may sign in with another address. Null until then
	 * and once ended. Never the account's email address.
	 */
	account: z
		.object({
			id: z.number().int(),
			name: z.string(),
			username: z.string(),
			github_username: z.string().nullable()
		})
		.nullable(),
	seat_workspace_id: z.string().nullable(),
	/** When the latest invitation email went out; null for link rows. */
	invited_at: z.string().nullable(),
	/** When an invitation not accepted yet stops (or stopped) working. */
	invite_expires_at: z.string().nullable(),
	joined_at: z.string().nullable(),
	/**
	 * When a teacher took the participant out; null for other rows. This and `seat_deletes_at` come
	 * with the end of a class (sakala-api #238); an older API leaves them out.
	 */
	removed_at: z.string().nullable().default(null),
	/**
	 * When the seat and its projects go: for `removed` 14 days after `removed_at` (or the class's
	 * `purge_at` when sooner), for `active` the class's `purge_at` once it ended. Null otherwise.
	 */
	seat_deletes_at: z.string().nullable().default(null)
}) satisfies z.ZodType<ParticipantContract>;
export type ClassroomParticipant = z.output<typeof classroomParticipantSchema>;

/** Only what the page reads from Laravel's pagination `meta`. */
const pageMetaSchema = z.object({
	current_page: z.number().int(),
	last_page: z.number().int(),
	per_page: z.number().int(),
	total: z.number().int(),
	from: z.number().int().nullable(),
	to: z.number().int().nullable()
});

const participantPageSchema = z.object({
	data: z.array(classroomParticipantSchema),
	meta: pageMetaSchema
});
export type ClassroomParticipantPage = z.output<typeof participantPageSchema>;

type PreviewContract = Omit<Schemas['ClassroomRosterPreviewResource'], 'delimiter' | 'rows'> & {
	delimiter: string;
	rows: {
		line: number;
		status: string;
		issues: string[];
		name: string;
		email: string;
		student_number: string | null;
	}[];
};

export const rosterPreviewRowSchema = z.object({
	/** As numbered in a spreadsheet: the header is line 1. */
	line: z.number().int(),
	/** `ready`, `skipped`, or `invalid`. */
	status: z.string(),
	/**
	 * Read as strings, so an issue a later API adds still shows with a fallback sentence. OpenAPI
	 * names them `ClassroomRosterIssue`, built from the API's enum since ed468ed.
	 */
	issues: z.array(z.string()),
	/**
	 * Values from the file as they are, also one starting with `=`, `+`, `-`, `@`, or `'`. JSON is not
	 * a spreadsheet: they are rendered as text (never `{@html}`), so a formula stays a string.
	 */
	name: z.string(),
	email: z.string(),
	student_number: z.string().nullable()
});
export type RosterPreviewRow = z.output<typeof rosterPreviewRowSchema>;

export const rosterPreviewSchema = z.object({
	delimiter: z.string(),
	rows_count: z.number().int(),
	ready_count: z.number().int(),
	skipped_count: z.number().int(),
	invalid_count: z.number().int(),
	/** The class's limit minus active participants and live invitations, now. */
	places_left: z.number().int(),
	/** False: importing answers CLASSROOM_FULL and invites nobody. */
	fits: z.boolean(),
	rows: z.array(rosterPreviewRowSchema)
}) satisfies z.ZodType<PreviewContract>;
export type RosterPreview = z.output<typeof rosterPreviewSchema>;

export const rosterImportSchema = z.object({
	invited_count: z.number().int(),
	skipped_count: z.number().int(),
	invalid_count: z.number().int()
}) satisfies z.ZodType<Schemas['ClassroomRosterImportResource']>;
export type RosterImport = z.output<typeof rosterImportSchema>;

const staffListSchema = z.object({ data: z.array(classroomStaffSchema) });
const staffResponseSchema = z.object({ data: classroomStaffSchema });
const participantResponseSchema = z.object({ data: classroomParticipantSchema });
const previewResponseSchema = z.object({ data: rosterPreviewSchema });
const importResponseSchema = z.object({ data: rosterImportSchema });

export const parseClassroomStaffList = (response: unknown) => staffListSchema.parse(response).data;
export const parseClassroomStaff = (response: unknown) => staffResponseSchema.parse(response).data;
export const parseParticipantPage = (response: unknown) => participantPageSchema.parse(response);
export const parseParticipant = (response: unknown) =>
	participantResponseSchema.parse(response).data;
export const parseRosterPreview = (response: unknown) => previewResponseSchema.parse(response).data;
export const parseRosterImport = (response: unknown) => importResponseSchema.parse(response).data;

/** Teachers first, then the oldest. Teachers and mentors may read it. */
export async function listClassroomStaff(classroomId: string): Promise<ClassroomStaff[]> {
	return parseClassroomStaffList(await apiRequest<unknown>(`${classroomPath(classroomId)}/staff`));
}

/**
 * `userId` is `user.id` from the host's members. 422 CLASSROOM_STAFF_NOT_ELIGIBLE for someone who
 * is not a member (or a viewer asked to teach), 409 CLASSROOM_ALREADY_STAFF.
 */
export async function addClassroomStaff(
	classroomId: string,
	userId: number,
	role: ClassroomStaffRole
): Promise<ClassroomStaff> {
	return parseClassroomStaff(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/staff`, {
			method: 'POST',
			json: { user_id: userId, role }
		})
	);
}

/** 409 CLASSROOM_LAST_TEACHER when the class would lose its last teacher. */
export async function changeClassroomStaffRole(
	classroomId: string,
	staffId: string,
	role: ClassroomStaffRole
): Promise<ClassroomStaff> {
	return parseClassroomStaff(
		await apiRequest<unknown>(
			`${classroomPath(classroomId)}/staff/${encodeURIComponent(staffId)}`,
			{ method: 'PATCH', json: { role } }
		)
	);
}

/** Also removing oneself. 409 CLASSROOM_LAST_TEACHER for the last teacher. */
export async function removeClassroomStaff(classroomId: string, staffId: string): Promise<void> {
	await apiRequest<void>(`${classroomPath(classroomId)}/staff/${encodeURIComponent(staffId)}`, {
		method: 'DELETE'
	});
}

/**
 * Takes an active participant out of the class: their projects sleep, deploys there are refused
 * with CLASSROOM_PARTICIPANT_REMOVED, and the seat is deleted 14 days later unless they move their
 * projects first. 404 without a code for a row that is not an active participant of the class.
 */
export async function removeClassroomParticipant(
	classroomId: string,
	enrollmentId: string
): Promise<ClassroomParticipant> {
	return parseParticipant(
		await apiRequest<unknown>(
			`${classroomPath(classroomId)}/participants/${encodeURIComponent(enrollmentId)}`,
			{ method: 'DELETE' }
		)
	);
}

export type ParticipantQuery = {
	page: number;
	/** 1 to 100; the API's default is 25. */
	perPage: number;
	/** `invited`, `expired`, `active`, `removed`, or `ended`; all rows without it. */
	status?: string;
};

/** The roster in the order rows were added. Teachers and mentors may read it. */
export async function listClassroomParticipants(
	classroomId: string,
	query: ParticipantQuery
): Promise<ClassroomParticipantPage> {
	return parseParticipantPage(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/participants`, {
			params: { page: query.page, per_page: query.perPage, status: query.status || undefined }
		})
	);
}

function rosterBody(file: File): FormData {
	const body = new FormData();
	body.set('file', file);
	return body;
}

/** Reads the file and changes nothing. Works while email delivery is off. */
export async function previewClassroomRoster(
	classroomId: string,
	file: File
): Promise<RosterPreview> {
	return parseRosterPreview(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/roster/preview`, {
			method: 'POST',
			body: rosterBody(file)
		})
	);
}

/**
 * The same file again: the API checks it once more under the class lock and invites every ready
 * row, or nobody (CLASSROOM_FULL, CLASSROOM_INVITE_RATE_LIMITED, EMAIL_DELIVERY_UNAVAILABLE).
 */
export async function importClassroomRoster(
	classroomId: string,
	file: File
): Promise<RosterImport> {
	return parseRosterImport(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/roster/import`, {
			method: 'POST',
			body: rosterBody(file)
		})
	);
}

/** A new token and expiry; the old link in the email stops working at once. */
export async function resendClassroomInvitation(
	classroomId: string,
	invitationId: string
): Promise<ClassroomParticipant> {
	return parseParticipant(
		await apiRequest<unknown>(
			`${classroomPath(classroomId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
			{ method: 'POST' }
		)
	);
}

/** Deletes the invitation with its CSV name, address, and student number; its place frees up. */
export async function revokeClassroomInvitation(
	classroomId: string,
	invitationId: string
): Promise<void> {
	await apiRequest<void>(
		`${classroomPath(classroomId)}/invitations/${encodeURIComponent(invitationId)}`,
		{ method: 'DELETE' }
	);
}
