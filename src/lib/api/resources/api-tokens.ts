import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';
import { workspaceRoleSchema } from './workspaces';

/*
 * Personal access tokens of the account (api #130, sakala-api #260), managed from the Console with
 * the session only. Every endpoint answers 404 while `pilot-limits.api_tokens.enabled` is false.
 * Checked against responses captured from sakala-api main 19bb60e in tests/fixtures/api-tokens.
 *
 * The plaintext token exists only in the answer to creating or regenerating one. This module hands
 * it to the caller and keeps nothing; never put it in a query, a store, a log, or a toast.
 */

type GeneratedApiToken = components['schemas']['ApiTokenResource'];
type GeneratedApiTokenCollection = components['schemas']['ApiTokenCollectionResource'];
type GeneratedNewApiToken = components['schemas']['NewApiTokenResource'];

/** The five scopes, in the order the API documents them (ApiTokenScope in sakala-api). */
export const API_TOKEN_SCOPES = [
	'projects:read',
	'logs:read',
	'deploy',
	'variables:read',
	'variables:write'
] as const satisfies readonly components['schemas']['ApiTokenScope'][];

export const apiTokenScopeSchema = z.enum(API_TOKEN_SCOPES);
export type ApiTokenScope = z.infer<typeof apiTokenScopeSchema>;

/**
 * A scope a newer API added is dropped instead of failing the list: the Console cannot name it,
 * and the token still works the same on the API.
 */
const knownScopesSchema = z
	.array(z.string())
	.transform((scopes) =>
		scopes.filter((scope): scope is ApiTokenScope => apiTokenScopeSchema.safeParse(scope).success)
	);

export const apiTokenSchema = z.object({
	id: z.number().int(),
	name: z.string(),
	/**
	 * The workspace the token opens, with the owner's current role there; `role` is null once the
	 * owner left (such a token is refused). The workspace itself is null only for a legacy token.
	 */
	workspace: z
		.object({
			id: z.string(),
			name: z.string(),
			slug: z.string(),
			role: workspaceRoleSchema.nullable()
		})
		.nullable(),
	scopes: knownScopesSchema,
	/** Scopes the owner's current role no longer allows; every scope once they left the workspace. */
	inactive_scopes: knownScopesSchema,
	/**
	 * Refused for now, because its workspace requires two-factor authentication and the account has not
	 * turned it on; the same token works again after that. Missing from an API before sakala-api #292.
	 */
	awaiting_two_factor: z.boolean().default(false),
	/** Never null for a token Sakala issued. */
	expires_at: z.string().nullable(),
	/** Listed until 30 days after `expires_at`, then pruned by the API. */
	expired: z.boolean(),
	/** At most a minute stale; null when never used, and again after regenerating. */
	last_used_at: z.string().nullable(),
	last_used_ip: z.string().nullable(),
	/** At most 255 characters. */
	last_used_user_agent: z.string().nullable(),
	/** When it was created, or last regenerated. */
	created_at: z.string().nullable()
}) satisfies z.ZodType<GeneratedApiToken>;

export type ApiToken = z.output<typeof apiTokenSchema>;

const apiTokenListSchema = z.object({
	/** Newest first; expired tokens are included until the API prunes them. */
	data: z.array(apiTokenSchema),
	meta: z.object({
		/** Unexpired tokens the account may hold (`SAKALA_API_TOKENS_MAX_PER_USER`). */
		limit: z.number().int().nonnegative(),
		/** Unexpired tokens it holds; one more is refused once this reaches `limit`. */
		unexpired_count: z.number().int().nonnegative()
	})
}) satisfies z.ZodType<GeneratedApiTokenCollection>;

export type ApiTokenList = z.output<typeof apiTokenListSchema>;

const newApiTokenSchema = z.object({
	data: z.object({
		/** `skl_pat_…`, shown once: the API keeps only its hash. */
		plain_text_token: z.string().min(1),
		token: apiTokenSchema
	})
}) satisfies z.ZodType<{ data: GeneratedNewApiToken }>;

/** A token as it was just issued: the only value that ever carries the plaintext. */
export type IssuedApiToken = z.output<typeof newApiTokenSchema>['data'];

type GeneratedStoreRequest = components['schemas']['StoreApiTokenRequest'];

export type CreateApiTokenInput = Omit<GeneratedStoreRequest, 'scopes' | 'expires_in_days'> & {
	scopes: ApiTokenScope[];
	/** One of `pilot-limits.api_tokens.expiry_days`; the API's default when left out. */
	expires_in_days?: number;
};

const BASE = 'api/v1/app/api-tokens';

export function parseApiTokenList(response: unknown): ApiTokenList {
	return apiTokenListSchema.parse(response);
}

export function parseIssuedApiToken(response: unknown): IssuedApiToken {
	return newApiTokenSchema.parse(response).data;
}

export async function listApiTokens(): Promise<ApiTokenList> {
	return parseApiTokenList(await apiRequest<unknown>(BASE));
}

/**
 * The OpenAPI document types `expires_in_days` as the strings "7", "30", "90" (Scramble reads the
 * `Rule::in` values); the request validates an integer, so the Console sends a number.
 */
export async function createApiToken(input: CreateApiTokenInput): Promise<IssuedApiToken> {
	const response = await apiRequest<unknown>(BASE, { method: 'POST', json: input });
	return parseIssuedApiToken(response);
}

/** Same name, scopes, and workspace; the old plaintext stops working at once. */
export async function regenerateApiToken(id: ApiToken['id']): Promise<IssuedApiToken> {
	const response = await apiRequest<unknown>(`${BASE}/${encodeURIComponent(id)}/regenerate`, {
		method: 'POST'
	});
	return parseIssuedApiToken(response);
}

export async function revokeApiToken(id: ApiToken['id']): Promise<void> {
	await apiRequest<void>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Every token of the account, in every workspace. */
export async function revokeAllApiTokens(): Promise<void> {
	await apiRequest<void>(BASE, { method: 'DELETE' });
}

const scopeRefusalSchema = z.object({
	scopes: knownScopesSchema,
	role: workspaceRoleSchema
});

const limitRefusalSchema = z.object({
	limit: z.number().int().nonnegative(),
	current: z.number().int().nonnegative()
});

/** The extra fields of `API_TOKEN_SCOPE_NOT_ALLOWED`, or null when they are missing. */
export function parseScopeRefusal(
	details: Record<string, unknown>
): z.output<typeof scopeRefusalSchema> | null {
	const parsed = scopeRefusalSchema.safeParse(details);
	return parsed.success ? parsed.data : null;
}

/** The extra fields of `API_TOKEN_LIMIT_EXCEEDED`, or null when they are missing. */
export function parseLimitRefusal(
	details: Record<string, unknown>
): z.output<typeof limitRefusalSchema> | null {
	const parsed = limitRefusalSchema.safeParse(details);
	return parsed.success ? parsed.data : null;
}
