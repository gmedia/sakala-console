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
