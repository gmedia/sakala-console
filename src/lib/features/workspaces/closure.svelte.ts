import { useQueryClient } from '@tanstack/svelte-query';
import { onDestroy } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { page } from '$app/state';
import { setWorkspaceClosedHandler } from '$lib/api/query-client';
import type { Workspace } from '$lib/api/resources/workspaces';
import { useActiveWorkspace } from './access.svelte';
import { forgetRefusals, knownWorkspaceId, pageOwner, takesPartIn } from './closure';
import { isWorkspaceOpen } from './presentation';

/** The workspace that is closed, with what the list knows about it, if it is in there. */
export type ClosedWorkspace = Pick<Workspace, 'id' | 'name'> & { membership: Workspace | null };

/**
 * Whether the page on screen belongs to a workspace that is closed to the user until they turn on
 * two-factor authentication (`you_comply`, or `403 WORKSPACE_TWO_FACTOR_REQUIRED` from any read).
 * `AppShell` calls this once and shows `WorkspaceClosedPage` in place of the page, so nothing of the
 * page stays mounted to poll, subscribe, or ask again.
 *
 * The workspace list is what decides. A refusal closes the workspace in that list
 * (`reportWorkspaceClosed`); here it only adds which workspace a project or class belongs to.
 */
export function useWorkspaceClosure() {
	const client = useQueryClient();
	const workspaces = useActiveWorkspace();
	const refused = new SvelteMap<string, Pick<Workspace, 'id' | 'name'>>();

	const owner = $derived(
		pageOwner({ routeId: page.route.id, params: page.params, search: page.url.searchParams })
	);
	const ownerId = $derived(owner && 'id' in owner ? owner.id : null);
	const refusal = $derived(ownerId ? refused.get(ownerId) : undefined);

	setWorkspaceClosedHandler((workspace, queryKey) => {
		// Reads of the sidebar are about another workspace; only the page's own say whose it is.
		if (ownerId && queryKey.includes(ownerId)) refused.set(ownerId, workspace);
	});
	onDestroy(() => setWorkspaceClosedHandler(null));

	const exempt = $derived(
		owner?.kind === 'classroom' && takesPartIn(workspaces.workspaces, owner.id)
	);

	const closed = $derived.by((): ClosedWorkspace | null => {
		if (!owner || exempt || !workspaces.isSettled) return null;
		const id =
			owner.kind === 'active'
				? workspaces.active?.id
				: owner.kind === 'workspace'
					? owner.id
					: (refusal?.id ?? knownWorkspaceId(client, owner));
		const membership = workspaces.workspaces.find((workspace) => workspace.id === id) ?? null;
		if (membership) {
			return isWorkspaceOpen(membership)
				? null
				: { id: membership.id, name: membership.name, membership };
		}
		return refusal ? { ...refusal, membership: null } : null;
	});

	// Before the page renders again, so it starts by loading instead of on the refusal it left with.
	let wasClosed = false;
	$effect.pre(() => {
		if (wasClosed && !closed) forgetRefusals(client);
		wasClosed = closed !== null;
	});

	return {
		get closed() {
			return closed;
		},
		/** Refused, but the list that says more is still on its way. */
		get isPending() {
			return refusal !== undefined && !exempt && !workspaces.isSettled;
		},
		/** Reads the list again; resolves to whether it could be read. */
		async check(): Promise<boolean> {
			const read = await workspaces.refetch();
			// Without a membership only the refusal said so, and asking the page again is how to know.
			if (read && ownerId && !closed?.membership) refused.delete(ownerId);
			return read;
		}
	};
}
