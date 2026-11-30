import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	acceptClassroomInvite,
	createClassroom,
	createClassroomJoinLink,
	deleteClassroom,
	revokeClassroomJoinLink,
	type Classroom,
	type ClassroomJoinLink,
	type ClassroomPayload
} from '$lib/api/resources/classrooms';
import { listWorkspaces } from '$lib/api/resources/workspaces';

type Client = ReturnType<typeof useQueryClient>;

/** A class change moves the host's class count, which pilot-limits reports. */
function refreshHost(client: Client, workspaceId: string) {
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.classrooms(workspaceId) });
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.limits(workspaceId) });
}

export function createCreateClassroomMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, payload }: { workspaceId: string; payload: ClassroomPayload }) =>
			createClassroom(workspaceId, payload),
		onSuccess: (classroom: Classroom) => {
			client.setQueryData(queryKeys.classrooms.detail(classroom.id), classroom);
			refreshHost(client, classroom.host_workspace_id);
		}
	}));
}

export function createDeleteClassroomMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (classroom: Pick<Classroom, 'id' | 'host_workspace_id'>) =>
			deleteClassroom(classroom.id),
		onSuccess: (_result, classroom) => {
			client.removeQueries({ queryKey: queryKeys.classrooms.detail(classroom.id) });
			refreshHost(client, classroom.host_workspace_id);
		}
	}));
}

/** The class shows the link's expiry, so it is read again after the link changes. */
function afterLinkChange(client: Client, classroomId: string, workspaceId: string) {
	void client.invalidateQueries({
		queryKey: queryKeys.classrooms.detail(classroomId),
		exact: true
	});
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.classrooms(workspaceId) });
}

/** Makes a link, or replaces the one there: the old token stops working at once. */
export function createCreateJoinLinkMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (classroom: Pick<Classroom, 'id' | 'host_workspace_id'>) =>
			createClassroomJoinLink(classroom.id),
		onSuccess: (link: ClassroomJoinLink, classroom) => {
			client.setQueryData(queryKeys.classrooms.joinLink(classroom.id), link);
			afterLinkChange(client, classroom.id, classroom.host_workspace_id);
		}
	}));
}

export function createRevokeJoinLinkMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (classroom: Pick<Classroom, 'id' | 'host_workspace_id'>) =>
			revokeClassroomJoinLink(classroom.id),
		onSuccess: (_result, classroom) => {
			client.removeQueries({ queryKey: queryKeys.classrooms.joinLink(classroom.id) });
			afterLinkChange(client, classroom.id, classroom.host_workspace_id);
		}
	}));
}

/**
 * Joins, then reads the workspace list again before resolving, so the new class seat is there when
 * the page selects it.
 */
export function createJoinClassroomMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: async ({
			token,
			studentNumber
		}: {
			token: string;
			studentNumber: string | null;
		}) => {
			const enrollment = await acceptClassroomInvite(token, studentNumber);
			await client.fetchQuery({
				queryKey: queryKeys.workspaces.list,
				queryFn: listWorkspaces,
				staleTime: 0
			});
			void client.invalidateQueries({ queryKey: queryKeys.pilotLimits });
			void client.invalidateQueries({ queryKey: queryKeys.projects.all });
			return enrollment;
		},
		// The join page explains every refusal itself.
		meta: { handlesUnauthenticated: true }
	}));
}
