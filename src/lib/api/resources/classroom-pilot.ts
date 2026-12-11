import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Pilot metrics of Sakala Learn (ADR-026 §13, sakala-api docs/LEARN.md "Metrik pilot dan admin"):
 * deadline snapshots and the teacher survey. Checked against responses captured from the
 * integration branch of sakala-api #237, #238, and #240 (5450ba3) in tests/fixtures/learn.
 */

type Schemas = components['schemas'];

const statusCountsSchema = z.object({
	not_started: z.number().int().nonnegative(),
	moved: z.number().int().nonnegative(),
	in_progress: z.number().int().nonnegative(),
	failed: z.number().int().nonnegative(),
	unchecked: z.number().int().nonnegative(),
	unhealthy: z.number().int().nonnegative(),
	healthy: z.number().int().nonnegative()
});
export type SnapshotStatusCounts = z.output<typeof statusCountsSchema>;

/** Categories stay strings, so one a later API adds still shows with a fallback label. */
const failureCategoriesSchema = z.array(
	z.object({ category: z.string(), count: z.number().int().nonnegative() })
);

type SnapshotContract = Omit<Schemas['AssignmentSnapshotResource'], 'failure_categories'> & {
	failure_categories: { category: string; count: number }[] | null;
};

/**
 * The counts of one assignment at its deadline, without anyone's name. Below 5 participants only
 * `participants_count` is kept (`suppressed`), because each count would point at a person.
 */
export const assignmentSnapshotSchema = z.object({
	id: z.string(),
	/** Null once the assignment, class, or host team is deleted; the snapshot stays. */
	assignment_id: z.string().nullable(),
	classroom_id: z.string().nullable(),
	host_workspace_id: z.string().nullable(),
	/** As they were when the snapshot was taken. */
	classroom_name: z.string(),
	assignment_title: z.string(),
	due_at: z.string(),
	/** The first sweep after `due_at`, normally within a minute. */
	taken_at: z.string(),
	participants_count: z.number().int().nonnegative(),
	suppressed: z.boolean(),
	/** Null when `suppressed`. */
	counts: statusCountsSchema.nullable(),
	failure_categories: failureCategoriesSchema.nullable(),
	submitted_count: z.number().int().nonnegative().nullable(),
	late_count: z.number().int().nonnegative().nullable()
}) satisfies z.ZodType<SnapshotContract>;
export type AssignmentSnapshot = z.output<typeof assignmentSnapshotSchema>;

const snapshotListSchema = z.object({ data: z.array(assignmentSnapshotSchema) });
export const parseSnapshotList = (response: unknown) => snapshotListSchema.parse(response).data;

/**
 * Every snapshot of a class, earliest deadline first, also of assignments deleted since. Teachers
 * and mentors. Not paged: a class holds at most 50 assignments.
 */
export async function listClassroomSnapshots(classroomId: string): Promise<AssignmentSnapshot[]> {
	return parseSnapshotList(
		await apiRequest<unknown>(
			`/api/v1/app/classrooms/${encodeURIComponent(classroomId)}/assignment-snapshots`
		)
	);
}

export const SURVEY_REUSE_VALUES = [
	'yes',
	'maybe',
	'no'
] as const satisfies readonly Schemas['LearnSurveyReuse'][];
export const SURVEY_TREND_VALUES = [
	'fewer',
	'same',
	'more'
] as const satisfies readonly Schemas['LearnSurveyQuestionTrend'][];

type SurveyContract = Omit<Schemas['ClassroomSurveyResource'], 'reuse' | 'technical_questions'> & {
	reuse: string | null;
	technical_questions: string | null;
};

/** The calling teacher's answer to the end-of-class survey, and whether it is open to them. */
export const classroomSurveySchema = z.object({
	classroom_id: z.string(),
	/** The class's `ends_at`. */
	opens_at: z.string(),
	/** True once the class ended. */
	is_open: z.boolean(),
	/** The caller was a teacher of the class at its end. Only then does the Console offer it. */
	eligible: z.boolean(),
	answered: z.boolean(),
	/** `yes`, `maybe`, `no`; read as strings so a value a later API adds still loads. */
	reuse: z.string().nullable(),
	/** `fewer`, `same`, `more`. */
	technical_questions: z.string().nullable(),
	/** Rendered as text. */
	suggestion: z.string().nullable(),
	answered_at: z.string().nullable(),
	updated_at: z.string().nullable()
}) satisfies z.ZodType<SurveyContract>;
export type ClassroomSurvey = z.output<typeof classroomSurveySchema>;

export type ClassroomSurveyAnswer = {
	reuse: Schemas['LearnSurveyReuse'];
	technical_questions: Schemas['LearnSurveyQuestionTrend'];
	/** Up to 2,000 characters; empty is saved as no suggestion. */
	suggestion: string | null;
};

const surveyResponseSchema = z.object({ data: classroomSurveySchema });
export const parseClassroomSurvey = (response: unknown) =>
	surveyResponseSchema.parse(response).data;
const surveyPath = (classroomId: string) =>
	`/api/v1/app/classrooms/${encodeURIComponent(classroomId)}/survey`;

/** Teachers of the class only; a mentor and anyone else get a plain 403. */
export async function getClassroomSurvey(classroomId: string): Promise<ClassroomSurvey> {
	return surveyResponseSchema.parse(await apiRequest<unknown>(surveyPath(classroomId))).data;
}

/**
 * Answers, or changes the same answer. 409 CLASSROOM_SURVEY_NOT_OPEN (with `opens_at`) before the
 * class ends, CLASSROOM_SURVEY_NOT_ELIGIBLE for a teacher who joined after it ended.
 */
export async function answerClassroomSurvey(
	classroomId: string,
	answer: ClassroomSurveyAnswer
): Promise<ClassroomSurvey> {
	return surveyResponseSchema.parse(
		await apiRequest<unknown>(surveyPath(classroomId), { method: 'PUT', json: answer })
	).data;
}
