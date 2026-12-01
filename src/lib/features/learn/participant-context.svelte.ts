import type { Workspace } from '$lib/api/resources/workspaces';
import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';

/**
 * The participant's own class seat for a class: the workspace of type `class_seat` they own whose
 * `classroom` is that class (sakala-api docs/LEARN.md, "Menemukan kelas dari ruang peserta"). The
 * workspace list is on every page already, so this works in any browser without storing anything.
 */
export function ownSeatOf(
	workspaces: readonly Pick<Workspace, 'id' | 'type' | 'role' | 'classroom'>[],
	classroomId: string
) {
	return (
		workspaces.find(
			(item) =>
				item.type === 'class_seat' && item.role === 'owner' && item.classroom?.id === classroomId
		) ?? null
	);
}

/** A class past its end, or no longer `active`: the API refuses every write with CLASSROOM_ARCHIVED. */
export function classroomEnded(
	classroom: { status: string; ends_at: string } | null | undefined,
	now: number = Date.now()
): boolean {
	if (!classroom) return false;
	return classroom.status !== 'active' || Date.parse(classroom.ends_at) <= now;
}

/**
 * Console #192 kept each seat's class in `localStorage` (`sakala.class-seats.<user>`) before the
 * API could say it. The workspace list says it now, so what is left of it is removed once.
 */
export const LEGACY_SEAT_KEY_PREFIX = 'sakala.class-seats.';

export function forgetLegacySeatMemory(
	storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null
): void {
	try {
		if (!storage) return;
		const keys: string[] = [];
		for (let index = 0; index < storage.length; index++) {
			const key = storage.key(index);
			if (key?.startsWith(LEGACY_SEAT_KEY_PREFIX)) keys.push(key);
		}
		for (const key of keys) storage.removeItem(key);
	} catch {
		// Storage may refuse access; nothing reads the old keys anyway.
	}
}

export function useParticipantSeat(classroomId: () => string) {
	const workspaces = useActiveWorkspace();
	const seat = $derived(ownSeatOf(workspaces.workspaces, classroomId()));

	return {
		get seatId() {
			return seat?.id ?? null;
		},
		get seat() {
			return seat;
		},
		/** The class's current name, from the API; null when the account owns no seat in it. */
		get className() {
			return seat?.classroom?.name ?? null;
		},
		/** The class's status and end, to close linking and submitting once it is over. */
		get classroom() {
			return seat?.classroom ?? null;
		},
		/** Makes the seat the active workspace, so the project wizard creates there. */
		selectSeat() {
			if (seat) workspaces.select(seat.id);
		}
	};
}
