import type { WorkspaceSummary } from '$lib/api/resources/workspaces';
import { createWorkspacesQuery } from '$lib/features/workspaces/queries';
import { projectSeatDeployClosedReason } from './lifecycle';

/**
 * Whether the project's class seat still takes deploys for the caller (`projectSeatDeployClosedReason`),
 * read from the caller's own workspace list (`WorkspaceResource.classroom`).
 */
export function useSeatDeployClosed(
	project: () => { workspace?: Pick<WorkspaceSummary, 'id' | 'type'> | null } | null | undefined
) {
	const workspacesQuery = createWorkspacesQuery();

	const reason = $derived(
		projectSeatDeployClosedReason(project()?.workspace, workspacesQuery.data ?? [])
	);

	return {
		/** One sentence for where the seat's notice is not on the page; null while deploys are open. */
		get reason(): string | null {
			return reason;
		},
		get closed(): boolean {
			return reason !== null;
		}
	};
}
