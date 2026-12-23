import { API_TOKEN_CREATED_NOTIFICATION_TITLE } from '$lib/features/api-tokens/copy';
import type { Notification } from '$lib/api/resources/notifications';

/** The Token API tab; the same address sakala-api's token email links to. */
const API_TOKEN_SETTINGS_PATH = '/settings?tab=api-tokens';

/**
 * Where a notification leads. Account notifications have no page of their own, except the notice
 * of a new API token, which asks to revoke it if it was not you: it opens the Token API tab. An uptime
 * notification opens the project's Metrik tab, where the uptime card is. A workspace
 * notification opens its invitation, or else its team; older invitation notices carry neither ID,
 * so they open the list of invitations. A quota notice opens the workspace's Pemakaian page.
 */
export function notificationHref(
	notification: Pick<Notification, 'project_id' | 'deployment_id'> &
		Partial<Pick<Notification, 'category' | 'title' | 'invitation_id' | 'workspace_id'>>
): string | null {
	const { project_id: projectId, deployment_id: deploymentId } = notification;
	if (
		notification.category === 'account_security' &&
		notification.title === API_TOKEN_CREATED_NOTIFICATION_TITLE
	) {
		return API_TOKEN_SETTINGS_PATH;
	}
	if (notification.category === 'workspace' && !projectId) {
		if (notification.invitation_id) {
			return `/workspace-invitations/${encodeURIComponent(notification.invitation_id)}`;
		}
		if (notification.workspace_id) {
			return `/workspaces/${encodeURIComponent(notification.workspace_id)}`;
		}
		return '/workspace-invitations';
	}
	// A quota notice is about the limits on the Pemakaian page, for a personal workspace too.
	if (notification.category === 'quota' && notification.workspace_id) {
		return `/workspaces/${encodeURIComponent(notification.workspace_id)}/usage`;
	}
	// An uptime notice is about the running app, not one deployment: its card is on Metrik.
	if (notification.category === 'project_uptime' && projectId) {
		return `/projects/${projectId}/monitoring`;
	}
	if (projectId && deploymentId) return `/projects/${projectId}/deployments/${deploymentId}`;
	if (projectId) return `/projects/${projectId}`;
	return null;
}
