import { page } from '$app/state';
import { createClassroomQuery } from './queries';

/** The class page's name for the header, from the same cached query the page uses. */
export function useClassroomRoute() {
	const classroomId = $derived(page.params.classroomId ?? '');
	const query = createClassroomQuery(() => classroomId);

	return {
		get classroomId() {
			return classroomId;
		},
		get name() {
			return query.data?.name ?? null;
		}
	};
}
