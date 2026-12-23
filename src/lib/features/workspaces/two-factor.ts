import type { WorkspaceMember } from '$lib/api/resources/workspaces';
import { TEAM_TWO_FACTOR_COPY as COPY } from './two-factor-copy';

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

/** The names a sentence can hold, and how many it leaves out. */
function namesUpTo(all: readonly string[], max: number): { names: string[]; others: number } {
	// "dan 1 lainnya" takes the room of the name it hides.
	const shown = all.length <= max + 1 ? all.length : max;
	return { names: all.slice(0, shown), others: all.length - shown };
}

/** "Tim A, Tim B, dan 4 lainnya". */
export function joinNames(all: readonly string[], max: number): string {
	const { names, others } = namesUpTo(all, max);
	return names.join(', ') + (others > 0 ? `, ${COPY.andOthers(others)}` : '');
}
