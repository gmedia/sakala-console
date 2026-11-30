/*
 * The class link someone opened before signing in. Signing in leaves the Console (GitHub, Google)
 * and its return path travels through the API's OAuth redirect and `localStorage`, so the token is
 * kept out of that path: it waits here, in this tab's `sessionStorage`, and the return path is the
 * bare `/kelas/gabung`, which picks it up and removes it.
 */

export type PendingStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'sakala.pending-class-link';
/** API rule for a token in the path: letters, digits, `-` and `_`, at most 128. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Where a sign-in started from a class link comes back to. */
export const RESUME_PATH = '/kelas/gabung';

export function isClassLinkToken(value: string | null | undefined): value is string {
	return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

function sessionStore(): PendingStorage | null {
	try {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage;
	} catch {
		return null;
	}
}

export function rememberClassLink(
	token: string,
	storage: PendingStorage | null = sessionStore()
): void {
	if (!isClassLinkToken(token)) return;
	try {
		storage?.setItem(KEY, token);
	} catch {
		// Without storage the person opens the link again after signing in.
	}
}

/** Reads the waiting token once: it is removed whether or not it is still valid. */
export function takeClassLink(storage: PendingStorage | null = sessionStore()): string | null {
	try {
		const token = storage?.getItem(KEY) ?? null;
		storage?.removeItem(KEY);
		return isClassLinkToken(token) ? token : null;
	} catch {
		return null;
	}
}
