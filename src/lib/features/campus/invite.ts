import { ApiError, CAMPUS_ERROR_CODES, EMAIL_DELIVERY_UNAVAILABLE } from '$lib/api/errors';
import {
	CAMPUS_STATUS,
	type CampusVerificationStatus
} from '$lib/api/resources/institution-verification';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { Workspace } from '$lib/api/resources/workspaces';
import { campusVerificationEnabled, suggestedCampusEmail } from './presentation';

/**
 * The invitation to campus verification on the project list, for an account whose own email already
 * is a campus address. It only leads to the Kampus tab: a code is sent when the user asks for it
 * there, never from here.
 *
 * What the API does not say, so the invitation cannot know: whether it accepts this address (the
 * suffixes and blocked domains live on the server), whether the installation's quota is full, and
 * what the campus profile grants. The first uses the tab's own suggestion, the second is learned
 * from a refusal (`invite-refusals.svelte.ts`), and the third is why no number is promised.
 */

export const CAMPUS_INVITE_COPY = {
	title: 'Verifikasi email kampusmu',
	body: 'Email akunmu tampaknya email kampus. Verifikasi untuk memakai batas Kampus terverifikasi di workspace pribadimu.',
	open: 'Buka verifikasi',
	dismiss: 'Jangan tampilkan lagi'
} as const;

export type CampusInviteFacts = {
	accountEmail: string | undefined;
	workspace: Pick<Workspace, 'type'> | null;
	/** The personal workspace's limits, once read successfully. */
	limits: PilotLimits | undefined;
	dismissed: boolean;
	/** The API already refused this account for a reason that asking again does not change. */
	refused: boolean;
};

/**
 * Everything that can be ruled out before asking for the claim, so an account the invitation is not
 * for makes no extra request. Anything missing or unknown rules it out. Any limit profile does too:
 * an admin's wins over the campus one, and the campus one is already there.
 */
export function mayInviteToCampus(facts: CampusInviteFacts): boolean {
	return (
		!facts.dismissed &&
		!facts.refused &&
		facts.workspace?.type === 'personal' &&
		suggestedCampusEmail(facts.accountEmail) !== '' &&
		campusVerificationEnabled(facts.limits) &&
		facts.limits?.limit_profile === null
	);
}

/** No claim, waiting, in force, or ended, and nobody's profile on the personal workspace. */
export function hasNoCampusClaim(status: CampusVerificationStatus | undefined): boolean {
	return (
		status?.status === CAMPUS_STATUS.none &&
		status.pending === null &&
		status.profile_source === null &&
		!status.profile_applied
	);
}

/** Refusals about the server or the account, whatever address was typed. */
const ACCOUNT_REFUSALS: readonly string[] = [
	CAMPUS_ERROR_CODES.full,
	CAMPUS_ERROR_CODES.unavailable,
	CAMPUS_ERROR_CODES.accountUnverified,
	EMAIL_DELIVERY_UNAVAILABLE
];

/** Refusals about the typed address, which count only when it is the account's own. */
const ADDRESS_REFUSALS: readonly string[] = [
	CAMPUS_ERROR_CODES.notEligible,
	CAMPUS_ERROR_CODES.domainBlocked,
	CAMPUS_ERROR_CODES.revoked,
	CAMPUS_ERROR_CODES.taken
];

export function refusalEndsInvite(
	error: unknown,
	address: string,
	accountEmail: string | undefined
): boolean {
	if (!(error instanceof ApiError) || !error.code) return false;
	if (ACCOUNT_REFUSALS.includes(error.code)) return true;
	return (
		ADDRESS_REFUSALS.includes(error.code) &&
		address.trim().toLowerCase() === accountEmail?.trim().toLowerCase()
	);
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
