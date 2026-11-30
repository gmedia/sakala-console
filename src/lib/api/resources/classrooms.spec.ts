import { describe, expect, it } from 'vitest';
import { LEARN_ERROR_CODES } from '$lib/api/errors';
import {
	errorFromLearnFixture,
	getLearnFixture,
	learnFixtureNames
} from '$lib/testing/learn-fixtures';
import {
	parseClassroom,
	parseClassroomEnrollment,
	parseClassroomInvite,
	parseClassroomJoinLink,
	parseClassroomList
} from './classrooms';
import { parseClassroomRefusal } from './classroom-refusals';
import { parsePilotLimitsResponse } from './pilot-limits';
import { parseMemberList, parseWorkspaceList } from './workspaces';

/** Each captured success, with the parser that reads it. A new fixture must be added here. */
const PARSERS: Record<string, (body: unknown) => unknown> = {
	'classrooms-empty': parseClassroomList,
	classrooms: parseClassroomList,
	'classrooms-mentor': parseClassroomList,
	'classrooms-host-member': parseClassroomList,
	'classroom-create': parseClassroom,
	'classroom-create-second': parseClassroom,
	'classroom-show': parseClassroom,
	'classroom-show-linked': parseClassroom,
	'classroom-show-joined': parseClassroom,
	'classroom-show-revoked': parseClassroom,
	'classroom-show-mentor': parseClassroom,
	'join-link-create': parseClassroomJoinLink,
	'join-link-show': parseClassroomJoinLink,
	'join-link-replace': parseClassroomJoinLink,
	invite: parseClassroomInvite,
	'invite-no-nim': parseClassroomInvite,
	accept: parseClassroomEnrollment,
	'pilot-limits-off': parsePilotLimitsResponse,
	'pilot-limits-host-empty': parsePilotLimitsResponse,
	'pilot-limits-host': parsePilotLimitsResponse,
	'pilot-limits-personal': parsePilotLimitsResponse,
	'pilot-limits-seat': parsePilotLimitsResponse,
	'pilot-limits-seat-teacher': parsePilotLimitsResponse,
	'workspaces-teacher': parseWorkspaceList,
	'workspaces-student': parseWorkspaceList,
	'workspaces-student-before': parseWorkspaceList,
	'seat-members-teacher': parseMemberList,
	'seat-members-student': parseMemberList
};

describe('Learn contract (captured from sakala-api)', () => {
	it.each(Object.entries(PARSERS))('parses %s', (name, parse) => {
		const fixture = getLearnFixture(name);
		expect(fixture.status).toBeLessThan(300);
		expect(() => parse(fixture.body)).not.toThrow();
	});

	it('covers every captured success with a parser', () => {
		const successes = learnFixtureNames().filter((name) => {
			const { status, body } = getLearnFixture(name);
			return status < 300 && body !== null;
		});
		expect(successes.sort()).toEqual(Object.keys(PARSERS).sort());
	});

	it('reads a class as its teacher, a mentor, and a host member who is not staff', () => {
		const linked = parseClassroom(getLearnFixture('classroom-show-linked').body);
		expect(linked).toMatchObject({ role: 'teacher', status: 'active', asks_student_number: true });
		expect(linked.join_link_expires_at).not.toBeNull();
		expect(parseClassroom(getLearnFixture('classroom-show-mentor').body).role).toBe('mentor');
		const asMember = parseClassroomList(getLearnFixture('classrooms-host-member').body);
		expect(asMember.every((classroom) => classroom.role === null)).toBe(true);
		expect(asMember.every((classroom) => classroom.join_link_expires_at === null)).toBe(true);
	});

	it('takes the class seat type and the classroom profile source', () => {
		const teacher = parseWorkspaceList(getLearnFixture('workspaces-teacher').body);
		expect(teacher.map((workspace) => [workspace.type, workspace.role])).toEqual([
			['personal', 'owner'],
			['team', 'owner'],
			['class_seat', 'viewer']
		]);
		const seatLimits = parsePilotLimitsResponse(getLearnFixture('pilot-limits-seat').body);
		expect(seatLimits.limit_profile?.source).toBe('classroom');
		expect(seatLimits.project_idle_sleep_minutes).toBe(10);
		expect(seatLimits.learn).toEqual({
			enabled: true,
			max_classrooms: 0,
			current_classrooms_count: 0
		});
		const enrollment = parseClassroomEnrollment(getLearnFixture('accept').body);
		expect(enrollment.seat_workspace?.type).toBe('class_seat');
	});

	it('reads the flag from pilot-limits', () => {
		expect(parsePilotLimitsResponse(getLearnFixture('pilot-limits-off').body).learn?.enabled).toBe(
			false
		);
		expect(parsePilotLimitsResponse(getLearnFixture('pilot-limits-host').body).learn).toEqual({
			enabled: true,
			max_classrooms: 2,
			current_classrooms_count: 2
		});
	});

	it.each([
		['classroom-create-limit', 422, LEARN_ERROR_CODES.limitReached],
		['accept-full', 422, LEARN_ERROR_CODES.full],
		['accept-archived', 409, LEARN_ERROR_CODES.archived],
		['invite-archived', 409, LEARN_ERROR_CODES.archived],
		['join-link-create-archived', 409, LEARN_ERROR_CODES.archived],
		['invite-invalid', 404, LEARN_ERROR_CODES.inviteInvalid],
		['accept-invalid', 404, LEARN_ERROR_CODES.inviteInvalid],
		['accept-already-joined', 409, LEARN_ERROR_CODES.alreadyJoined],
		['join-link-missing', 404, LEARN_ERROR_CODES.joinLinkMissing],
		['classroom-delete-not-empty', 409, LEARN_ERROR_CODES.notEmpty],
		['accept-unverified', 403, LEARN_ERROR_CODES.emailVerificationRequired],
		['workspace-delete-host', 409, 'WORKSPACE_NOT_EMPTY']
	])('%s answers %i %s', (name, status, code) => {
		const error = errorFromLearnFixture(name);
		expect(error.status).toBe(status);
		expect(error.code).toBe(code);
	});

	it('reads the extra fields of each refusal', () => {
		expect(
			parseClassroomRefusal(
				'CLASSROOM_LIMIT_REACHED',
				errorFromLearnFixture('classroom-create-limit').details
			)
		).toEqual({ limit: 2, current: 2 });
		expect(
			parseClassroomRefusal('CLASSROOM_FULL', errorFromLearnFixture('accept-full').details)
		).toEqual({ limit: 1 });
		const seat = parseClassroomRefusal(
			'CLASSROOM_ALREADY_JOINED',
			errorFromLearnFixture('accept-already-joined').details
		);
		expect(seat?.seat_workspace_id).toBe(
			parseClassroomEnrollment(getLearnFixture('accept').body).seat_workspace?.id
		);
		expect(
			parseClassroomRefusal(
				'CLASSROOM_NOT_EMPTY',
				errorFromLearnFixture('classroom-delete-not-empty').details
			)
		).toEqual({ participants: 1 });
		expect(errorFromLearnFixture('workspace-delete-host').details).toMatchObject({
			classrooms: 2,
			projects: 0
		});
	});

	it('answers 404 without a code while the flag is off', () => {
		for (const name of ['classrooms-off', 'invite-off']) {
			const error = errorFromLearnFixture(name);
			expect(error.status).toBe(404);
			expect(error.code).toBeUndefined();
		}
	});
});
