import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Sakala Learn (ADR-026, sakala-api docs/LEARN.md): classes on a team workspace, the class link,
 * and joining it, by link or by an invitation email. Staff, the roster, and CSV imports are in
 * `classroom-roster.ts`. Checked against responses captured from sakala-api main e1b96f0 in
 * tests/fixtures/learn.
 */

type Schemas = components['schemas'];

/**
 * `status` and `role` stay plain strings, so a status the end-of-class slice adds (`archived`,
 * `purged`) or a new staff role still shows instead of failing the page (docs/API_CLIENT.md).
 */
type ClassroomContract = Omit<Schemas['ClassroomResource'], 'status' | 'role'> & {
	status: string;
	role: string | null;
};

export const classroomSchema = z.object({
	id: z.string(),
	host_workspace_id: z.string(),
	name: z.string(),
	/**
	 * `active`; `archived` once it ended (projects asleep, data kept until `purge_at`); `purged` once
	 * the participants' data is gone. Read as a string.
	 */
	status: z.string(),
	/** The class ends here. After it, joining and making a link are refused as archived. */
	ends_at: z.string(),
	/**
	 * A Sakala admin ended the class: a teacher's new `ends_at` is refused with
	 * CLASSROOM_ENDED_BY_ADMIN, and only an admin opens it again. The four dates from here on come
	 * with the end of a class (sakala-api #238, #240); an older API leaves them out.
	 */
	ended_by_admin_at: z.string().nullable().default(null),
	archive_days: z.number().int(),
	/** When the class became `archived`; null while it runs. */
	archived_at: z.string().nullable().default(null),
	/** When the participants' seats and data go (`ends_at` + `archive_days`); null while it runs. */
	purge_at: z.string().nullable().default(null),
	/** When the participants' data went; null until `purged`. */
	purged_at: z.string().nullable().default(null),
	asks_student_number: z.boolean(),
	/** Active participants. */
	participants_count: z.number().int().nonnegative(),
	/**
	 * Live CSV invitations, each holding a place. An API before 1692d7a (#228) does not send it, and
	 * had no invitations.
	 */
	invitations_count: z.number().int().nonnegative().default(0),
	/**
	 * CSV invitations past their expiry, not accepted and not swept yet. They hold no place; a
	 * teacher sends them again or revokes them. An API before ed468ed (#231) does not send it.
	 */
	expired_invitations_count: z.number().int().nonnegative().default(0),
	/** Places: active participants plus live invitations never pass it. */
	max_participants: z.number().int().nonnegative(),
	/** `teacher`, `mentor`, or null for a host member who is not on the class's staff. */
	role: z.string().nullable(),
	/** The current link's expiry; null without one, once it expired, or for someone not on staff. */
	join_link_expires_at: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable()
}) satisfies z.ZodType<ClassroomContract>;
export type Classroom = z.output<typeof classroomSchema>;

export const classroomJoinLinkSchema = z.object({
	classroom_id: z.string(),
	/** 43 characters of base64url. The Console builds `/kelas/gabung/{token}` from it. */
	token: z.string(),
	expires_at: z.string()
}) satisfies z.ZodType<Schemas['ClassroomJoinLinkResource']>;
export type ClassroomJoinLink = z.output<typeof classroomJoinLinkSchema>;

type InviteContract = Omit<Schemas['ClassroomInviteResource'], 'kind'> & { kind: string };

/**
 * What anyone holding a class link or an invitation email reads, without a session: no ID, nothing
 * from the CSV row, and nothing about the reader.
 */
export const classroomInviteSchema = z.object({
	classroom_name: z.string(),
	host_name: z.string(),
	/** Oldest first. */
	teacher_names: z.array(z.string()),
	asks_student_number: z.boolean(),
	/**
	 * `link` (the class link) or `invitation` (the token of one invitation email). Both join through
	 * the same accept request. An API before 1692d7a only had links.
	 */
	kind: z.string().default('link'),
	/**
	 * For an invitation: whether its CSV row carries a NIM, which the API keeps over a typed one.
	 * Always null for a class link. Never the NIM itself. An API before ed468ed does not send it.
	 */
	student_number_provided: z.boolean().nullable().default(null),
	expires_at: z.string()
}) satisfies z.ZodType<InviteContract>;
export type ClassroomInvite = z.output<typeof classroomInviteSchema>;

type EnrollmentContract = Omit<Schemas['ClassroomEnrollmentResource'], 'status' | 'source'> & {
	status: string;
	source: string;
};

export const classroomEnrollmentSchema = z.object({
	id: z.string(),
	classroom_id: z.string(),
	/** `active` right after joining; `ended` once the participant's account is deleted. */
	status: z.string(),
	/** `link` (the class link) or `csv` (an invitation from a roster); `lti` comes later. */
	source: z.string(),
	student_number: z.string().nullable(),
	joined_at: z.string().nullable(),
	/** The participant's class seat, also in `GET app/workspaces`. */
	seat_workspace: z
		.object({ id: z.string(), name: z.string(), slug: z.string(), type: z.literal('class_seat') })
		.nullable()
}) satisfies z.ZodType<EnrollmentContract>;
export type ClassroomEnrollment = z.output<typeof classroomEnrollmentSchema>;

const classroomListSchema = z.object({ data: z.array(classroomSchema) });
const classroomResponseSchema = z.object({ data: classroomSchema });
const joinLinkResponseSchema = z.object({ data: classroomJoinLinkSchema });
const inviteResponseSchema = z.object({ data: classroomInviteSchema });
const enrollmentResponseSchema = z.object({ data: classroomEnrollmentSchema });

