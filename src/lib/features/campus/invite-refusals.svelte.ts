import { SvelteSet } from 'svelte/reactivity';
import { refusalEndsInvite } from './invite';

/**
 * Accounts the API refused in this visit, for example because the installation's campus quota is
 * full. No read says so beforehand, so the invitation learns it here, and a reload may invite again:
 * room can come back.
 */
const refused = new SvelteSet<number>();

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
