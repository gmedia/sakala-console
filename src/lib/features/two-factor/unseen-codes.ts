import { z } from 'zod';
import { wasUnanswered } from '$lib/api/errors';
import type { TwoFactorStatus } from '$lib/api/resources/two-factor';

/**
 * Remembers, for this tab, that recovery codes were asked for and have not been on screen. The
 * answer can get lost after the API did the work, and turning two-factor authentication on also
 * replaces the session: the person then has to sign in again and would see ten codes left, codes
 * they never saw. Holds the account's id and when its codes from before were made, never a code.
 */
const STORAGE_KEY = 'sakala_recovery_codes_unseen';

/** Whose recovery codes, and which set: `generatedAt` is `null` before the first. */
export type CodeSet = { userId: number | undefined; generatedAt: string | null };

const noteSchema = z.object({ userId: z.number(), generatedAt: z.string().nullable() });

function withStorage<T>(use: (storage: Storage) => T): T | undefined {
	try {
		return globalThis.sessionStorage ? use(globalThis.sessionStorage) : undefined;
	} catch {
		// Storage refused, or not what was written there: the notice is lost, the feature is not.
		return undefined;
	}
}

function readNote() {
	return withStorage((storage) =>
		noteSchema.parse(JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null'))
	);
}

/**
 * Whether the account now has codes that never were on screen. The set is compared with the one
 * from before the request, because a request without an answer may also never have arrived.
 */
export function hasUnseenCodes(
	userId: number | undefined,
	status: Pick<TwoFactorStatus, 'enabled' | 'recovery_codes_generated_at'> | undefined
): boolean {
	const note = readNote();
	return (
		note !== undefined &&
		note.userId === userId &&
		status?.enabled === true &&
		status.recovery_codes_generated_at !== note.generatedAt
	);
}

/** The codes are on screen. */
export function noteCodesSeen(): void {
	withStorage((storage) => storage.removeItem(STORAGE_KEY));
}

/**
 * Runs a request that answers recovery codes. The note goes again when the API refused, which made
 * no codes; after a lost answer it stays until codes are really shown, also when trying again is
 * refused, for example because the session ended meanwhile.
 */
export async function expectCodes(
	{ userId, generatedAt }: CodeSet,
	request: () => Promise<string[]>
): Promise<string[]> {
	const alreadyWaiting = userId !== undefined && readNote()?.userId === userId;
	if (userId !== undefined && !alreadyWaiting) {
		withStorage((storage) => storage.setItem(STORAGE_KEY, JSON.stringify({ userId, generatedAt })));
	}
	try {
		return await request();
	} catch (error) {
		if (!wasUnanswered(error) && !alreadyWaiting) noteCodesSeen();
		throw error;
	}
}
