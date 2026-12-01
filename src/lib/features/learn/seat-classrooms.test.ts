import { describe, expect, it } from 'vitest';
import {
	classroomOfSeat,
	readSeatMap,
	seatOfClassroom,
	seatStorageKey,
	writeSeatMap
} from './seat-classrooms.svelte';

function memoryStorage(initial: Record<string, string> = {}) {
	const values = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value)
	};
}

const seat = (id: string, role: 'owner' | 'viewer' = 'owner') =>
	({ id, type: 'class_seat', role }) as const;

describe('the class of each class seat', () => {
	it('is kept per user, and a broken value reads as nothing remembered', () => {
		const storage = memoryStorage();
		writeSeatMap(storage, 2, { 'seat-a': 'class-a' });
		expect(readSeatMap(storage, 2)).toEqual({ 'seat-a': 'class-a' });
		expect(readSeatMap(storage, 3)).toEqual({});
		expect(readSeatMap(memoryStorage({ [seatStorageKey(2)]: '{not json' }), 2)).toEqual({});
		expect(readSeatMap(memoryStorage({ [seatStorageKey(2)]: '{"s":1,"t":""}' }), 2)).toEqual({});
		expect(classroomOfSeat({ 'seat-a': 'class-a' }, 'seat-a')).toBe('class-a');
		expect(classroomOfSeat({}, null)).toBeNull();
	});

	it('finds the seat of a class from memory while the account still owns it', () => {
		const map = { 'seat-a': 'class-a', 'seat-b': 'class-b' };
		expect(seatOfClassroom(map, 'class-b', [seat('seat-a'), seat('seat-b')])).toBe('seat-b');
		expect(seatOfClassroom(map, 'class-b', [seat('seat-a')])).toBeNull();
	});

	it('falls back to the only seat owned, never to a seat read as staff', () => {
		expect(seatOfClassroom({}, 'class-a', [seat('seat-a')])).toBe('seat-a');
		expect(seatOfClassroom({}, 'class-a', [seat('seat-a'), seat('seat-b')])).toBeNull();
		expect(seatOfClassroom({}, 'class-a', [seat('seat-a', 'viewer')])).toBeNull();
		// The only seat already belongs to another class.
		expect(seatOfClassroom({ 'seat-a': 'class-b' }, 'class-a', [seat('seat-a')])).toBeNull();
	});
});
