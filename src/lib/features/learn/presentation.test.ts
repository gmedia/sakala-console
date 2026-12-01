import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/errors';
import { parseClassroom } from '$lib/api/resources/classrooms';
import { parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { parseWorkspaceList } from '$lib/api/resources/workspaces';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import {
	FORM_COPY,
	STUDENT_NUMBER_COPY,
	classroomPhase,
	classroomQuota,
	classroomsInUse,
	deriveClassroomSteps,
	isClassroomFull,
	endOfDayIso,
	asksForStudentNumber,
	inviteKindCopy,
	joinPath,
	joinProblem,
	joinProblemCopy,
	joinUrl,
	joinedClassroomId,
	joinedSeatId,
	learnErrorMessage,
	seatClassName,
	serverFieldErrors,
	studentNumberServerError,
	validateClassroomForm,
	validateStudentNumber
} from './presentation';

const limits = (name: string) => parsePilotLimitsResponse(getLearnFixture(name).body);
const classroom = (name: string) => parseClassroom(getLearnFixture(name).body);
const workspaces = parseWorkspaceList(getLearnFixture('workspaces-teacher').body);
const [personal, team, seat] = workspaces;
const NOW = Date.parse('2026-11-30T03:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

describe('the Kelas menu', () => {
	it('shows for a team opened for classes while the flag is on', () => {
		expect(classroomsInUse(limits('pilot-limits-host-empty'), team)).toBe(true);
		expect(classroomsInUse(limits('pilot-limits-off'), team)).toBe(false);
		expect(classroomsInUse(limits('pilot-limits-personal'), personal)).toBe(false);
		expect(classroomsInUse(limits('pilot-limits-seat'), seat)).toBe(false);
		expect(classroomsInUse(undefined, team)).toBe(false);
	});

	it('counts the host quota', () => {
		expect(classroomQuota(limits('pilot-limits-host-empty'))).toEqual({
			max: 2,
			current: 0,
			reached: false
		});
		expect(classroomQuota(limits('pilot-limits-host'))?.reached).toBe(true);
	});
});

describe('a class', () => {
	it('is finished once its end date passed, though the API still says active', () => {
		const show = classroom('classroom-show');
		expect(classroomPhase(show, NOW)).toBe('active');
		expect(classroomPhase(show, Date.parse(show.ends_at) + 1)).toBe('ended');
		expect(classroomPhase({ ...show, status: 'archived' }, NOW)).toBe('archived');
		expect(classroomPhase({ ...show, status: 'purged' }, NOW)).toBe('other');
	});

	it('suggests the next step with the link to its teachers only', () => {
		const links = { joinLink: '/kelas/x/peserta#tautan', importRoster: '/kelas/x/peserta/impor' };
		expect(deriveClassroomSteps(classroom('classroom-show'), links, NOW)).toEqual([
			{ id: 'create-link', label: 'Buat tautan kelas', href: links.joinLink },
			{ id: 'import-roster', label: 'Unggah CSV peserta', href: links.importRoster }
		]);
		expect(
			deriveClassroomSteps(classroom('classroom-show-linked'), links, NOW).map((step) => step.id)
		).toEqual(['share-link', 'import-roster']);
		const linked = classroom('classroom-show-joined');
		expect(deriveClassroomSteps(linked, links, NOW)).toEqual([]);
		const expiry = Date.parse(linked.join_link_expires_at ?? '');
		expect(deriveClassroomSteps(linked, links, expiry - 2 * DAY)[0]?.id).toBe('renew-link');
		expect(deriveClassroomSteps(classroom('classroom-show-mentor'), links, NOW)).toEqual([]);
		const show = classroom('classroom-show');
		expect(deriveClassroomSteps(show, links, Date.parse(show.ends_at) + 1)).toEqual([]);
	});

	it('stops offering the CSV once invitations hold places', () => {
		const links = { joinLink: '#tautan', importRoster: '/impor' };
		const invited = classroom('classroom-show-invited');
		expect(invited.participants_count + invited.invitations_count).toBeGreaterThan(0);
		expect(deriveClassroomSteps(invited, links, NOW).map((step) => step.id)).not.toContain(
			'import-roster'
		);
	});

	it('counts live invitations against the places', () => {
		expect(isClassroomFull(classroom('classroom-show-full'))).toBe(true);
		expect(isClassroomFull(classroom('classroom-show-roster'))).toBe(false);
		expect(
			isClassroomFull({ participants_count: 1, invitations_count: 1, max_participants: 2 })
		).toBe(true);
	});

	it('builds the join address the API documents', () => {
		const { token } = (getLearnFixture('join-link-show').body as { data: { token: string } }).data;
		expect(joinPath(token)).toBe(`/kelas/gabung/${token}`);
		expect(joinUrl(token, 'https://app.sakala.app/')).toBe(
			`https://app.sakala.app/kelas/gabung/${token}`
		);
	});

	it('names the class of a seat from its name', () => {
		expect(seatClassName(seat.name)).toBe('Pemrograman Web A');
		expect(seatClassName('Kelas · Malam · Kursi 12')).toBe('Kelas · Malam');
		expect(seatClassName('Ruang lain')).toBe('Ruang lain');
	});
});

describe('the create form', () => {
	const now = new Date('2026-11-30T10:00:00');

	it('checks the rules before sending', () => {
		expect(validateClassroomForm({ name: ' ', endsOn: '', archiveDays: 30 }, now)).toEqual({
			name: FORM_COPY.nameMissing,
			ends_at: FORM_COPY.endsMissing
		});
		expect(
			validateClassroomForm({ name: 'x'.repeat(121), endsOn: '2026-11-29', archiveDays: 6 }, now)
		).toEqual({
			name: FORM_COPY.nameTooLong,
			ends_at: FORM_COPY.endsPast,
			archive_days: FORM_COPY.archiveRange
		});
		expect(
			validateClassroomForm({ name: 'Web', endsOn: '2027-12-31', archiveDays: null }, now)
		).toEqual({ ends_at: FORM_COPY.endsTooFar, archive_days: FORM_COPY.archiveRange });
		expect(
			validateClassroomForm({ name: 'Web', endsOn: '2027-02-12', archiveDays: 90 }, now)
		).toEqual({});
	});

	it('sends the end of the chosen day', () => {
		const iso = endOfDayIso('2027-02-12');
		expect(iso).not.toBeNull();
		expect(new Date(iso!).getDate()).toBe(12);
		expect(new Date(iso!).getHours()).toBe(23);
		expect(endOfDayIso('12/02/2027')).toBeNull();
	});

	it("says the API's refusals in Indonesian", () => {
		expect(serverFieldErrors(errorFromLearnFixture('classroom-create-invalid'))).toEqual({
			name: 'Kolom nama wajib diisi.',
			ends_at: FORM_COPY.endsPast,
			archive_days: FORM_COPY.archiveRange
		});
		expect(
			learnErrorMessage(errorFromLearnFixture('classroom-create-limit'), 'create', 'x')
		).toContain('2 dari 2 kelas');
	});
});

describe('teacher refusals', () => {
	it('explains each code', () => {
		expect(
			learnErrorMessage(errorFromLearnFixture('classroom-delete-not-empty'), 'delete', 'x')
		).toBe(
			'Kelas ini masih punya 1 peserta aktif, jadi belum bisa dihapus. Hanya kelas tanpa peserta yang bisa dihapus.'
		);
		expect(learnErrorMessage(errorFromLearnFixture('join-link-create-archived'), 'link', 'x')).toBe(
			'Kelas ini sudah selesai, jadi tautan baru tidak bisa dibuat.'
		);
		expect(learnErrorMessage(errorFromLearnFixture('join-link-missing'), 'link', 'x')).toContain(
			'belum punya tautan'
		);
		expect(learnErrorMessage(errorFromLearnFixture('join-link-show-mentor'), 'link', 'x')).toBe(
			'Hanya pengajar kelas ini yang bisa melakukannya.'
		);
	});
});

describe('joining', () => {
	it.each([
		['invite-invalid', 'invalid'],
		['invite-off', 'invalid'],
		['invite-archived', 'archived'],
		['accept-archived', 'archived'],
		['accept-full', 'full'],
		['accept-already-joined', 'already_joined'],
		['accept-unverified', 'unverified']
	])('reads %s as %s', (name, problem) => {
		expect(joinProblem(errorFromLearnFixture(name))).toBe(problem);
	});

	it('gives every problem one title and one message', () => {
		expect(joinProblemCopy('full', errorFromLearnFixture('accept-full')).message).toContain(
			'sudah punya 1 peserta'
		);
		expect(joinProblem(new NetworkError())).toBe('connection');
		expect(joinProblem(new ApiError('Terlalu banyak', 429))).toBe('rate_limited');
		expect(joinProblemCopy('other', new ApiError('Gagal', 500)).message).toBe('Gagal');
	});

	it('finds the seat an account already holds', () => {
		expect(joinedSeatId(errorFromLearnFixture('accept-already-joined'))).toBe(
			(getLearnFixture('accept').body as { data: { seat_workspace: { id: string } } }).data
				.seat_workspace.id
		);
		expect(joinedSeatId(errorFromLearnFixture('accept-full'))).toBeNull();
		// The class itself since sakala-api #236, so "already joined" opens its page.
		expect(joinedClassroomId(errorFromLearnFixture('accept-already-joined'))).toBe(
			(getLearnFixture('accept').body as { data: { classroom_id: string } }).data.classroom_id
		);
		expect(joinedClassroomId(errorFromLearnFixture('accept-full'))).toBeNull();
	});

	it('checks the NIM the way the API does', () => {
		expect(validateStudentNumber('')).toBe(STUDENT_NUMBER_COPY.missing);
		expect(validateStudentNumber('22/07 411')).toBe(STUDENT_NUMBER_COPY.invalid);
		expect(validateStudentNumber('x'.repeat(33))).toBe(STUDENT_NUMBER_COPY.invalid);
		expect(validateStudentNumber(' 2207.411-001 ')).toBeNull();
		expect(studentNumberServerError(errorFromLearnFixture('accept-nim-missing'), '')).toBe(
			'Kelas ini meminta NIM. Isi NIM kamu untuk bergabung.'
		);
		// The API names the field "student number"; the Console says it its own way.
		expect(studentNumberServerError(errorFromLearnFixture('accept-nim-invalid'), '22/07')).toBe(
			STUDENT_NUMBER_COPY.invalid
		);
	});
});

describe('an invitation email on the join page', () => {
	it('says which kind of invitation it is', () => {
		expect(inviteKindCopy('link')).toEqual({
			eyebrow: 'Tautan kelas',
			expiresLabel: 'Tautan berlaku sampai',
			note: null
		});
		const invitation = inviteKindCopy('invitation');
		expect(invitation.expiresLabel).toBe('Undangan berlaku sampai');
		expect(invitation.note).toContain('akun beremail lain');
		// A kind a later API adds reads as a link.
		expect(inviteKindCopy('lti').eyebrow).toBe('Tautan kelas');
	});

	it('asks for the NIM only when the CSV did not bring it', () => {
		const ask = (asks: boolean, provided: boolean | null) =>
			asksForStudentNumber({ asks_student_number: asks, student_number_provided: provided });
		// A class link never knows who opens it.
		expect(ask(true, null)).toBe(true);
		expect(ask(true, false)).toBe(true);
		expect(ask(true, true)).toBe(false);
		expect(ask(false, null)).toBe(false);
		expect(ask(false, true)).toBe(false);
	});
});
