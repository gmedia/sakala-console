import { z } from 'zod';

/*
 * The fields sakala-api adds to a refused campus verification request (InstitutionVerificationRule-
 * Exception, docs/CAMPUS_VERIFICATION.md). Kept apart from `institution-verification.ts`, which
 * pulls in the HTTP client: presentation code reads these from an `ApiError` without it.
 */

const schemas = {
	/** Seconds until the next code request is allowed. The API sends no `Retry-After` header. */
	CAMPUS_VERIFICATION_RATE_LIMITED: z.object({
		retry_after_seconds: z.number().int().nonnegative()
	})
} as const;

export type CampusRefusalCode = keyof typeof schemas;
export type CampusRefusalDetails<Code extends CampusRefusalCode> = z.output<(typeof schemas)[Code]>;

/** The documented fields of a refusal, or `null` when an API sent them in another shape. */
export function parseCampusRefusal<Code extends CampusRefusalCode>(
	code: Code,
	details: Record<string, unknown>
): CampusRefusalDetails<Code> | null {
	const parsed = schemas[code].safeParse(details);
	return parsed.success ? (parsed.data as CampusRefusalDetails<Code>) : null;
}
