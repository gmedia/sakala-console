import { ApiError, wasUnanswered } from '$lib/api/errors';

/**
 * Remembers, for this tab, that recovery codes were asked for and have not been on screen. The
 * answer can get lost after the API did the work, and turning two-factor authentication on also
 * replaces the session: the person then has to sign in again and would see ten codes left, codes
 * they never saw. Holds the account's id, never a code.
 */
const STORAGE_KEY = 'sakala_recovery_codes_unseen';

function withStorage<T>(use: (storage: Storage) => T): T | undefined {
	try {
		return globalThis.sessionStorage ? use(globalThis.sessionStorage) : undefined;
	} catch {
		// Storage refused: the notice is lost, the feature is not.
		return undefined;
	}
}

export function hasUnseenCodes(userId: number | undefined): boolean {
	return (
		userId !== undefined &&
		withStorage((storage) => storage.getItem(STORAGE_KEY)) === String(userId)
	);
}

/** The codes are on screen. */
export function noteCodesSeen(): void {
	withStorage((storage) => storage.removeItem(STORAGE_KEY));
}

/**
 * Runs a request that answers recovery codes. The note goes again only when the API plainly refused;
 * after a lost answer or an ended session it stays until codes are really shown.
 */
export async function expectCodes(
	userId: number | undefined,
	request: () => Promise<string[]>
): Promise<string[]> {
	const alreadyUnseen = hasUnseenCodes(userId);
	if (userId !== undefined) withStorage((storage) => storage.setItem(STORAGE_KEY, String(userId)));
	try {
		return await request();
	} catch (error) {
		const refused =
			!wasUnanswered(error) && !(error instanceof ApiError && error.isUnauthenticated);
		if (refused && !alreadyUnseen) noteCodesSeen();
		throw error;
	}
}
