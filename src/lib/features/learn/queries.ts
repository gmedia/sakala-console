import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	getClassroom,
	getClassroomInvite,
	getClassroomJoinLink,
	listClassrooms
} from '$lib/api/resources/classrooms';
import { listClassroomParticipants, listClassroomStaff } from '$lib/api/resources/classroom-roster';
import { getClassroomSurvey, listClassroomSnapshots } from '$lib/api/resources/classroom-pilot';
import { PARTICIPANTS_PER_PAGE } from './roster';

/** A host team's classes; asked only while the server's flag is on, since off it answers 404. */
export function createClassroomsQuery(
	workspaceId: () => string | null,
	options: () => { enabled?: boolean } = () => ({})
) {
	return createQuery(() => {
		const id = workspaceId();
		return {
			queryKey: queryKeys.workspaces.classrooms(id ?? ''),
			queryFn: () => listClassrooms(id ?? ''),
			enabled: Boolean(id) && (options().enabled ?? true)
		};
	});
}

export function createClassroomQuery(classroomId: () => string) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.detail(id),
			queryFn: () => getClassroom(id),
			enabled: Boolean(id),
			// A 403 or 404 does not change on a second try.
			retry: false
		};
	});
}

/**
 * The class link to copy again, for teachers while the class says one is valid. A missing one is a
 * 404 with a code, which the card reads as "no link".
 */
export function createClassroomJoinLinkQuery(classroomId: () => string, enabled: () => boolean) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.joinLink(id),
			queryFn: () => getClassroomJoinLink(id),
			enabled: Boolean(id) && enabled(),
			retry: false,
			refetchOnWindowFocus: false
		};
	});
}

/**
 * The public side of a class link. Read once: the token either works or not, and the API limits
 * these reads per IP, which a whole class behind one campus NAT shares.
 */
export function createClassroomInviteQuery(token: () => string) {
	return createQuery(() => {
		const value = token();
		return {
			queryKey: queryKeys.classroomInvite(value),
			queryFn: () => getClassroomInvite(value),
			enabled: Boolean(value),
			retry: false,
			staleTime: Infinity,
			refetchOnWindowFocus: false,
			refetchOnReconnect: false
		};
	});
}

/** The class's teachers and mentors, for its staff. */
export function createClassroomStaffQuery(
	classroomId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.staff(id),
			queryFn: () => listClassroomStaff(id),
			enabled: Boolean(id) && enabled(),
			retry: false
		};
	});
}

/**
 * One page of the roster. The previous page stays on screen while the next one loads, so the table
 * does not jump.
 */
export function createClassroomParticipantsQuery(
	classroomId: () => string,
	query: () => { page: number; status: string },
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = classroomId();
		const { page, status } = query();
		return {
			queryKey: queryKeys.classrooms.participants(id, page, PARTICIPANTS_PER_PAGE, status),
			queryFn: () =>
				listClassroomParticipants(id, { page, perPage: PARTICIPANTS_PER_PAGE, status }),
			enabled: Boolean(id) && enabled(),
			placeholderData: keepPreviousData,
			retry: false
		};
	});
}

/**
 * The calling teacher's survey. Only asked for teachers: a mentor gets a plain 403, and the class
 * page knows the role already.
 */
export function createClassroomSurveyQuery(classroomId: () => string, enabled: () => boolean) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.survey(id),
			queryFn: () => getClassroomSurvey(id),
			enabled: Boolean(id) && enabled(),
			retry: false
		};
	});
}

/** The class's deadline snapshots, read once a deadline passed. */
export function createClassroomSnapshotsQuery(classroomId: () => string, enabled: () => boolean) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.snapshots(id),
			queryFn: () => listClassroomSnapshots(id),
			enabled: Boolean(id) && enabled(),
			retry: false
		};
	});
}
