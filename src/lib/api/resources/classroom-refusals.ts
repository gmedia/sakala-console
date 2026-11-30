import { z } from 'zod';

/*
 * The fields sakala-api adds to a refused Learn request (docs/LEARN.md, "Error"). Kept apart from
 * `classrooms.ts`, which pulls in the HTTP client: presentation code reads these from an `ApiError`
 * without it.
 */

const schemas = {
	CLASSROOM_LIMIT_REACHED: z.object({ limit: z.number().int(), current: z.number().int() }),
	CLASSROOM_FULL: z.object({ limit: z.number().int() }),
	/** The seat of the account that already joined; null when it is gone. */
	CLASSROOM_ALREADY_JOINED: z.object({ seat_workspace_id: z.string().nullable() }),
	CLASSROOM_NOT_EMPTY: z.object({ participants: z.number().int() })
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
