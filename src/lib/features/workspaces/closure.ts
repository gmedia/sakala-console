import type { QueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import type { Classroom } from '$lib/api/resources/classrooms';
import type { Project } from '$lib/api/resources/projects';
import { parseWorkspaceTwoFactorRefusal, type Workspace } from '$lib/api/resources/workspaces';
import { WIZARD_PROJECT_PARAM } from '$lib/features/projects/wizard-params';
import { isWorkspaceOpen } from './presentation';
import { refusedPages } from './refused-pages.svelte';

/**
 * Which workspace a page of the Console belongs to. A project or class carries only its own ID in the
 * address, so its workspace comes from what was read about it, or from the refusal.
 */
export type PageOwner =
	| { kind: 'active' }
	| { kind: 'workspace'; id: string }
	| { kind: 'project' | 'classroom'; id: string }
	| null;

type PageAddress = {
	routeId: string | null;
	params: Partial<Record<string, string>>;
	search: URLSearchParams;
};

/** Databases, buckets, and Valkeys name their workspace in the link; all three use this parameter. */
const RESOURCE_WORKSPACE_PARAM = 'workspace';
const RESOURCE_ROUTE = /^\/\(app\)\/(databases|buckets|valkeys)(\/|$)/;

/** Null for pages outside any workspace, such as the settings, notifications, and invitations. */
export function pageOwner({ routeId, params, search }: PageAddress): PageOwner {
	if (!routeId) return null;
	if (routeId.startsWith('/(app)/workspaces/') && params.workspaceId) {
		return { kind: 'workspace', id: params.workspaceId };
	}
	if (routeId.startsWith('/(app)/projects')) {
		// The wizard keeps the project it created in the address.
		const id = params.id ?? search.get(WIZARD_PROJECT_PARAM);
		return id ? { kind: 'project', id } : { kind: 'active' };
	}
	if (routeId.startsWith('/(app)/kelas')) {
		return params.classroomId ? { kind: 'classroom', id: params.classroomId } : { kind: 'active' };
	}
	if (RESOURCE_ROUTE.test(routeId)) {
		const id = search.get(RESOURCE_WORKSPACE_PARAM);
		return id ? { kind: 'workspace', id } : { kind: 'active' };
	}
	return null;
}

/** The workspace of a project or class that was read before, so its page never shows up first. */
export function knownWorkspaceId(client: QueryClient, owner: PageOwner): string | null {
	if (owner?.kind === 'project') {
		const project = client.getQueryData<Project>(queryKeys.projects.detail(owner.id));
		return project?.workspace?.id ?? null;
	}
	if (owner?.kind === 'classroom') {
		const classroom = client.getQueryData<Classroom>(queryKeys.classrooms.detail(owner.id));
		return classroom?.host_workspace_id ?? null;
	}
	return null;
}

/** The class pages a participant uses; the rest are for the class's staff. */
const PARTICIPANT_ROUTES = new Set([
	'/(app)/kelas/[classroomId]',
	'/(app)/kelas/[classroomId]/penugasan',
	'/(app)/kelas/[classroomId]/penugasan/[assignmentId]'
]);

export function isParticipantRoute(routeId: string | null): boolean {
	return routeId !== null && PARTICIPANT_ROUTES.has(routeId);
}

/** A participant's class page works from their own seat, whatever the team that hosts the class asks. */
export function takesPartIn(workspaces: readonly Workspace[], classroomId: string): boolean {
	return workspaces.some(
		(workspace) =>
			workspace.type === 'class_seat' &&
			workspace.role === 'owner' &&
			workspace.classroom?.id === classroomId &&
			isWorkspaceOpen(workspace)
	);
}

/** Every read a closed workspace refused starts over, so no page opens on its old error. */
export function forgetRefusals(client: QueryClient): void {
	void client.resetQueries({
		predicate: (query) => parseWorkspaceTwoFactorRefusal(query.state.error) !== null
	});
}

/**
 * The account just turned two-factor authentication on, which opens every workspace that waited for
 * it. The list says so at once: the page someone returns to must not show the closed state again.
 */
export function openWorkspacesAfterEnrolment(client: QueryClient): void {
	refusedPages.clear();
	client.setQueryData<Workspace[]>(queryKeys.workspaces.list, (list) =>
		list?.map((workspace) => ({ ...workspace, you_comply: true }))
	);
	forgetRefusals(client);
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.all });
	void client.invalidateQueries({ queryKey: queryKeys.apiTokens });
	// Lists that span workspaces left this one out.
	void client.invalidateQueries({ queryKey: queryKeys.projects.all });
}
