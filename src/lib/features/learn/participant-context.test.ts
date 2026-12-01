import { describe, expect, it } from 'vitest';
import { parseWorkspaceList } from '$lib/api/resources/workspaces';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import { classroomEnded, forgetLegacySeatMemory, ownSeatOf } from './participant-context.svelte';

const workspaces = parseWorkspaceList(getLearnFixture('workspaces-student-assignments').body);
const seatOf = (name: string) => workspaces.find((item) => item.classroom?.name === name)!;

describe('the participant seat of a class', () => {
	it('is the class seat the account owns with that class', () => {
		const web = seatOf('Pemrograman Web A');
		expect(ownSeatOf(workspaces, web.classroom!.id)?.id).toBe(web.id);
		expect(ownSeatOf(workspaces, 'another-class')).toBeNull();
	});

	it('is never a seat read as staff', () => {
		const web = seatOf('Pemrograman Web A');
		expect(ownSeatOf([{ ...web, role: 'viewer' }], web.classroom!.id)).toBeNull();
	});
});

describe('an ended class', () => {
	const now = Date.parse('2026-12-04T03:00:00Z');

	it('reads from the status and the end date', () => {
		expect(classroomEnded({ status: 'active', ends_at: '2027-02-12T17:00:00Z' }, now)).toBe(false);
		expect(classroomEnded({ status: 'active', ends_at: '2026-12-01T17:00:00Z' }, now)).toBe(true);
		expect(classroomEnded({ status: 'archived', ends_at: '2027-02-12T17:00:00Z' }, now)).toBe(true);
		expect(classroomEnded(null, now)).toBe(false);
	});
});

describe('the class map Console #192 stored', () => {
	it('is removed for every user, and nothing else is touched', () => {
		const values = new Map([
			['sakala.class-seats.2', '{}'],
			['sakala.class-seats.7', '{}'],
			['sakala.active-workspace.2', 'seat']
		]);
		const storage = {
			get length() {
				return values.size;
			},
			key: (index: number) => [...values.keys()][index] ?? null,
			removeItem: (key: string) => void values.delete(key)
		};
		forgetLegacySeatMemory(storage);
		expect([...values.keys()]).toEqual(['sakala.active-workspace.2']);
		expect(() => forgetLegacySeatMemory(null)).not.toThrow();
	});
});
