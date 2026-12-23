import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	acceptWorkspaceInvitation,
	createWorkspace,
	declineWorkspaceInvitation,
	deleteWorkspace,
	inviteToWorkspace,
	leaveWorkspace,
	removeWorkspaceMember,
	renameWorkspace,
	revokeWorkspaceInvitation,
	setTwoFactorRequirement,
	updateWorkspaceMemberRole,
	type Workspace,
	type WorkspaceRole
} from '$lib/api/resources/workspaces';
import { forgetWorkspace } from './forget';
import { describeInviteError, inviteEach } from './invite-addresses';
import { workspaceErrorMessage } from './presentation';

/*
 * A membership change can move projects in or out of view and change what the caller may do,
 * so those mutations refresh the workspace list, the project lists, and the limits together.
 */
/** The new workspace goes into the list at once, so selecting it does not fall back first. */
function addToList(client: ReturnType<typeof useQueryClient>, workspace: Workspace) {
	client.setQueryData<Workspace[]>(queryKeys.workspaces.list, (current) =>
		current && !current.some((item) => item.id === workspace.id) ? [...current, workspace] : current
	);
}

function invalidateMembership(client: ReturnType<typeof useQueryClient>) {
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.all });
	void client.invalidateQueries({ queryKey: queryKeys.projects.all });
	void client.invalidateQueries({ queryKey: queryKeys.pilotLimits });
}

export function createCreateWorkspaceMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (name: string) => createWorkspace(name),
		onSuccess: (workspace) => {
			addToList(client, workspace);
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.list });
		}
	}));
}

export function createRenameWorkspaceMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, name }: { workspaceId: string; name: string }) =>
			renameWorkspace(workspaceId, name),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.list });
			// Project cards and headers carry the workspace name.
			void client.invalidateQueries({ queryKey: queryKeys.projects.all });
		}
	}));
}

/** Refused or not, who has it on and what this server offers may have changed since the page was read. */
export function createSetTwoFactorRequirementMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (required: boolean) => setTwoFactorRequirement(workspaceId(), required),
		onSuccess: (workspace) => {
			client.setQueryData<Workspace[]>(queryKeys.workspaces.list, (list) =>
				list?.map((item) => (item.id === workspace.id ? workspace : item))
			);
		},
		onSettled: () => {
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.list });
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.members(workspaceId()) });
		}
	}));
}

export function createDeleteWorkspaceMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (workspaceId: string) => deleteWorkspace(workspaceId),
		// Refreshing the workspace's own reads would only ask the API about a team that is gone.
		onSuccess: (_result, workspaceId) => {
			forgetWorkspace(client, workspaceId);
		}
	}));
}

/**
 * `goAway` leaves the page first: it still shows the workspace, and would say "not found" or ask about
 * it once the workspace is forgotten.
 */
export function createLeaveWorkspaceMutation(goAway: () => Promise<void>) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (workspaceId: string) => leaveWorkspace(workspaceId),
		onSuccess: async (_result, workspaceId) => {
			try {
				await goAway();
			} finally {
				forgetWorkspace(client, workspaceId);
			}
		}
	}));
}

export function createInviteMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (payload: { email: string; role: WorkspaceRole }) =>
			inviteToWorkspace(workspaceId(), payload),
		onSuccess: () =>
			client.invalidateQueries({ queryKey: queryKeys.workspaces.invitations(workspaceId()) })
	}));
}

/**
 * Invites several addresses with one role, one request each, as the API takes them. It resolves
 * with what happened to each address instead of failing on the first refusal, and refreshes the
 * pending list once at the end rather than after every address.
 */
export function createInviteManyMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			emails,
			role,
			onProgress
		}: {
			emails: readonly string[];
			role: WorkspaceRole;
			onProgress?: (done: number) => void;
		}) =>
			inviteEach(
				emails,
				role,
				(payload) => inviteToWorkspace(workspaceId(), payload),
				(error) =>
					describeInviteError(error, (other) =>
						workspaceErrorMessage(other, 'Undangan belum terkirim.')
					),
				onProgress
			),
		onSettled: () =>
			client.invalidateQueries({ queryKey: queryKeys.workspaces.invitations(workspaceId()) })
	}));
}

export function createRevokeInvitationMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (invitationId: string) => revokeWorkspaceInvitation(workspaceId(), invitationId),
		onSettled: () =>
			client.invalidateQueries({ queryKey: queryKeys.workspaces.invitations(workspaceId()) })
	}));
}

export function createChangeRoleMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ memberId, role }: { memberId: string; role: WorkspaceRole }) =>
			updateWorkspaceMemberRole(workspaceId(), memberId, role),
		// The caller may have changed their own role.
		onSettled: () => invalidateMembership(client)
	}));
}

export function createRemoveMemberMutation(workspaceId: () => string) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (memberId: string) => removeWorkspaceMember(workspaceId(), memberId),
		onSettled: () => invalidateMembership(client)
	}));
}

export function createAcceptInvitationMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ invitationId, token }: { invitationId: string; token?: string }) =>
			acceptWorkspaceInvitation(invitationId, token),
		onSuccess: (workspace) => {
			addToList(client, workspace);
			invalidateMembership(client);
		},
		// A used, revoked, or expired invitation drops out of the list either way.
		onError: () => client.invalidateQueries({ queryKey: queryKeys.workspaces.myInvitations })
	}));
}

export function createDeclineInvitationMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ invitationId, token }: { invitationId: string; token?: string }) =>
			declineWorkspaceInvitation(invitationId, token),
		onSettled: () => client.invalidateQueries({ queryKey: queryKeys.workspaces.myInvitations })
	}));
}
