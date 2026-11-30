import { z } from 'zod';

/*
 * The fields sakala-api adds to a refused campus verification request (InstitutionVerificationRule-
 * Exception, docs/CAMPUS_VERIFICATION.md). Kept apart from `institution-verification.ts`, which
 * pulls in the HTTP client: presentation code reads these from an `ApiError` without it.
 */

/** Why an address is not eligible: its domain, or the way it is written. */
export const CAMPUS_NOT_ELIGIBLE_REASON = {
	domain: 'domain',
	address: 'address'
} as const;

const schemas = {
	/**
	 * `domain`: not under an allowed suffix. `address`: quotes, comments, or accented letters before
	 * the `@`, or a host that is not a domain. A plain string, so a reason a newer API adds still
	 * parses and shows the general sentence.
	 */
	CAMPUS_EMAIL_NOT_ELIGIBLE: z.object({ reason: z.string() }),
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
