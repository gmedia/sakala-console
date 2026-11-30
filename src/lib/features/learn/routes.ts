import { resolveRoute } from '$app/paths';

export function classroomsHref(): string {
	return resolveRoute('/(app)/kelas');
}

export function newClassroomHref(): string {
	return resolveRoute('/(app)/kelas/baru');
}

export function classroomHref(classroomId: string): string {
	return resolveRoute('/(app)/kelas/[classroomId]', { classroomId });
}
