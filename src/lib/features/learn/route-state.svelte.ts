import { page } from '$app/state';
import { createAssignmentQuery } from './assignment-queries';
import { useParticipantSeat } from './participant-context.svelte';
import { createClassroomQuery } from './queries';

/**
 * The class page's name for the header, from the same cached query the page uses. The class
 * answers 403 to a participant, whose header reads the name from their class seat instead.
 */
export function useClassroomRoute() {
	const classroomId = $derived(page.params.classroomId ?? '');
	const query = createClassroomQuery(() => classroomId);
	const seat = useParticipantSeat(() => classroomId);

	return {
		get classroomId() {
			return classroomId;
		},
		get name() {
			if (query.data) return query.data.name;
			return query.isError && classroomId ? seat.className : null;
		}
	};
}

/** An assignment's title for the page title, from the page's own cached query. */
export function useAssignmentTitle(assignmentId: () => string) {
	const query = createAssignmentQuery(assignmentId);
	return {
		get value() {
			return query.data?.title ?? null;
		}
	};
}
