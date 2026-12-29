import {
	CAMPUS_STATUS,
	type CampusEmailOffer,
	type CampusVerificationStatus
} from '$lib/api/resources/institution-verification';
import { formatMegabytes } from '$lib/utils/bytes';

/**
 * The invitation to campus verification on the project list, for an account whose own login email
 * the API says it would accept (`account_email_offer`). Whether that holds, and what it gives, is
 * the API's to say; nothing here looks at the address. It only leads to the Kampus tab: a code is
 * sent when the user asks for it there, never from here.
 */

/** A size that stays on one line: at 320 px the title wraps, and not between `256` and `MB`. */
const unbroken = (megabytes: number) => formatMegabytes(megabytes).replace(' ', '\u00a0');

export const CAMPUS_INVITE_COPY = {
	/** `Dapatkan 1 database 256 MB`: what the API offers, never a number of our own. */
	title: ({ max_databases, max_database_storage_mb }: CampusEmailOffer) =>
		max_databases === 1
			? `Dapatkan 1 database ${unbroken(max_database_storage_mb)}`
			: `Dapatkan ${max_databases} database, total ${unbroken(max_database_storage_mb)}`,
	body: 'Verifikasi email kampusmu untuk memakainya di workspace pribadimu.',
	open: 'Buka verifikasi',
	dismiss: 'Jangan tampilkan lagi'
} as const;

/**
 * The offer to show, or null. The API keeps offering after a claim ended or while a code waits, so
 * someone who already found the Kampus tab is left alone here. An API without the field, or an
 * answer that is not there, offers nothing.
 */
export function campusInviteOffer(
	status: CampusVerificationStatus | undefined
): CampusEmailOffer | null {
	if (status?.status !== CAMPUS_STATUS.none || status.pending !== null) return null;
	return status.account_email_offer ?? null;
}

type InviteStorage = Pick<Storage, 'getItem' | 'setItem'>;

const DISMISSED_VALUE = '1';

/** Per user, on this browser only: the API has no field for a dismissed invitation. */
export function campusInviteDismissedKey(userId: number): string {
	return `campus_invite_dismissed:${userId}`;
}

export function isCampusInviteDismissed(storage: InviteStorage | null, userId: number): boolean {
	try {
		return storage?.getItem(campusInviteDismissedKey(userId)) === DISMISSED_VALUE;
	} catch {
		return false;
	}
}

export function dismissCampusInvite(storage: InviteStorage | null, userId: number): void {
	try {
		storage?.setItem(campusInviteDismissedKey(userId), DISMISSED_VALUE);
	} catch {
		// Storage can be full or blocked; the invitation then comes back after a reload.
	}
}
