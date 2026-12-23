import { z } from 'zod';

/*
 * The fields sakala-api adds to a refused abuse report action (docs/ABUSE.md, "Kode error"). Kept
 * apart from the resource modules, which pull in the HTTP client: presentation code reads these from
 * an `ApiError` without it.
 */

const schemas = {
	/** What the report was closed as: `actioned`, `dismissed`, or `duplicate`. */
	ABUSE_REPORT_CLOSED: z.object({ status: z.string() }),
	/** The state the domain, bucket, or Valkey is in now. */
	ABUSE_TARGET_STATE: z.object({ target_status: z.string() })
} as const;

export type AbuseRefusalCode = keyof typeof schemas;
export type AbuseRefusalDetails<Code extends AbuseRefusalCode> = z.output<(typeof schemas)[Code]>;

/** The documented fields of a refusal, or `null` when an API sent them in another shape. */
export function parseAbuseRefusal<Code extends AbuseRefusalCode>(
	code: Code,
	details: Record<string, unknown>
): AbuseRefusalDetails<Code> | null {
	const parsed = schemas[code].safeParse(details);
	return parsed.success ? (parsed.data as AbuseRefusalDetails<Code>) : null;
}
