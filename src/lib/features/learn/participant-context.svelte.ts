import { useCurrentUser } from '$lib/features/auth/queries';
import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
import { seatClassName } from './presentation';
import { seatClassrooms, seatOfClassroom } from './seat-classrooms.svelte';

/**
 * The participant's own class seat for a class page, and the class name read from it. The API
 * answers neither for a participant (see seat-classrooms), so both come from the seat remembered at
 * joining, or from the only seat the account owns.
 */
export function useParticipantSeat(classroomId: () => string) {
	const user = useCurrentUser();
	const workspaces = useActiveWorkspace();

	$effect(() => {
		seatClassrooms.load(user.data?.id);
	});

	const seatId = $derived(
		seatOfClassroom(seatClassrooms.map, classroomId(), workspaces.workspaces)
	);
	const seat = $derived(workspaces.workspaces.find((item) => item.id === seatId) ?? null);

	// A seat found only because it is the only one is remembered, so it stays found.
	$effect(() => {
		const id = seatId;
		if (id && user.data?.id && !seatClassrooms.map[id]) {
			seatClassrooms.remember(user.data.id, id, classroomId());
		}
	});

	return {
		get seatId() {
			return seatId;
		},
		get seat() {
			return seat;
		},
		/** From the seat's name (`<kelas> · Kursi <n>`), or null when the seat is not known. */
		get className() {
			return seat ? seatClassName(seat.name) : null;
		},
		get userId() {
			return user.data?.id ?? null;
		},
		/** Makes the seat the active workspace, so the project wizard creates there. */
		selectSeat() {
			if (seatId) workspaces.select(seatId);
		}
	};
}
