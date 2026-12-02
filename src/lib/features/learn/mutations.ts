import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	acceptClassroomInvite,
	createClassroom,
	createClassroomJoinLink,
	deleteClassroom,
	endClassroom,
	revokeClassroomJoinLink,
	updateClassroom,
	type ClassroomUpdate,
	type Classroom,
	type ClassroomJoinLink,
	type ClassroomPayload
} from '$lib/api/resources/classrooms';
import {
	addClassroomStaff,
	changeClassroomStaffRole,
	importClassroomRoster,
	previewClassroomRoster,
	removeClassroomParticipant,
	removeClassroomStaff,
	resendClassroomInvitation,
	revokeClassroomInvitation,
	type ClassroomParticipant,
	type ClassroomStaff,
	type ClassroomStaffRole,
	type RosterImport
} from '$lib/api/resources/classroom-roster';
import { listWorkspaces } from '$lib/api/resources/workspaces';
import {
	answerClassroomSurvey,
	type ClassroomSurvey,
	type ClassroomSurveyAnswer
} from '$lib/api/resources/classroom-pilot';
import { moveProjectToPersonal } from '$lib/features/projects/api';
import { projectKeys } from '$lib/features/projects/queries';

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

/** The roster and the class's counts (participants, invitations) move together. */
function afterRosterChange(client: Client, classroomId: string) {
	void client.invalidateQueries({ queryKey: queryKeys.classrooms.participantsAll(classroomId) });
	void client.invalidateQueries({
		queryKey: queryKeys.classrooms.detail(classroomId),
		exact: true
	});
	void client.invalidateQueries({ queryKey: ['workspaces', 'classrooms'] });
}

type StaffTarget = { classroomId: string };

export function createAddStaffMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			classroomId,
			userId,
			role
		}: StaffTarget & { userId: number; role: ClassroomStaffRole }) =>
			addClassroomStaff(classroomId, userId, role),
		onSuccess: (_staff: ClassroomStaff, { classroomId }) => {
			void client.invalidateQueries({ queryKey: queryKeys.classrooms.staff(classroomId) });
		}
	}));
}

export function createChangeStaffRoleMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			classroomId,
			staffId,
			role
		}: StaffTarget & { staffId: string; role: ClassroomStaffRole }) =>
			changeClassroomStaffRole(classroomId, staffId, role),
		// Changing one's own role changes what the class page offers, so the class is read again.
		onSuccess: (_staff: ClassroomStaff, { classroomId }) => {
			void client.invalidateQueries({ queryKey: queryKeys.classrooms.detail(classroomId) });
		}
	}));
}

export function createRemoveStaffMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, staffId }: StaffTarget & { staffId: string }) =>
			removeClassroomStaff(classroomId, staffId),
		onSuccess: (_result, { classroomId }) => {
			void client.invalidateQueries({ queryKey: queryKeys.classrooms.staff(classroomId) });
		}
	}));
}

/** Reads the file and changes nothing, so it leaves every cache alone. */
export function createPreviewRosterMutation() {
	return createMutation(() => ({
		mutationFn: ({ classroomId, file }: StaffTarget & { file: File }) =>
			previewClassroomRoster(classroomId, file)
	}));
}

export function createImportRosterMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, file }: StaffTarget & { file: File }) =>
			importClassroomRoster(classroomId, file),
		onSuccess: (_result: RosterImport, { classroomId }) => afterRosterChange(client, classroomId)
	}));
}

export function createResendInvitationMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, invitationId }: StaffTarget & { invitationId: string }) =>
			resendClassroomInvitation(classroomId, invitationId),
		onSuccess: (_row: ClassroomParticipant, { classroomId }) =>
			afterRosterChange(client, classroomId)
	}));
}

export function createRevokeInvitationMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, invitationId }: StaffTarget & { invitationId: string }) =>
			revokeClassroomInvitation(classroomId, invitationId),
		onSuccess: (_result, { classroomId }) => afterRosterChange(client, classroomId)
	}));
}

/**
 * A class that ended or opened again changes its status, its dates, and what the host's list shows,
 * and the survey opens or closes with it.
 */
function afterClassroomChange(client: Client, classroom: Classroom) {
	client.setQueryData(queryKeys.classrooms.detail(classroom.id), classroom);
	void client.invalidateQueries({
		queryKey: queryKeys.workspaces.classrooms(classroom.host_workspace_id)
	});
	void client.invalidateQueries({ queryKey: queryKeys.classrooms.survey(classroom.id) });
	void client.invalidateQueries({ queryKey: queryKeys.classrooms.participantsAll(classroom.id) });
}

/** A new end date (extends, or opens an ended class again) or archive period. */
export function createUpdateClassroomMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, payload }: StaffTarget & { payload: ClassroomUpdate }) =>
			updateClassroom(classroomId, payload),
		onSuccess: (classroom: Classroom) => afterClassroomChange(client, classroom)
	}));
}

export function createEndClassroomMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId }: StaffTarget) => endClassroom(classroomId),
		onSuccess: (classroom: Classroom) => afterClassroomChange(client, classroom)
	}));
}

/** Takes an active participant out: the roster, the counts, and the summaries all change. */
export function createRemoveParticipantMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, enrollmentId }: StaffTarget & { enrollmentId: string }) =>
			removeClassroomParticipant(classroomId, enrollmentId),
		onSuccess: (_row: ClassroomParticipant, { classroomId }) => {
			afterRosterChange(client, classroomId);
			void client.invalidateQueries({ queryKey: queryKeys.assignments.all });
		}
	}));
}

export function createAnswerSurveyMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, answer }: StaffTarget & { answer: ClassroomSurveyAnswer }) =>
			answerClassroomSurvey(classroomId, answer),
		onSuccess: (survey: ClassroomSurvey, { classroomId }) => {
			client.setQueryData(queryKeys.classrooms.survey(classroomId), survey);
		}
	}));
}

/**
 * Moves a project out of the participant's class seat. The project keeps its ID, so its pages
 * stay; the workspaces, their counts and limits, and the project lists all change.
 */
export function createMoveProjectMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ projectId }: { projectId: string }) => moveProjectToPersonal(projectId),
		onSuccess: (project, { projectId }) => {
			// The project pages read `projectKeys.detail`; the answer already says where it lives now.
			client.setQueryData(projectKeys.detail(projectId), project);
			void client.invalidateQueries({ queryKey: projectKeys.all });
			void client.invalidateQueries({ queryKey: queryKeys.workspaces.all });
			void client.invalidateQueries({ queryKey: queryKeys.pilotLimits });
			void client.invalidateQueries({ queryKey: queryKeys.assignments.all });
			void client.invalidateQueries({ queryKey: queryKeys.classrooms.all });
		}
	}));
}
