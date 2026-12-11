import type { WorkspaceSummary } from '$lib/api/resources/workspaces';
import { createWorkspacesQuery } from '$lib/features/workspaces/queries';
import { seatDeployClosedReason } from './lifecycle';

/**
 * Whether the project's class seat still takes deploys, read from the caller's own workspace list
 * (`WorkspaceResource.classroom`). Anyone who does not hold the seat, such as a site admin, gets
 * null and meets the API's refusal instead.
 */
export function useSeatDeployClosed(
	project: () => { workspace?: Pick<WorkspaceSummary, 'id' | 'type'> | null } | null | undefined
) {
	const workspacesQuery = createWorkspacesQuery();

	const reason = $derived.by(() => {
		const workspace = project()?.workspace;
		if (workspace?.type !== 'class_seat') return null;
		const seat = workspacesQuery.data?.find((item) => item.id === workspace.id);
		return seatDeployClosedReason(seat?.classroom ?? null);
	});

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
