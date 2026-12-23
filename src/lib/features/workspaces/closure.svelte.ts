import { useQueryClient } from '@tanstack/svelte-query';
import { onDestroy } from 'svelte';
import { page } from '$app/state';
import { setWorkspaceClosedHandler } from '$lib/api/query-client';
import type { Workspace } from '$lib/api/resources/workspaces';
import { useActiveWorkspace } from './access.svelte';
import {
	forgetRefusals,
	isParticipantRoute,
	knownWorkspaceId,
	pageOwner,
	takesPartIn
} from './closure';
import { isWorkspaceOpen } from './presentation';
import { refusedPages } from './refused-pages.svelte';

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
	// Workspaces a page was closed by while the list had them. One that is gone from the list since was
	// left, so its old refusal says nothing any more. Plain: only a changed list makes it matter.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const listed = new Set<string>();

	const owner = $derived(
		pageOwner({ routeId: page.route.id, params: page.params, search: page.url.searchParams })
	);
	const ownerId = $derived(owner && 'id' in owner ? owner.id : null);
	const refusal = $derived(ownerId ? refusedPages.get(ownerId) : undefined);

	setWorkspaceClosedHandler((workspace, queryKey) => {
		// Reads of the sidebar are about another workspace; only the page's own say whose it is.
		if (ownerId && queryKey.includes(ownerId)) refusedPages.set(ownerId, workspace);
	});
	onDestroy(() => {
		setWorkspaceClosedHandler(null);
		refusedPages.clear();
	});

	const exempt = $derived(
		owner?.kind === 'classroom' &&
			isParticipantRoute(page.route.id) &&
			takesPartIn(workspaces.workspaces, owner.id)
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
			listed.add(membership.id);
			return isWorkspaceOpen(membership)
				? null
				: { id: membership.id, name: membership.name, membership };
		}
		return refusal && !listed.has(refusal.id) ? { ...refusal, membership: null } : null;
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
			if (read && ownerId && !closed?.membership) refusedPages.delete(ownerId);
			return read;
		}
	};
}
