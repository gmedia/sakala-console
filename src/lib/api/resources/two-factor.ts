import { z } from 'zod';
import { apiRequest } from '../client';
import { ApiError, REAUTHENTICATION_REQUIRED, TWO_FACTOR_ERROR_CODES } from '../errors';
import type { components } from '../generated/schema';

/*
 * Two-factor authentication (sakala-api docs/AUTHENTICATION.md#verifikasi-dua-langkah). A secret or
 * recovery code returned here is shown once: keep it in component state, never in a query,
 * a mutation result, storage, or a log.
 */

/** `required_by` stays plain strings, like the methods below. */
export type TwoFactorStatus = Omit<
	components['schemas']['TwoFactorStatusResource'],
	'required_by'
> & { required_by: string[] };
export type TwoFactorEnrolment = components['schemas']['TwoFactorEnrolmentResource'];

/** Why an account must have it (`required_by`). */
export const REQUIRED_BY = {
	adminRole: 'admin_role',
	teamOwner: 'team_owner'
} as const satisfies Record<string, components['schemas']['TwoFactorRequirement']>;

/** What `403 TWO_FACTOR_REQUIRED_FOR_ADMIN` says about the account that got it. */
export const ADMIN_WITHOUT_TWO_FACTOR: TwoFactorStatus = {
	available: true,
	required: true,
	required_by: [REQUIRED_BY.adminRole],
	enabled: false,
	confirmed_at: null,
	recovery_codes_generated_at: null,
	recovery_codes_remaining: 0
};

/** Methods and `via` stay plain strings, as parsed, so a value from a newer API still parses. */
export type TwoFactorChallenge = Omit<
	components['schemas']['TwoFactorChallengeResource'],
	'methods' | 'via'
> & { methods: string[]; via: string };

export const TWO_FACTOR_METHOD = { totp: 'totp', recoveryCode: 'recovery_code' } as const;

/** What a step-up can ask for: the two above, or these for an account without a second factor. */
export const STEP_UP_METHOD = {
	...TWO_FACTOR_METHOD,
	password: 'password',
	login: 'login'
} as const;

/** An authenticator code or a recovery code; the API refuses both at once. */
export type TwoFactorProof = { code: string } | { recovery_code: string };
export type IdentityProof = TwoFactorProof | { password: string };

export const twoFactorChallengeSchema = z.object({
	code: z.literal('TWO_FACTOR_REQUIRED'),
	methods: z.array(z.string()),
	via: z.string(),
	expires_in: z.number()
}) satisfies z.ZodType<TwoFactorChallenge>;

const challengeResponseSchema = z.object({ data: twoFactorChallengeSchema });

const statusResponseSchema = z.object({
	data: z.object({
		available: z.boolean(),
		/** Missing from an API that does not require it of anyone yet. */
		required: z.boolean().default(false),
		/** Missing from an API before sakala-api #292, which only requires it of admins. */
		required_by: z.array(z.string()).default([]),
		enabled: z.boolean(),
		confirmed_at: z.string().nullable(),
		recovery_codes_generated_at: z.string().nullable(),
		recovery_codes_remaining: z.number()
	}) satisfies z.ZodType<TwoFactorStatus>
});

const enrolmentResponseSchema = z.object({
	data: z.object({
		secret: z.string().min(1),
		otpauth_uri: z.string().startsWith('otpauth://'),
		expires_at: z.string()
	}) satisfies z.ZodType<TwoFactorEnrolment>
});

const recoveryCodesResponseSchema = z.object({
	data: z.object({ recovery_codes: z.array(z.string()).min(1) })
});

const stepUpDetailsSchema = z.object({
	methods: z.array(z.string()).min(1),
	providers: z.array(z.string()).default([])
});

/**
 * How this account can confirm it is still its owner. `providers` are the ones linked to it, and
 * only filled when the one way is to `login` again.
 */
export type StepUpRequest = z.output<typeof stepUpDetailsSchema>;

/**
 * What a `403 REAUTHENTICATION_REQUIRED` asks for. `null` for any other error, and for the refusal
 * of account deletion, which names no methods.
 */
export function parseStepUpRequest(error: unknown): StepUpRequest | null {
	if (!(error instanceof ApiError) || error.code !== REAUTHENTICATION_REQUIRED) return null;
	return stepUpDetailsSchema.safeParse(error.details).data ?? null;
}

const disableRefusalSchema = z.object({
	required_by: z.array(z.string()).default([]),
	workspaces: z.array(z.object({ id: z.string(), name: z.string() })).default([])
});

/** Why `409 TWO_FACTOR_DISABLE_REFUSED` keeps it on, and which teams do; null for any other error. */
export function parseDisableRefusal(error: unknown): z.output<typeof disableRefusalSchema> | null {
	if (!(error instanceof ApiError) || error.code !== TWO_FACTOR_ERROR_CODES.disableRefused) {
		return null;
	}
	return disableRefusalSchema.safeParse(error.details).data ?? null;
}

const PATH = 'api/v1/auth/two-factor';
export const CHALLENGE_PATH = 'api/v1/auth/two-factor-challenge';

/** The login on this session that waits for its code; `409` when there is none. */
export async function getTwoFactorChallenge(): Promise<TwoFactorChallenge> {
	return challengeResponseSchema.parse(await apiRequest<unknown>(CHALLENGE_PATH)).data;
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
	return statusResponseSchema.parse(await apiRequest<unknown>(PATH)).data;
}

/** Starts enrolment. Calling it again replaces a secret that was not confirmed yet. */
export async function startTwoFactorEnrolment(): Promise<TwoFactorEnrolment> {
	return enrolmentResponseSchema.parse(await apiRequest<unknown>(PATH, { method: 'POST' })).data;
}

/** Turns it on with the first code, and answers the recovery codes, this once. */
export async function confirmTwoFactorEnrolment(code: string): Promise<string[]> {
	const response = await apiRequest<unknown>(`${PATH}/confirm`, { method: 'POST', json: { code } });
	return recoveryCodesResponseSchema.parse(response).data.recovery_codes;
}

/** Replaces every recovery code; the new ones are answered this once. */
export async function regenerateRecoveryCodes(): Promise<string[]> {
	const response = await apiRequest<unknown>(`${PATH}/recovery-codes`, { method: 'POST' });
	return recoveryCodesResponseSchema.parse(response).data.recovery_codes;
}

/** Turns it off. This session ends with every other one, and all API tokens are revoked. */
export async function disableTwoFactor(): Promise<void> {
	await apiRequest<void>(PATH, { method: 'DELETE' });
}

/** Step-up: after this the session may do sensitive steps for a while. */
export async function confirmIdentity(proof: IdentityProof): Promise<void> {
	await apiRequest<unknown>('api/v1/auth/confirm', { method: 'POST', json: proof });
}