export const parseClassroomList = (response: unknown) => classroomListSchema.parse(response).data;
export const parseClassroom = (response: unknown) => classroomResponseSchema.parse(response).data;
export const parseClassroomJoinLink = (response: unknown) =>
	joinLinkResponseSchema.parse(response).data;
export const parseClassroomInvite = (response: unknown) =>
	inviteResponseSchema.parse(response).data;
export const parseClassroomEnrollment = (response: unknown) =>
	enrollmentResponseSchema.parse(response).data;

/** A teacher's change: any field of the create body. A new `ends_at` opens an ended class again. */
export type ClassroomUpdate = Partial<ClassroomPayload>;

export type ClassroomPayload = {
	name: string;
	/** ISO 8601, after now and within 366 days. */
	ends_at: string;
	/** 7 to 90; the API uses 30 when it is missing. */
	archive_days: number;
	asks_student_number: boolean;
};

const classroomPath = (id: string) => `/api/v1/app/classrooms/${encodeURIComponent(id)}`;
const invitePath = (token: string) => encodeURIComponent(token);

/**
 * The class token is in the path of the two invite requests. The API leaves those paths out of its
 * access log, and these requests send no `Referer`, so the join page's own address (which holds the
 * token too) is never written next to them.
 */
const NO_REFERRER: RequestInit = { referrerPolicy: 'no-referrer' };

/** The classes of a host team, newest first. Any member of the host may read it. */
export async function listClassrooms(workspaceId: string): Promise<Classroom[]> {
	return parseClassroomList(
		await apiRequest<unknown>(
			`/api/v1/app/workspaces/${encodeURIComponent(workspaceId)}/classrooms`
		)
	);
}

export async function createClassroom(
	workspaceId: string,
	payload: ClassroomPayload
): Promise<Classroom> {
	return parseClassroom(
		await apiRequest<unknown>(
			`/api/v1/app/workspaces/${encodeURIComponent(workspaceId)}/classrooms`,
			{ method: 'POST', json: payload }
		)
	);
}

/** Teachers and mentors only; another host member gets a plain 403. */
export async function getClassroom(id: string): Promise<Classroom> {
	return parseClassroom(await apiRequest<unknown>(classroomPath(id)));
}

/**
 * A teacher's change. A new `ends_at` in the future on an `archived` class opens it again; a new
 * `archive_days` moves `purge_at`, which must stay in the future (422 `errors.archive_days`). 409
 * CLASSROOM_ENDED_BY_ADMIN (a new `ends_at` on a class an admin ended), CLASSROOM_PURGE_STARTED
 * (dates once `purge_at` passed), or CLASSROOM_PURGED.
 */
export async function updateClassroom(id: string, payload: ClassroomUpdate): Promise<Classroom> {
	return parseClassroom(
		await apiRequest<unknown>(classroomPath(id), { method: 'PATCH', json: payload })
	);
}

/**
 * Ends the class now: `ends_at` moves to now, the participants' projects sleep, they are told, and
 * `purge_at` is `archive_days` from now. 409 CLASSROOM_ARCHIVED once it ended, CLASSROOM_PURGED.
 */
export async function endClassroom(id: string): Promise<Classroom> {
	return parseClassroom(await apiRequest<unknown>(`${classroomPath(id)}/end`, { method: 'POST' }));
}

/** Refused with 409 CLASSROOM_NOT_EMPTY while the class has active participants. */
export async function deleteClassroom(id: string): Promise<void> {
	await apiRequest<void>(classroomPath(id), { method: 'DELETE' });
}

/** The current link again, for teachers. 404 CLASSROOM_JOIN_LINK_MISSING without a valid one. */
export async function getClassroomJoinLink(id: string): Promise<ClassroomJoinLink> {
	return parseClassroomJoinLink(await apiRequest<unknown>(`${classroomPath(id)}/join-link`));
}

/** A new link, which replaces the old one at once. 409 CLASSROOM_ARCHIVED after the end date. */
export async function createClassroomJoinLink(id: string): Promise<ClassroomJoinLink> {
	return parseClassroomJoinLink(
		await apiRequest<unknown>(`${classroomPath(id)}/join-link`, { method: 'POST' })
	);
}

/** Answers 204 also when there was no link. */
export async function revokeClassroomJoinLink(id: string): Promise<void> {
	await apiRequest<void>(`${classroomPath(id)}/join-link`, { method: 'DELETE' });
}

/**
 * The public side of a class link, read without a session (no cookies). 404
 * CLASSROOM_INVITE_INVALID for a wrong, replaced, revoked, or expired token; 409 CLASSROOM_ARCHIVED
 * after the class ended. Behind its own limit per IP.
 */
export async function getClassroomInvite(token: string): Promise<ClassroomInvite> {
	return parseClassroomInvite(
		await apiRequest<unknown>(`/api/v1/public/classroom-invites/${invitePath(token)}`, {
			...NO_REFERRER,
			anonymous: true,
			separateRateLimit: true
		})
	);
}

/**
 * Joins with the signed-in account and creates its class seat. `student_number` only counts when
 * the class asks for one.
 */
export async function acceptClassroomInvite(
	token: string,
	studentNumber: string | null
): Promise<ClassroomEnrollment> {
	return parseClassroomEnrollment(
		await apiRequest<unknown>(`/api/v1/app/classroom-invites/${invitePath(token)}/accept`, {
			...NO_REFERRER,
			method: 'POST',
			json: { student_number: studentNumber }
		})
	);
}
