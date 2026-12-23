import { useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import { usePrivateChannel } from '$lib/features/realtime/use-channel.svelte';
import { realtimeState } from '$lib/realtime/connection-state.svelte';

/**
 * `notification.created` on `users.{id}` refreshes the bell and both lists. Events sent while the
 * socket was down never arrive, so a reconnect refreshes too. The query cache stays the source of
 * what renders.
 */
export function useNotificationsLive(userId: () => number | null) {
	const client = useQueryClient();

	function refresh() {
		void client.invalidateQueries({ queryKey: queryKeys.notifications.all });
		// A notification is how the end of a deployment or a crash reaches the project list.
		void client.invalidateQueries({ queryKey: queryKeys.projects.lists });
	}

	/**
	 * Workspace news can change what the user may open, such as a team that now requires two-factor
	 * authentication, so the workspace list is read again too.
	 */
	function handleCreated(payload: unknown) {
		refresh();
		if ((payload as { category?: unknown } | null)?.category === 'workspace') {
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.list });
		}
	}

	usePrivateChannel(
		() => {
			const id = userId();
			return id === null ? null : `users.${id}`;
		},
		{ '.notification.created': handleCreated }
	);

	let wasConnected = false;
	$effect(() => {
		const connected = realtimeState.status === 'connected';
		if (connected && !wasConnected) refresh();
		wasConnected = connected;
	});
}
