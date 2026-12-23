const STORAGE_KEY = 'sakala_session_active';

let ended = false;
let accountDeleted = false;
let twoFactorDisabled = false;

function withStorage<T>(use: (storage: Storage) => T): T | undefined {
	try {
		return globalThis.localStorage ? use(globalThis.localStorage) : undefined;
	} catch {
		// Private mode can refuse storage. Then the notice only misses a session it cannot know about.
		return undefined;
	}
}

/** The browser had a session. Only then can a later 401 be called a session that ended. */
export function rememberSession(): void {
	withStorage((storage) => storage.setItem(STORAGE_KEY, '1'));
}

/** Logging out ends the session on purpose, so nothing needs explaining afterwards. */
export function forgetSession(): void {
	ended = false;
	withStorage((storage) => storage.removeItem(STORAGE_KEY));
}

/** Called on a 401. A first-time visitor had no session, so they are not told it ended. */
export function noteSessionEnded(): void {
	if (withStorage((storage) => storage.getItem(STORAGE_KEY))) ended = true;
	withStorage((storage) => storage.removeItem(STORAGE_KEY));
}

/** The API answers the same 401 either way, so both reasons are named and neither is claimed. */
export const SESSION_ENDED_NOTICE =
	'Sesi kamu berakhir, silakan masuk lagi. Ini juga terjadi setelah kata sandi atau keamanan akunmu diubah.';

/** True once per expiry: reloading the login page does not repeat the notice. */
export function consumeSessionEndedNotice(): boolean {
	const value = ended;
	ended = false;
	return value;
}

/** Said once on the login page, the only place left to say it. */
export function noteAccountDeleted(): void {
	accountDeleted = true;
}

export function consumeAccountDeletedNotice(): boolean {
	const value = accountDeleted;
	accountDeleted = false;
	return value;
}

/** Turning two-factor authentication off ends this session too; the login page says why. */
export function noteTwoFactorDisabled(): void {
	twoFactorDisabled = true;
}

export function consumeTwoFactorDisabledNotice(): boolean {
	const value = twoFactorDisabled;
	twoFactorDisabled = false;
	return value;
}
