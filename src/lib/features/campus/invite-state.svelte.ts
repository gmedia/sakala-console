import { SvelteSet } from 'svelte/reactivity';
import { browserPromptStorage } from '$lib/features/onboarding/source-prompt';
import { dismissCampusInvite, isCampusInviteDismissed, refusalEndsInvite } from './invite';

/** What this visit learned about the invitation, per account and gone after a reload. */

/**
 * Accounts the API refused, for example because the installation's campus quota is full. No read says
 * so beforehand, so the invitation learns it here, and a reload may invite again: room can come back.
 */
const refused = new SvelteSet<number>();

/** Accounts that dismissed it, so it stays away until a reload even where storage refuses. */
const dismissed = new SvelteSet<number>();

export function noteCampusRefusal(
	user: { id: number; email: string } | undefined,
	address: string,
	error: unknown
): void {
	if (user && refusalEndsInvite(error, address, user.email)) refused.add(user.id);
}

export function wasRefusedCampus(userId: number | undefined): boolean {
	return userId !== undefined && refused.has(userId);
}

export function dismissCampusInviteFor(userId: number): void {
	dismissCampusInvite(browserPromptStorage(), userId);
	dismissed.add(userId);
}

export function hasDismissedCampusInvite(userId: number | undefined): boolean {
	if (userId === undefined) return false;
	return dismissed.has(userId) || isCampusInviteDismissed(browserPromptStorage(), userId);
}
