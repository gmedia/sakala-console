import type { WorkspaceMember } from '$lib/api/resources/workspaces';

/**
 * Who in the team has two-factor authentication on, from the member list as an owner reads it. Null
 * while this server does not offer it: the API then leaves `two_factor_enabled` out for everyone.
 */
export function teamCompliance(members: readonly WorkspaceMember[] | undefined) {
	const known = members?.filter((member) => member.user.two_factor_enabled !== undefined) ?? [];
	if (known.length === 0) return null;
	const missing = known.filter((member) => !member.user.two_factor_enabled);
	return { total: known.length, enabled: known.length - missing.length, missing };
}

/** The names a sentence can hold, and how many people it leaves out. */
export function namesUpTo(
	members: readonly WorkspaceMember[],
	max: number
): { names: string[]; others: number } {
	// "dan 1 lainnya" takes the room of the name it hides.
	const shown = members.length <= max + 1 ? members.length : max;
	return {
		names: members.slice(0, shown).map((member) => member.user.name),
		others: members.length - shown
	};
}
