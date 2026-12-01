import type { Workspace } from '$lib/api/resources/workspaces';

/*
 * Which class each of the participant's class seats belongs to. The API does not say it anywhere a
 * participant can read again: a `class_seat` workspace carries no class, and `GET me/classrooms` is
 * not built yet (sakala-api docs/LEARN.md, A3 item 6). The only answer is the join response
 * (`ClassroomEnrollmentResource.classroom_id`), so it is kept here, per user and per browser, until
 * the API can say it. A participant on another browser reaches the class through its address
 * (`/kelas/{id}`), which a teacher can share, and that visit is remembered too.
 */

export type SeatStorage = Pick<Storage, 'getItem' | 'setItem'>;

const PREFIX = 'sakala.class-seats';

/** seat workspace ID to class ID. */
export type SeatMap = Record<string, string>;

export function seatStorageKey(userId: number | string): string {
	return `${PREFIX}.${userId}`;
}

export function readSeatMap(storage: SeatStorage | null, userId: number | string): SeatMap {
	try {
		const raw = storage?.getItem(seatStorageKey(userId));
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		return Object.fromEntries(
			Object.entries(parsed).filter(
				(entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''
			)
		);
	} catch {
		return {};
	}
}

export function writeSeatMap(
	storage: SeatStorage | null,
	userId: number | string,
	map: SeatMap
): void {
	try {
		storage?.setItem(seatStorageKey(userId), JSON.stringify(map));
	} catch {
		// Remembering is a convenience: the class page still opens by its address.
	}
}

/** The class of a seat the user owns, or null when unknown. */
export function classroomOfSeat(map: SeatMap, seatId: string | null | undefined): string | null {
	return seatId ? (map[seatId] ?? null) : null;
}

/**
 * The participant's own seat for a class: the remembered one while the user still owns it, else
 * the only seat they own. Null when that cannot be told apart.
 */
export function seatOfClassroom(
	map: SeatMap,
	classroomId: string,
	workspaces: readonly Pick<Workspace, 'id' | 'type' | 'role'>[]
): string | null {
	const owned = workspaces.filter((item) => item.type === 'class_seat' && item.role === 'owner');
	const remembered = Object.entries(map).find(([, id]) => id === classroomId)?.[0];
	if (remembered && owned.some((item) => item.id === remembered)) return remembered;
	const unmapped = owned.filter((item) => !map[item.id]);
	return owned.length === 1 && unmapped.length === 1 ? owned[0].id : null;
}

function browserStorage(): SeatStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

/** The same map, readable from components and updated in place. */
class SeatClassrooms {
	#userId: number | string | null = null;
	map = $state<SeatMap>({});

	/** Loads the map of the signed-in user; another user on the same browser has their own. */
	load(userId: number | string | null | undefined) {
		if (userId === undefined || userId === null || userId === this.#userId) return;
		this.#userId = userId;
		this.map = readSeatMap(browserStorage(), userId);
	}

	remember(userId: number | string | null | undefined, seatId: string, classroomId: string) {
		if (userId === undefined || userId === null) return;
		this.load(userId);
		if (this.map[seatId] === classroomId) return;
		this.map = { ...this.map, [seatId]: classroomId };
		writeSeatMap(browserStorage(), userId, this.map);
	}
}

export const seatClassrooms = new SeatClassrooms();
