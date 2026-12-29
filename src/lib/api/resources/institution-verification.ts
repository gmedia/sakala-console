import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * Campus email verification of the signed-in account (ADR-025, docs/CAMPUS_VERIFICATION.md in
 * sakala-api). Every endpoint answers 404 while `SAKALA_CAMPUS_VERIFICATION_ENABLED` is off; the
 * Console asks only when `pilot-limits.campus_verification.enabled` says it is on. Checked against
 * tests/fixtures/campus.
 */

type GeneratedStatus = components['schemas']['InstitutionVerificationStatusResource'];

/**
 * `status` and `profile_source` stay plain strings, as parsed: a value a newer API adds must show as
 * the generic state instead of breaking the whole tab. Nothing here reads `account_email_offer` yet.
 */
export type CampusVerificationStatus = Omit<
	GeneratedStatus,
	'status' | 'profile_source' | 'account_email_offer'
> & {
	status: string;
	profile_source: string | null;
	/** Absent from an API before sakala-api #306, which the Console reads as nothing to offer. */
	account_email_offer?: CampusEmailOffer | null;
};

/** What verifying the account's own login email would give the personal workspace. */
export type CampusEmailOffer = NonNullable<GeneratedStatus['account_email_offer']>;

/** The claim statuses the user endpoint reports. A pending code sits in `pending`, not here. */
export const CAMPUS_STATUS = {
	none: 'none',
	verified: 'verified',
	grace: 'grace',
	expired: 'expired',
	revoked: 'revoked'
} as const;

/** Who attached the personal workspace's limit profile. */
export const PROFILE_SOURCE = { admin: 'admin', institution: 'institution' } as const;

const institutionSchema = z.object({ domain: z.string(), name: z.string().nullable() });

const statusSchema = z.object({
	status: z.string(),
	email: z.string().nullable(),
	institution: institutionSchema.nullable(),
	verified_at: z.string().nullable(),
	verified_until: z.string().nullable(),
	grace_ends_at: z.string().nullable(),
	ended_at: z.string().nullable(),
	revoked_reason: z.string().nullable(),
	pending: z
		.object({
			email: z.string(),
			institution: institutionSchema,
			code_sent_at: z.string().nullable(),
			code_expires_at: z.string().nullable()
		})
		.nullable(),
	profile_applied: z.boolean(),
	profile_source: z.string().nullable(),
	account_email_offer: z
		.object({ max_databases: z.number(), max_database_storage_mb: z.number() })
		.nullable()
		.optional()
}) satisfies z.ZodType<CampusVerificationStatus>;

const responseSchema = z.object({ data: statusSchema });

export function parseCampusVerificationResponse(response: unknown): CampusVerificationStatus {
	return responseSchema.parse(response).data;
}

const CAMPUS_VERIFICATION = 'api/v1/auth/institution-verification';

export async function getCampusVerification(): Promise<CampusVerificationStatus> {
	return parseCampusVerificationResponse(await apiRequest<unknown>(CAMPUS_VERIFICATION));
}

/**
 * Mails a 6-digit code to `email` (202). The answer is the same whether a code went out or not
 * (an address held by another account gets a notice instead), so the Console always asks for it.
 */
export async function requestCampusCode(email: string): Promise<CampusVerificationStatus> {
	return parseCampusVerificationResponse(
		await apiRequest<unknown>(CAMPUS_VERIFICATION, { method: 'POST', json: { email } })
	);
}

/** Confirms the pending code. Sending the same right code again answers the same status. */
export async function confirmCampusCode(code: string): Promise<CampusVerificationStatus> {
	return parseCampusVerificationResponse(
		await apiRequest<unknown>(`${CAMPUS_VERIFICATION}/confirm`, { method: 'POST', json: { code } })
	);
}

/**
 * Releases the verification: `verified` moves to `grace` for 30 days at once, the profile stays
 * until then, and a pending code is discarded. Releasing again changes nothing.
 */
export async function releaseCampusVerification(): Promise<CampusVerificationStatus> {
	return parseCampusVerificationResponse(
		await apiRequest<unknown>(CAMPUS_VERIFICATION, { method: 'DELETE' })
	);
}
