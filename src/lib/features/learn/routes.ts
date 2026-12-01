import { resolve, resolveRoute } from '$app/paths';
import type { ResolvedPathname } from '$app/types';

export function classroomsHref(): string {
	return resolveRoute('/(app)/kelas');
}

export function newClassroomHref(): string {
	return resolveRoute('/(app)/kelas/baru');
}

export function classroomHref(classroomId: string): string {
	return resolveRoute('/(app)/kelas/[classroomId]', { classroomId });
}

export function classroomParticipantsHref(classroomId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/peserta`);
}

export function classroomImportHref(classroomId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/peserta/impor`);
}

export function classroomSettingsHref(classroomId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/pengaturan`);
}

/** The class link card on the roster page; the class page's steps lead to it. */
export const JOIN_LINK_ANCHOR = 'tautan-kelas';

export function classroomAssignmentsHref(classroomId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/penugasan`);
}

export function newAssignmentHref(classroomId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/penugasan/baru`);
}

/** The summary for staff; the steps for a participant. */
export function assignmentHref(classroomId: string, assignmentId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/penugasan/${assignmentId}`);
}

export function editAssignmentHref(classroomId: string, assignmentId: string): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/penugasan/${assignmentId}/ubah`);
}

export function assignmentParticipantHref(
	classroomId: string,
	assignmentId: string,
	enrollmentId: string
): ResolvedPathname {
	return resolve(`/kelas/${classroomId}/penugasan/${assignmentId}/peserta/${enrollmentId}`);
}

export function projectHref(projectId: string): string {
	return resolveRoute('/(app)/projects/[id]', { id: projectId });
}

export function deploymentHref(projectId: string, deploymentId: string): string {
	return resolveRoute('/(app)/projects/[id]/deployments/[deploymentId]', {
		id: projectId,
		deploymentId
	});
}
