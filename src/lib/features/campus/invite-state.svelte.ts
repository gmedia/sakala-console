import { SvelteSet } from 'svelte/reactivity';
import { browserPromptStorage } from '$lib/features/onboarding/source-prompt';
import { dismissCampusInvite, isCampusInviteDismissed } from './invite';

/** Accounts that dismissed it, so it stays away until a reload even where storage refuses. */
const dismissed = new SvelteSet<number>();

export function dismissCampusInviteFor(userId: number): void {
	dismissCampusInvite(browserPromptStorage(), userId);
	dismissed.add(userId);
}

export function hasDismissedCampusInvite(userId: number): boolean {
	return dismissed.has(userId) || isCampusInviteDismissed(browserPromptStorage(), userId);
}
