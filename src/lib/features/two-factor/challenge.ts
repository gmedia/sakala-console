import type { QueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import type { TwoFactorChallenge } from '$lib/api/resources/two-factor';
import { isValidInternalPath } from '$lib/features/auth/utils/oauth';

export const CHALLENGE_PAGE_PATH = '/login/verifikasi';
const RETURN_URL_KEY = 'return_url';

/** A login that waits for its code, with the moment it ends on this browser's clock. */
export type PendingChallenge = Pick<TwoFactorChallenge, 'methods' | 'via'> & { expiresAt: number };

export function toPendingChallenge(
	{ methods, via, expires_in }: TwoFactorChallenge,
	now = Date.now()
): PendingChallenge {
	return { methods, via, expiresAt: now + expires_in * 1_000 };
}

/** The login form already has the answer, so the next page starts with it instead of asking again. */
export function seedTwoFactorChallenge(client: QueryClient, challenge: TwoFactorChallenge): void {
	client.setQueryData(queryKeys.auth.twoFactorChallenge, toPendingChallenge(challenge));
}

function withReturnTo(path: string, returnTo: string | null): string {
	return isValidInternalPath(returnTo)
		? `${path}?returnTo=${encodeURIComponent(returnTo as string)}`
		: path;
}

/** Where the login form goes on, keeping the page the person wanted. */
export function challengePath(returnTo: string | null): string {
	return withReturnTo(CHALLENGE_PAGE_PATH, returnTo);
}

/**
 * Back to the login page. A provider login keeps the wanted page in `localStorage`
 * (`utils/oauth.ts`) instead of the address, so it moves into the address here.
 */
export function loginAgainPath(returnTo: string | null): string {
	return withReturnTo('/login', returnTo ?? readReturnUrl());
}

export function forgetReturnUrl(): void {
	try {
		localStorage.removeItem(RETURN_URL_KEY);
	} catch {
		// Storage refused: then nothing was kept there either.
	}
}

function readReturnUrl(): string | null {
	try {
		return localStorage.getItem(RETURN_URL_KEY);
	} catch {
		return null;
	}
}

/**
 * The page a finished login opens. A provider's own landing page goes on to the wanted page, as it
 * does for an account without a second factor.
 */
export function afterChallengePath(via: string, returnTo: string | null): string {
	if (via === 'github') return '/auth/github/callback';
	if (via === 'google') return '/dashboard';
	return isValidInternalPath(returnTo) ? (returnTo as string) : '/projects';
}
