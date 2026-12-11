import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Sakala Learn slice A3 (ADR-026, sakala-api docs/LEARN.md#penugasan-irisan-a3): assignments, the
 * participant's linked project and submission, the checks after a deploy, and "Periksa ulang".
 * Checked against responses captured from sakala-api main e1b96f0 in tests/fixtures/learn.
 *
 * Enums stay plain strings (status, category, result, outcome, reason), so a value a later API adds
 * still shows as a general state instead of failing the page (docs/API_CLIENT.md, docs/LEARN.md).
 * Nothing here grades: the API sends no score, and the Console shows technical states only.
 */

type Schemas = components['schemas'];

export const assignmentSchema = z.object({
	id: z.string(),
	classroom_id: z.string(),
	title: z.string(),
	/** Plain text with line breaks. Rendered as text, never as HTML or Markdown. */
	description: z.string().nullable(),
	/** `owner/repo` on GitHub. */
	template_repository: z.string().nullable(),
	template_url: z.string().nullable(),
	/** GitHub's "Use this template" page; Sakala never makes the repository itself. */
	template_generate_url: z.string().nullable(),
	/** The path that must answer 2xx. */
	check_path: z.string(),
	due_at: z.string(),
	allows_late: z.boolean(),
	/** From 1, the order in the class. */
	position: z.number().int(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable()
}) satisfies z.ZodType<Schemas['AssignmentResource']>;
export type Assignment = z.output<typeof assignmentSchema>;

type CheckContract = Omit<Schemas['AssignmentCheckResource'], 'trigger' | 'result'> & {
	trigger: string;
	result: string;
};

export const assignmentCheckSchema = z.object({
	id: z.number().int(),
	/** Null once that deployment was deleted. */
	deployment_id: z.string().nullable(),
	/** `deploy` (after a deploy succeeded) or `manual` ("Periksa ulang"). */
	trigger: z.string(),
	/** `passed` (2xx), `failed` (anything else, a 3xx included: redirects are not followed), `unreachable`. */
	result: z.string(),
	/** Null when unreachable. */
	http_status: z.number().int().nullable(),
	duration_ms: z.number().int(),
	checked_at: z.string()
}) satisfies z.ZodType<CheckContract>;
export type AssignmentCheck = z.output<typeof assignmentCheckSchema>;

type ProgressContract = Omit<
	Schemas['AssignmentProgressResource'],
	'status' | 'failure_category' | 'project' | 'latest_deployment' | 'last_check'
> & {
	status: string;
	failure_category: string | null;
	project: {
		id: string;
		name: string;
		public_url: string;
		runtime_status: string;
		repository_url: string | null;
		branch: string | null;
	} | null;
	latest_deployment: {
		id: string;
		sequence: number;
		status: string;
		commit_sha: string | null;
		created_at: string | null;
		finished_at: string | null;
	} | null;
	last_check: CheckContract | null;
};

/** Where one participant stands on one assignment. Every field is always there. */
export const assignmentProgressSchema = z.object({
	/** `not_started`, `in_progress`, `failed`, `unchecked`, `unhealthy`, or `healthy`. */
	status: z.string(),
	/** Only for `failed`: a `DeploymentFailureCategory`. */
	failure_category: z.string().nullable(),
	/** Null before a project is linked. */
	submission_id: z.string().nullable(),
	/** Null without a linked project, or once it was deleted. */
	project: z
		.object({
			id: z.string(),
			name: z.string(),
			/** The address people open. */
			public_url: z.string(),
			/** `RuntimeStatus`, such as `running` or `sleeping`. */
			runtime_status: z.string(),
			/**
			 * `https://github.com/owner/repo`, never with a credential, and the branch deployed. Always
			 * sent since sakala-api #236; an older API reads as null.
			 */
			repository_url: z.string().nullable().default(null),
			branch: z.string().nullable().default(null)
		})
		.nullable(),
	/** The exact URL the check asks. */
	check_url: z.string().nullable(),
	/** The newest deployment that was not cancelled. */
	latest_deployment: z
		.object({
			id: z.string(),
			sequence: z.number().int(),
			status: z.string(),
			commit_sha: z.string().nullable(),
			created_at: z.string().nullable(),
			finished_at: z.string().nullable()
		})
		.nullable(),
	/** The commit serving the project now. */
	running_commit_sha: z.string().nullable(),
	/** "Kumpulkan" was pressed, and not cleared by linking another project since. */
	submitted: z.boolean(),
	submitted_at: z.string().nullable(),
	submitted_deployment_id: z.string().nullable(),
	/** Null until known: a deployment still queued learns its commit at checkout. */
	submitted_commit_sha: z.string().nullable(),
	/** Null before submitting. */
	late: z.boolean().nullable(),
	/**
	 * When the participant moved the linked project to their personal workspace (status `moved`);
	 * what was submitted before stays. Missing from an API before sakala-api #238, read as null.
	 */
	project_moved_at: z.string().nullable().default(null),
	/** The newest check of this submission, of any deployment. */
	last_check: assignmentCheckSchema.nullable()
}) satisfies z.ZodType<ProgressContract>;
export type AssignmentProgress = z.output<typeof assignmentProgressSchema>;

export const assignmentSummarySchema = z.object({
	assignment_id: z.string(),
	/** Active participants of the class. */
	participants_count: z.number().int().nonnegative(),
	/** Participants per status; they always add up to `participants_count`. */
	counts: z.object({
		not_started: z.number().int().nonnegative(),
		/** Moved to the participant's personal workspace. An API before sakala-api #238 has none. */
		moved: z.number().int().nonnegative().default(0),
		in_progress: z.number().int().nonnegative(),
		failed: z.number().int().nonnegative(),
		unchecked: z.number().int().nonnegative(),
		unhealthy: z.number().int().nonnegative(),
		healthy: z.number().int().nonnegative()
	}),
	/**
	 * Categories of the `failed` participants, most first, zeros left out. "Cek gagal" is not one of
	 * them: it is `counts.unhealthy`, shown next to these.
	 */
	failure_categories: z.array(
		z.object({ category: z.string(), count: z.number().int().nonnegative() })
	),
	submitted_count: z.number().int().nonnegative(),
	late_count: z.number().int().nonnegative()
}) satisfies z.ZodType<
	Omit<Schemas['AssignmentSummaryResource'], 'failure_categories'> & {
		failure_categories: { category: string; count: number }[];
	}
>;
export type AssignmentSummary = z.output<typeof assignmentSummarySchema>;
export type AssignmentStatusCounts = AssignmentSummary['counts'];

export const assignmentParticipantSchema = z.object({
	/** The enrollment: `enrollment_id` of "Periksa ulang" and of one participant's checks. */
	enrollment_id: z.string(),
	/** The class seat, to open the project, deployments, and logs as a viewer. */
	seat_workspace_id: z.string().nullable(),
	/** Never an email address. */
	account: z.object({ id: z.number().int(), name: z.string(), username: z.string() }).nullable(),
	/** Null while the class does not ask for one. */
	student_number: z.string().nullable(),
	progress: assignmentProgressSchema
}) satisfies z.ZodType<
	Omit<Schemas['AssignmentParticipantResource'], 'progress'> & { progress: ProgressContract }
>;
export type AssignmentParticipant = z.output<typeof assignmentParticipantSchema>;

export const participantAssignmentSchema = z.object({
	assignment: assignmentSchema,
	/** The caller's own progress; `not_started` with nulls before a project is linked. */
	progress: assignmentProgressSchema
});
export type ParticipantAssignment = z.output<typeof participantAssignmentSchema>;

export const checkRequestSchema = z.object({
	enrollment_id: z.string(),
	submission_id: z.string().nullable(),
	/** `queued` or `skipped`. */
	outcome: z.string(),
	/** Why it was skipped: `sleeping`, `not_running`, `no_project`, `rate_limited`; null if queued. */
	reason: z.string().nullable()
}) satisfies z.ZodType<
	Omit<Schemas['AssignmentCheckRequestResource'], 'outcome' | 'reason'> & {
		outcome: string;
		reason: string | null;
	}
>;
export type AssignmentCheckRequest = z.output<typeof checkRequestSchema>;

/** Only what the pages read from Laravel's pagination `meta`. */
const pageMetaSchema = z.object({
	current_page: z.number().int(),
	last_page: z.number().int(),
	per_page: z.number().int(),
	total: z.number().int(),
	from: z.number().int().nullable(),
	to: z.number().int().nullable()
});

const participantPageSchema = z.object({
	data: z.array(assignmentParticipantSchema),
	meta: pageMetaSchema
});
export type AssignmentParticipantPage = z.output<typeof participantPageSchema>;

const one = <T extends z.ZodType>(schema: T) => z.object({ data: schema });
const many = <T extends z.ZodType>(schema: T) => z.object({ data: z.array(schema) });

export const parseAssignment = (response: unknown) => one(assignmentSchema).parse(response).data;
export const parseAssignmentList = (response: unknown) =>
	many(assignmentSchema).parse(response).data;
export const parseAssignmentSummary = (response: unknown) =>
	one(assignmentSummarySchema).parse(response).data;
export const parseAssignmentParticipantPage = (response: unknown) =>
	participantPageSchema.parse(response);
export const parseAssignmentChecks = (response: unknown) =>
	many(assignmentCheckSchema).parse(response).data;
export const parseCheckRequests = (response: unknown) =>
	many(checkRequestSchema).parse(response).data;
export const parseParticipantAssignments = (response: unknown) =>
	many(participantAssignmentSchema).parse(response).data;
export const parseAssignmentProgress = (response: unknown) =>
	one(assignmentProgressSchema).parse(response).data;

export type AssignmentPayload = {
	/** Up to 120 characters, no control or invisible format characters. */
	title: string;
	/** Plain text, up to 2,000 characters; null or empty removes it. */
	description: string | null;
	/** Any form the project form accepts; stored as `owner/repo`. Null removes it. */
	template_repository: string | null;
	/** Starts with one `/`, up to 200 characters, no query (AssignmentCheckPath in the API). */
	check_path: string;
	/** ISO 8601, after now and not after the class's `ends_at`. */
	due_at: string;
	allows_late: boolean;
};

const classroomPath = (id: string) => `/api/v1/app/classrooms/${encodeURIComponent(id)}`;
const assignmentPath = (id: string) => `/api/v1/app/assignments/${encodeURIComponent(id)}`;

/** In `position` order. Teachers and mentors. */
export async function listAssignments(classroomId: string): Promise<Assignment[]> {
	return parseAssignmentList(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/assignments`)
	);
}

/** 422 ASSIGNMENT_LIMIT_REACHED at 50, 409 CLASSROOM_ARCHIVED once the class ended. */
export async function createAssignment(
	classroomId: string,
	payload: AssignmentPayload
): Promise<Assignment> {
	return parseAssignment(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/assignments`, {
			method: 'POST',
			json: payload
		})
	);
}

/** Every assignment of the class exactly once, in the new order. */
export async function reorderAssignments(classroomId: string, ids: string[]): Promise<void> {
	await apiRequest<void>(`${classroomPath(classroomId)}/assignments/order`, {
		method: 'PUT',
		json: { assignment_ids: ids }
	});
}

/** Teachers, mentors, and the class's participants. */
export async function getAssignment(id: string): Promise<Assignment> {
	return parseAssignment(await apiRequest<unknown>(assignmentPath(id)));
}

export async function updateAssignment(
	id: string,
	payload: Partial<AssignmentPayload>
): Promise<Assignment> {
	return parseAssignment(
		await apiRequest<unknown>(assignmentPath(id), { method: 'PATCH', json: payload })
	);
}

/** Submissions and checks go with it; the participants' projects stay. Allowed after the class ended. */
export async function deleteAssignment(id: string): Promise<void> {
	await apiRequest<void>(assignmentPath(id), { method: 'DELETE' });
}

export async function getAssignmentSummary(id: string): Promise<AssignmentSummary> {
	return parseAssignmentSummary(await apiRequest<unknown>(`${assignmentPath(id)}/summary`));
}

export type AssignmentParticipantQuery = {
	page: number;
	/** 1 to 100; the API's default is 25. */
	perPage: number;
	/** One derived status; every participant without it. */
	status?: string;
};

/** Active participants in the order they joined. Teachers and mentors. */
export async function listAssignmentParticipants(
	id: string,
	query: AssignmentParticipantQuery
): Promise<AssignmentParticipantPage> {
	return parseAssignmentParticipantPage(
		await apiRequest<unknown>(`${assignmentPath(id)}/participants`, {
			params: { page: query.page, per_page: query.perPage, status: query.status || undefined }
		})
	);
}

/** One participant, the same row as in the list. 404 for an enrollment that is not active. */
export async function getAssignmentParticipant(
	id: string,
	enrollmentId: string
): Promise<AssignmentParticipant> {
	return one(assignmentParticipantSchema).parse(
		await apiRequest<unknown>(
			`${assignmentPath(id)}/participants/${encodeURIComponent(enrollmentId)}`
		)
	).data;
}

/** Newest first, at most 20. */
export async function listParticipantChecks(
	id: string,
	enrollmentId: string
): Promise<AssignmentCheck[]> {
	return parseAssignmentChecks(
		await apiRequest<unknown>(
			`${assignmentPath(id)}/participants/${encodeURIComponent(enrollmentId)}/checks`
		)
	);
}

/**
 * "Periksa ulang": one participant, or every active one without `enrollmentId`. Answers 202 with a
 * row per participant asked; the checks run later. 429 ASSIGNMENT_CHECK_RATE_LIMITED with
 * `retry_after` past the limit per project (one participant) or per class (a round).
 */
export async function requestAssignmentChecks(
	id: string,
	enrollmentId: string | null = null
): Promise<AssignmentCheckRequest[]> {
	return parseCheckRequests(
		await apiRequest<unknown>(`${assignmentPath(id)}/checks`, {
			method: 'POST',
			json: enrollmentId ? { enrollment_id: enrollmentId } : {}
		})
	);
}

/** The caller's assignments in the class, with their own progress. Participants only. */
export async function listMyAssignments(classroomId: string): Promise<ParticipantAssignment[]> {
	return parseParticipantAssignments(
		await apiRequest<unknown>(`${classroomPath(classroomId)}/me/assignments`)
	);
}

export async function getMySubmission(id: string): Promise<AssignmentProgress> {
	return parseAssignmentProgress(await apiRequest<unknown>(`${assignmentPath(id)}/submission`));
}

/**
 * Links a project of the caller's own class seat. Linking another project clears a submission.
 * 422 ASSIGNMENT_PROJECT_INVALID, 409 ASSIGNMENT_PROJECT_TAKEN, 409 CLASSROOM_ARCHIVED.
 */
export async function linkAssignmentProject(
	id: string,
	projectId: string
): Promise<AssignmentProgress> {
	return parseAssignmentProgress(
		await apiRequest<unknown>(`${assignmentPath(id)}/project`, {
			method: 'PUT',
			json: { project_id: projectId }
		})
	);
}

/**
 * "Kumpulkan": records the newest queued or building deployment, else the live one, and the time
 * pressed. 409 ASSIGNMENT_PROJECT_MISSING, ASSIGNMENT_NOTHING_DEPLOYED, ASSIGNMENT_PAST_DUE,
 * CLASSROOM_ARCHIVED.
 */
export async function submitAssignment(id: string): Promise<AssignmentProgress> {
	return parseAssignmentProgress(
		await apiRequest<unknown>(`${assignmentPath(id)}/submission`, { method: 'POST' })
	);
}

export async function listMySubmissionChecks(id: string): Promise<AssignmentCheck[]> {
	return parseAssignmentChecks(
		await apiRequest<unknown>(`${assignmentPath(id)}/submission/checks`)
	);
}
