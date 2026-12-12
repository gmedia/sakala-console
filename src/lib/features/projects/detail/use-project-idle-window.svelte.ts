import type { WorkspaceSummary } from '$lib/api/resources/workspaces';
import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
import { limitsWorkspaceId } from '$lib/features/workspaces/presentation';
import { servesFiles } from '../serving';
import type { Project } from '../type';

/**
 * The idle window of the project's workspace, for the sleeping notice. Only read while the project
 * sleeps, and only for a workspace the user belongs to: an admin looking at someone else's personal
 * project would otherwise get their own personal limits. `undefined` until known.
 */
export function useProjectIdleWindow(
	project: () => {
		runtime_status: string;
		workspace?: WorkspaceSummary | null;
	} & Partial<Pick<Project, 'serving_mode'>>,
	isMember: () => boolean
) {
	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(project().workspace),
		// A static site served as files never sleeps, whatever a stale status says.
		() => ({
			enabled: isMember() && project().runtime_status === 'sleeping' && !servesFiles(project())
		})
	);

	return {
		get minutes(): number | undefined {
			return limitsQuery.data?.project_idle_sleep_minutes;
		}
	};
}
