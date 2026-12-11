import { describe, expect, it } from 'vitest';
import { parseAdminClassroom, parseAdminClassrooms } from '$lib/api/resources/admin/classrooms';
import { parseAdminWorkspaceDetail } from '$lib/api/resources/admin/accounts';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import {
	adminClassroomErrorText,
	adminClassroomStatus,
	adminClassroomsVisible,
	hasNoTeacher,
	isLastTeacherRow,
	percentOf,
	teacherCandidates
} from './classrooms';

const classroom = (name: string) => parseAdminClassroom(getLearnFixture(name).body);

describe('admin class tools', () => {
	it('shows the menu while Learn is on, or while classes remain after it was turned off', () => {
		const on = { learn: { enabled: true } } as never;
		const off = { learn: { enabled: false } } as never;
		expect(adminClassroomsVisible(on, undefined)).toBe(true);
		expect(adminClassroomsVisible(off, 0)).toBe(false);
		expect(adminClassroomsVisible(off, 2)).toBe(true);
		expect(adminClassroomsVisible(undefined, undefined)).toBe(false);
	});

	it('names each status, and a class past its end the sweep did not archive yet', () => {
		expect(adminClassroomStatus({ status: 'active', has_ended: false }).label).toBe('Aktif');
		expect(adminClassroomStatus({ status: 'active', has_ended: true }).label).toBe('Kelas selesai');
		expect(adminClassroomStatus({ status: 'archived', has_ended: true }).label).toBe('Arsip');
		expect(adminClassroomStatus({ status: 'purged', has_ended: true }).label).toBe('Data dihapus');
		const statuses = parseAdminClassrooms(getLearnFixture('admin-classrooms').body).data.map(
			(row) => adminClassroomStatus(row).label
		);
		expect(statuses).toContain('Arsip');
	});

	it('warns about a class without a teacher', () => {
		expect(hasNoTeacher(classroom('admin-classroom-revoke-last'))).toBe(true);
		expect(hasNoTeacher(classroom('admin-classroom'))).toBe(false);
	});

	it('offers owners and members of the host who do not teach yet, mentors included', () => {
		const host = parseAdminWorkspaceDetail(getLearnFixture('admin-workspace-host').body);
		const candidates = teacherCandidates(host.members, classroom('admin-classroom-revoke').staff);
		const usernames = candidates.map((candidate) => candidate.username);
		// Rani and Tono teach already; Budi is a viewer of the host.
		expect(usernames).not.toContain('rani');
		expect(usernames).not.toContain('tono');
		expect(usernames).not.toContain('budi');
	});

	it('knows when taking a teacher off leaves the class without one', () => {
		const detail = classroom('admin-classroom');
		const [first] = detail.staff;
		expect(isLastTeacherRow(detail, first)).toBe(false);
		const single = { staff: [first] };
		expect(isLastTeacherRow(single, first)).toBe(true);
		expect(isLastTeacherRow(single, { ...first, role: 'mentor' })).toBe(false);
	});

	it('says every refusal of an admin action in words', () => {
		for (const name of [
			'admin-classroom-reopen-not-ended',
			'admin-classroom-reopen-purge-started',
			'admin-classroom-reopen-purged',
			'admin-classroom-teachers-not-eligible'
		]) {
			expect(adminClassroomErrorText(errorFromLearnFixture(name)), name).toBeTruthy();
		}
		expect(
			adminClassroomErrorText(errorFromLearnFixture('admin-classroom-end-invalid'))
		).toBeNull();
	});

	it('writes percentages without dividing by zero', () => {
		expect(percentOf(2, 6)).toBe('33%');
		expect(percentOf(0, 0)).toBe('-');
	});
});
