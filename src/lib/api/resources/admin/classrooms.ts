import { z } from 'zod';
import { apiRequest } from '../../client';
import { classroomStaffSchema } from '../classroom-roster';
import { assignmentSnapshotSchema } from '../classroom-pilot';
import { paginated, single, type Paginated, type QueryParams, type WithReason } from './common';

/*
 * Admin tools for classes (ADR-026, sakala-api docs/LEARN.md "Alat admin"): every class across
 * hosts, ending and reopening one, a replacement teacher, taking staff off, and the deadline
 * snapshots across classes. Every change carries a reason. No participant, NIM, or CSV address is
 * ever in these answers. Checked against responses captured from the integration branch of
 * sakala-api #237, #238, and #240 (5450ba3) in tests/fixtures/learn (`admin-*`).
 */

export const adminClassroomSchema = z.object({
	id: z.string(),
	name: z.string(),
	/** The stored status: a class past `ends_at` stays `active` until the sweep moves it on. */
	status: z.string(),
	/** Not `active`, or past `ends_at`: the class is over whatever `status` says. */
	has_ended: z.boolean(),
	ends_at: z.string(),
	/** An admin ended it; its teachers cannot move `ends_at` until an admin reopens it. */
	ended_by_admin_at: z.string().nullable(),
	archive_days: z.number().int(),
	purge_at: z.string().nullable(),
	asks_student_number: z.boolean(),
	created_at: z.string().nullable(),
	host: z.object({ id: z.string(), name: z.string(), slug: z.string() }),
	participants_count: z.number().int().nonnegative(),
	invitations_count: z.number().int().nonnegative(),
	assignments_count: z.number().int().nonnegative(),
	snapshots_count: z.number().int().nonnegative(),
	/** Teachers first, then mentors. Without a `teacher`, nobody manages the class. */
	staff: z.array(classroomStaffSchema)
});
export type AdminClassroom = z.output<typeof adminClassroomSchema>;

const statusCountsSchema = z.object({
	not_started: z.number().int().nonnegative(),
	moved: z.number().int().nonnegative(),
	in_progress: z.number().int().nonnegative(),
	failed: z.number().int().nonnegative(),
	unchecked: z.number().int().nonnegative(),
	unhealthy: z.number().int().nonnegative(),
	healthy: z.number().int().nonnegative()
});

/** The snapshots that match, added up. Suppressed ones (under 5 participants) are only counted. */
export const snapshotTotalsSchema = z.object({
	snapshots_count: z.number().int().nonnegative(),
	suppressed_snapshots_count: z.number().int().nonnegative(),
	/** Distinct classes among them that still exist. */
	classrooms_count: z.number().int().nonnegative(),
	/** Summed per snapshot: one person in three assignments counts three times. */
	participants_count: z.number().int().nonnegative(),
	counts: statusCountsSchema,
	failure_categories: z.array(
		z.object({ category: z.string(), count: z.number().int().nonnegative() })
	),
	submitted_count: z.number().int().nonnegative(),
	late_count: z.number().int().nonnegative()
});
export type SnapshotTotals = z.output<typeof snapshotTotalsSchema>;

const classroomListSchema = paginated(adminClassroomSchema);
const classroomResponseSchema = single(adminClassroomSchema);
const snapshotListSchema = paginated(assignmentSnapshotSchema);
const totalsResponseSchema = single(snapshotTotalsSchema);

export const parseAdminClassrooms = (r: unknown): Paginated<AdminClassroom> =>
	classroomListSchema.parse(r);
export const parseAdminClassroom = (r: unknown): AdminClassroom =>
	classroomResponseSchema.parse(r).data;
export const parseAdminSnapshots = (r: unknown) => snapshotListSchema.parse(r);
export const parseSnapshotTotals = (r: unknown): SnapshotTotals =>
	totalsResponseSchema.parse(r).data;

const CLASSROOMS = 'api/v1/admin/classrooms';
const SNAPSHOTS = 'api/v1/admin/assignment-snapshots';
const classroomPath = (id: string) => `${CLASSROOMS}/${encodeURIComponent(id)}`;

/** `search` (class name), `status`, `host_workspace_id`, `page`, `per_page`. Newest first. */
export async function listAdminClassrooms(params: QueryParams) {
	return parseAdminClassrooms(await apiRequest<unknown>(CLASSROOMS, { params }));
}

export async function getAdminClassroom(id: string) {
	return parseAdminClassroom(await apiRequest<unknown>(classroomPath(id)));
}

/**
 * Ends the class the way its teacher would (projects sleep, participants are told) and marks it as
 * ended by an admin, so its teachers cannot move the end date. Repeating it changes nothing.
 */
export async function endAdminClassroom(id: string, body: WithReason) {
	return parseAdminClassroom(
		await apiRequest<unknown>(`${classroomPath(id)}/end`, { method: 'POST', json: body })
	);
}

/**
 * Opens an ended class again until `ends_at`. 409 CLASSROOM_NOT_ENDED, CLASSROOM_PURGE_STARTED, or
 * CLASSROOM_PURGED. The class link and invitations do not come back.
 */
export async function reopenAdminClassroom(id: string, body: WithReason & { ends_at: string }) {
	return parseAdminClassroom(
		await apiRequest<unknown>(`${classroomPath(id)}/reopen`, { method: 'POST', json: body })
	);
}

/** An owner or member of the host becomes a teacher. 422 CLASSROOM_STAFF_NOT_ELIGIBLE otherwise. */
export async function appointAdminClassroomTeacher(
	id: string,
	body: WithReason & { user_id: number }
) {
	return parseAdminClassroom(
		await apiRequest<unknown>(`${classroomPath(id)}/teachers`, { method: 'POST', json: body })
	);
}

/**
 * Takes a teacher or mentor off, the last teacher too. Taking the last teacher off a class that
 * has not ended also closes its class link and revokes every invitation not accepted yet.
 */
export async function revokeAdminClassroomStaff(id: string, staffId: string, body: WithReason) {
	return parseAdminClassroom(
		await apiRequest<unknown>(`${classroomPath(id)}/staff/${encodeURIComponent(staffId)}/revoke`, {
			method: 'POST',
			json: body
		})
	);
}

/** `classroom_id`, `host_workspace_id`, `page`, `per_page`. Latest deadline first. */
export async function listAdminSnapshots(params: QueryParams) {
	return parseAdminSnapshots(await apiRequest<unknown>(SNAPSHOTS, { params }));
}

/** The same filters as the list, without paging. */
export async function getAdminSnapshotTotals(params: QueryParams) {
	return parseSnapshotTotals(await apiRequest<unknown>(`${SNAPSHOTS}/totals`, { params }));
}
