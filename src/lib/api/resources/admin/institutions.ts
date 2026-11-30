import { z } from 'zod';
import { apiRequest } from '../../client';
import { paginated, single, userRefSchema, type Paginated, type QueryParams } from './common';

/*
 * Campus email claims of every account and the institution domains admins name or block
 * (ADR-025, docs/CAMPUS_VERIFICATION.md "Admin" in sakala-api). Every endpoint answers 404 while
 * `SAKALA_CAMPUS_VERIFICATION_ENABLED` is off. Checked against tests/fixtures/campus/admin-*.json.
 */

/** Claim statuses, the user endpoint's plus `pending` and `released`. */
export const CLAIM_STATUS = {
	pending: 'pending',
	verified: 'verified',
	grace: 'grace',
	expired: 'expired',
	released: 'released',
	revoked: 'revoked'
} as const;

export const adminCampusClaimSchema = z.object({
	id: z.string(),
	/** The account; null only on the user detail page, where the account is the page itself. */
	user: userRefSchema.nullable(),
	/** Kept a string so a status a newer API adds still shows as itself. */
	status: z.string(),
	/** Cleared once the claim ends. */
	email: z.string().nullable(),
	/** Registrable domain of the address, for example `kampus.ac.id`. */
	institution_domain: z.string(),
	code_attempts: z.number(),
	code_sent_at: z.string().nullable(),
	verified_at: z.string().nullable(),
	verified_until: z.string().nullable(),
	grace_ends_at: z.string().nullable(),
	ended_at: z.string().nullable(),
	revoked_reason: z.string().nullable(),
	/** A revoked claim that keeps its account from the same address until an admin allows it. */
	blocks_reclaim: z.boolean(),
	reclaim_allowed_at: z.string().nullable(),
	created_at: z.string().nullable()
});

export type AdminCampusClaim = z.infer<typeof adminCampusClaimSchema>;

export const institutionDomainSchema = z.object({
	id: z.string(),
	/** Host or host suffix; a block covers it and every host under it. */
	domain: z.string(),
	name: z.string().nullable(),
	blocked: z.boolean(),
	blocked_at: z.string().nullable(),
	blocked_reason: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable()
});

export type InstitutionDomain = z.infer<typeof institutionDomainSchema>;

const claimListSchema = paginated(adminCampusClaimSchema);
const claimSchema = single(adminCampusClaimSchema);
const domainListSchema = paginated(institutionDomainSchema);
const domainSchema = single(institutionDomainSchema);

export const parseAdminCampusClaims = (r: unknown): Paginated<AdminCampusClaim> =>
	claimListSchema.parse(r);
export const parseAdminCampusClaim = (r: unknown): AdminCampusClaim => claimSchema.parse(r).data;
export const parseInstitutionDomains = (r: unknown): Paginated<InstitutionDomain> =>
	domainListSchema.parse(r);
export const parseInstitutionDomain = (r: unknown): InstitutionDomain => domainSchema.parse(r).data;

const CLAIMS = 'api/v1/admin/institution-verifications';
const DOMAINS = 'api/v1/admin/institution-domains';

/**
 * Newest first. `search` (address or domain), `status`, `domain` (exact), `user_id`, `stale` (`1`:
 * expired or revoked more than 90 days ago), `page`, `per_page`.
 */
export async function listAdminCampusClaims(params: QueryParams) {
	return parseAdminCampusClaims(await apiRequest<unknown>(CLAIMS, { params }));
}

/**
 * Ends a pending, verified, or grace claim at once, without grace: the campus profile is released
 * and the user gets the reason. The account cannot claim the address again until allowed.
 * 409 `INSTITUTION_VERIFICATION_NOT_ACTIVE` for a claim that already ended.
 */
export async function revokeAdminCampusClaim(id: string, reason: string) {
	return parseAdminCampusClaim(
		await apiRequest<unknown>(`${CLAIMS}/${encodeURIComponent(id)}/revoke`, {
			method: 'POST',
			json: { reason }
		})
	);
}

/**
 * Lets the account of a revoked claim use that address again; the claim stays revoked. 409
 * `INSTITUTION_VERIFICATION_NOT_BLOCKING` when it does not hold the address back.
 */
export async function allowAdminCampusReclaim(id: string, reason: string) {
	return parseAdminCampusClaim(
		await apiRequest<unknown>(`${CLAIMS}/${encodeURIComponent(id)}/allow-reclaim`, {
			method: 'POST',
			json: { reason }
		})
	);
}

/** By domain. `search` matches the domain or the name. */
export async function listInstitutionDomains(params: QueryParams) {
	return parseInstitutionDomains(await apiRequest<unknown>(DOMAINS, { params }));
}

export type InstitutionDomainChange = {
	reason: string;
	name?: string | null;
	blocked?: boolean;
	blocked_reason?: string | null;
};

/**
 * Creates the row, or updates the one with the same domain (always 200, safe to send again).
 * The API lowercases the domain and turns an IDN into punycode.
 */
export async function saveInstitutionDomain(body: InstitutionDomainChange & { domain: string }) {
	return parseInstitutionDomain(await apiRequest<unknown>(DOMAINS, { method: 'POST', json: body }));
}

/** Name or block of one row; the domain never changes. Unblocking clears the block's reason. */
export async function updateInstitutionDomain(id: string, body: InstitutionDomainChange) {
	return parseInstitutionDomain(
		await apiRequest<unknown>(`${DOMAINS}/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			json: body
		})
	);
}
