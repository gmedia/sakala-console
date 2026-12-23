import { resolveRoute } from '$app/paths';

/** Where a workspace's members see what it uses, metered days included. */
export function workspaceUsageHref(workspaceId: string): string {
	return resolveRoute('/(app)/workspaces/[workspaceId]/usage', { workspaceId });
}

export function adminWorkspaceUsageHref(workspaceId: string): string {
	return resolveRoute('/(admin)/admin/workspaces/[id]/usage', { id: workspaceId });
}
