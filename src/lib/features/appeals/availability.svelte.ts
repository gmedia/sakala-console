import type { ProjectAppeal } from '$lib/api/resources/appeals';
import type { Project } from '$lib/features/projects/type';
import { useProjectAccess } from '$lib/features/workspaces/access.svelte';
import { limitsWorkspaceId } from '$lib/features/workspaces/presentation';
import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
import { appealsEnabled, isAppealUnavailable, liftedNews, mayBeJustLifted } from './presentation';
import { createProjectAppealsQuery } from './queries';

/**
 * What the project page offers about a suspension. `email`: what it always offered, for a server
 * without appeals, a suspension without a record, and until the limits arrive. `viewer`: someone
 * else has to ask. `appeal`: the appeal card.
 */
export type SuspensionHelp = 'email' | 'viewer' | 'appeal';

export function useProjectAppeals(project: () => Project) {
	const access = useProjectAccess(project);
	const suspended = $derived(project().status === 'suspended');
	const lifted = $derived(mayBeJustLifted(project()));
	// Shared with the rest of the page through the query cache.
	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(project().workspace),
		() => ({ enabled: suspended || lifted })
	);
	const enabled = $derived(appealsEnabled(limitsQuery.data));
	const query = createProjectAppealsQuery(
		() => project().id,
		() => enabled && !access.readOnly && (suspended || lifted)
	);

	const help = $derived.by((): SuspensionHelp => {
		// A suspension from before the server kept records of them cannot be appealed.
		if (!enabled || !project().suspension?.suspended_at) return 'email';
		if (access.readOnly) return access.role === 'viewer' ? 'viewer' : 'email';
		return isAppealUnavailable(query.error) && !query.data ? 'email' : 'appeal';
	});

	return {
		get help(): SuspensionHelp {
			return help;
		},
		get query() {
			return query;
		},
		/** From the same limits the API checks a message against. */
		get maxLength(): number {
			return limitsQuery.data?.abuse_reports?.max_appeal_length ?? 0;
		},
		/** A suspension an admin just lifted after an appeal, with what they wrote. */
		get lifted(): ProjectAppeal | null {
			return enabled && query.data ? liftedNews(query.data, project()) : null;
		}
	};
}
