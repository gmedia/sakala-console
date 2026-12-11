import { z } from 'zod';

/*
 * The fields sakala-api adds to a refused Learn request (docs/LEARN.md, "Error"). Kept apart from
 * `classrooms.ts`, which pulls in the HTTP client: presentation code reads these from an `ApiError`
 * without it.
 */

const schemas = {
	CLASSROOM_LIMIT_REACHED: z.object({ limit: z.number().int(), current: z.number().int() }),
	CLASSROOM_FULL: z.object({ limit: z.number().int() }),
	/**
	 * The class the account already takes part in (sakala-api #236; missing before it, read as null)
	 * and its seat, null when it is gone.
	 */
	CLASSROOM_ALREADY_JOINED: z.object({
		classroom_id: z.string().nullable().default(null),
		seat_workspace_id: z.string().nullable()
	}),
	CLASSROOM_NOT_EMPTY: z.object({ participants: z.number().int() }),
	/** Every class that would lose its last teacher. */
	CLASSROOM_LAST_TEACHER: z.object({ classroom_ids: z.array(z.string()) }),
	CLASSROOM_ROSTER_INVALID: z.object({ reason: z.string() }),
	/**
	 * Emails of this request that could still go out now (within the class and installation limits,
	 * and only to addresses below their own). `retry_after` is read into `ApiError.retryAfterSeconds`.
	 */
	CLASSROOM_INVITE_RATE_LIMITED: z.object({ remaining: z.number().int().nonnegative() }),
	ASSIGNMENT_LIMIT_REACHED: z.object({ limit: z.number().int() }),
	/** The assignment the project is already linked to. */
	ASSIGNMENT_PROJECT_TAKEN: z.object({ assignment_id: z.string() }),
	ASSIGNMENT_PAST_DUE: z.object({ due_at: z.string() }),
	/**
	 * Containers every seat of the class runs now (this project's own included, so it may pass
	 * `limit` after an admin lowered it), against the class's limit (sakala-api #237).
	 */
	CLASSROOM_CONTAINER_LIMIT: z.object({ limit: z.number().int(), in_use: z.number().int() }),
	/** Builds of the class in the last 60 minutes. `retry_after` goes to `retryAfterSeconds`. */
	CLASSROOM_BUILD_LIMIT: z.object({ limit: z.number().int(), in_use: z.number().int() }),
	/** Every limit of the personal workspace the project with what it carries does not fit. */
	PROJECT_MOVE_QUOTA_EXCEEDED: z.object({
		resources: z.array(
			z.object({
				/** `projects`, `active_containers`, `database_storage_mb`, ...; read as a string. */
				resource: z.string(),
				limit: z.number().int(),
				in_use: z.number().int(),
				needed: z.number().int()
			})
		)
	}),
	/**
	 * `deployment_in_progress`, `resource_shared`, or `name_taken`; the resource it is about
	 * (`database`, `bucket`, `valkey`) for the last two.
	 */
	PROJECT_MOVE_BLOCKED: z.object({
		reason: z.string(),
		resource_type: z.string().nullable().default(null),
		resource_name: z.string().nullable().default(null)
	}),
	/** The class's `ends_at`: the survey opens then. */
	CLASSROOM_SURVEY_NOT_OPEN: z.object({ opens_at: z.string() })
} as const;

export type ClassroomRefusalCode = keyof typeof schemas;
export type ClassroomRefusalDetails<Code extends ClassroomRefusalCode> = z.output<
	(typeof schemas)[Code]
>;

/** The documented fields of a refusal, or `null` when an API sent them in another shape. */
export function parseClassroomRefusal<Code extends ClassroomRefusalCode>(
	code: Code,
	details: Record<string, unknown>
): ClassroomRefusalDetails<Code> | null {
	const parsed = schemas[code].safeParse(details);
	return parsed.success ? (parsed.data as ClassroomRefusalDetails<Code>) : null;
}
