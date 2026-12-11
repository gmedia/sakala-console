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
import {
	parseClassroomStaff,
	parseClassroomStaffList,
	parseParticipant,
	parseParticipantPage,
	parseRosterImport,
	parseRosterPreview
} from './classroom-roster';
import { z } from 'zod';
import {
	assignmentParticipantSchema,
	parseAssignment,
	parseAssignmentChecks,
	parseAssignmentList,
	parseAssignmentParticipantPage,
	parseAssignmentProgress,
	parseAssignmentSummary,
	parseCheckRequests,
	parseParticipantAssignments
} from './assignments';
import { parsePilotLimitsResponse } from './pilot-limits';
import { parseListProjectsResponse } from './projects';
import { parseMemberList, parseWorkspaceList } from './workspaces';
import { parseClassroomSurvey, parseSnapshotList } from './classroom-pilot';
import { deploymentSchema, parseDeploymentResponse } from './deployment';
import { projectSchema } from './projects';
import {
	parseAdminClassroom,
	parseAdminClassrooms,
	parseAdminSnapshots,
	parseSnapshotTotals
} from './admin/classrooms';
import { parseAdminFeedbackList } from './admin/audit';
import { parseAdminWorkspaceDetail, parseLimitProfile, parseLimitProfiles } from './admin/accounts';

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
	'seat-members-student': parseMemberList,
	// Slice A2: staff, the roster, CSV imports, and invitations (sakala-api 1692d7a).
	'classroom-show-invited': parseClassroom,
	'classroom-show-roster': parseClassroom,
	'classroom-show-full': parseClassroom,
	'classroom-show-mentor-staff': parseClassroom,
	'invite-invitation': parseClassroomInvite,
	'invite-invitation-no-nim': parseClassroomInvite,
	'accept-invitation': parseClassroomEnrollment,
	'host-members': parseMemberList,
	'host-members-mentor': parseMemberList,
	staff: parseClassroomStaffList,
	'staff-only-teacher': parseClassroomStaffList,
	'staff-mentor': parseClassroomStaffList,
	'staff-add-mentor': parseClassroomStaff,
	'staff-add-teacher': parseClassroomStaff,
	'staff-update': parseClassroomStaff,
	participants: parseParticipantPage,
	'participants-expired-only': parseParticipantPage,
	'participants-invited': parseParticipantPage,
	'participants-page-1': parseParticipantPage,
	'participants-page-2': parseParticipantPage,
	'invitation-resend': parseParticipant,
	'roster-preview': parseRosterPreview,
	'roster-preview-mixed': parseRosterPreview,
	'roster-preview-again': parseRosterPreview,
	'roster-preview-not-fit': parseRosterPreview,
	'roster-import': parseRosterImport,
	// Slice A3: assignments, submissions, and checks (sakala-api e1b96f0).
	'assignment-accept': parseClassroomEnrollment,
	'workspaces-student-assignments': parseWorkspaceList,
	'seat-projects': parseListProjectsResponse,
	'assignments-empty': parseAssignmentList,
	assignments: parseAssignmentList,
	'assignments-mentor': parseAssignmentList,
	'assignment-create': parseAssignment,
	'assignment-update': parseAssignment,
	'assignment-show': parseAssignment,
	'assignment-show-b': parseAssignment,
	'assignment-show-participant': parseAssignment,
	'assignment-summary': parseAssignmentSummary,
	'assignment-summary-b': parseAssignmentSummary,
	'assignment-summary-c': parseAssignmentSummary,
	'assignment-summary-empty': parseAssignmentSummary,
	'assignment-summary-mentor': parseAssignmentSummary,
	'assignment-participants': parseAssignmentParticipantPage,
	'assignment-participants-b': parseAssignmentParticipantPage,
	'assignment-participants-failed': parseAssignmentParticipantPage,
	'assignment-participants-empty': parseAssignmentParticipantPage,
	'participant-checks': parseAssignmentChecks,
	'participant-checks-empty': parseAssignmentChecks,
	'participant-checks-redirect': parseAssignmentChecks,
	'checks-one': parseCheckRequests,
	'checks-round': parseCheckRequests,
	'me-assignments': parseParticipantAssignments,
	'me-assignments-empty': parseParticipantAssignments,
	'me-assignments-before': parseParticipantAssignments,
	'me-assignments-late': parseParticipantAssignments,
	'submission-not-started': parseAssignmentProgress,
	'submission-unhealthy': parseAssignmentProgress,
	'submission-unchecked': parseAssignmentProgress,
	'submission-healthy': parseAssignmentProgress,
	'submission-in-progress': parseAssignmentProgress,
	'submission-submit': parseAssignmentProgress,
	'submission-late': parseAssignmentProgress,
	'project-link': parseAssignmentProgress,
	'project-link-not-deployed': parseAssignmentProgress,
	'submission-checks': parseAssignmentChecks,
	// sakala-api #236: the class on a class seat, and one participant of an assignment.
	'workspaces-teacher-assignments': parseWorkspaceList,
	'assignment-participant': (body: unknown) => getAssignmentParticipantRow(body),
	'assignment-participant-not-started': (body: unknown) => getAssignmentParticipantRow(body),
	// Slices A4 to A6: class limits, the end of a class, the move, snapshots, the survey, and the
	// admin tools (integration branch of sakala-api #237, #238, #240 at 5450ba3).
	'workspaces-student-lifecycle': parseWorkspaceList,
	'workspaces-student-ended': parseWorkspaceList,
	'workspaces-student-removed': parseWorkspaceList,
	'classroom-show-lifecycle': parseClassroom,
	'classroom-show-archived': parseClassroom,
	'classroom-show-ended-by-admin': parseClassroom,
	'classroom-show-purged': parseClassroom,
	'classroom-end': parseClassroom,
	'classroom-reopen': parseClassroom,
	'classroom-update-archive-days': parseClassroom,
	'classrooms-lifecycle': parseClassroomList,
	'seat-project': parseProject,
	'project-move': parseProject,
	'deployment-queued-position': parseDeploymentResponse,
	'deployments-queued-position': (body: unknown) =>
		z.object({ data: z.array(deploymentSchema) }).parse(body),
	'participant-remove': parseParticipant,
	'participants-with-removed': parseParticipantPage,
	'participants-removed': parseParticipantPage,
	'participants-purged': parseParticipantPage,
	'assignments-lifecycle': parseAssignmentList,
	'assignment-summary-moved': parseAssignmentSummary,
	'assignment-participants-moved': parseAssignmentParticipantPage,
	'assignment-participants-only-moved': parseAssignmentParticipantPage,
	'assignment-snapshots': parseSnapshotList,
	'assignment-snapshots-empty': parseSnapshotList,
	'assignment-snapshots-mentor': parseSnapshotList,
	'assignment-snapshots-suppressed': parseSnapshotList,
	'survey-not-open': parseClassroomSurvey,
	'survey-open': parseClassroomSurvey,
	'survey-put': parseClassroomSurvey,
	'survey-answered': parseClassroomSurvey,
	'survey-not-eligible': parseClassroomSurvey,
	'survey-purged': parseClassroomSurvey,
	'admin-classrooms': parseAdminClassrooms,
	'admin-classrooms-archived': parseAdminClassrooms,
	'admin-classrooms-host': parseAdminClassrooms,
	'admin-classrooms-search-empty': parseAdminClassrooms,
	'admin-classroom': parseAdminClassroom,
	'admin-classroom-end': parseAdminClassroom,
	'admin-classroom-reopen': parseAdminClassroom,
	'admin-classroom-teachers': parseAdminClassroom,
	'admin-classroom-revoke': parseAdminClassroom,
	'admin-classroom-revoke-last': parseAdminClassroom,
	'admin-assignment-snapshots': parseAdminSnapshots,
	'admin-assignment-snapshots-classroom': parseAdminSnapshots,
	'admin-assignment-snapshot-totals': parseSnapshotTotals,
	'admin-assignment-snapshot-totals-classroom': parseSnapshotTotals,
	'admin-feedback-learn-pilot': parseAdminFeedbackList,
	'admin-workspace-host': parseAdminWorkspaceDetail,
	'admin-limit-profile-host': parseLimitProfile,
	'admin-limit-profile-host-update': parseLimitProfile,
	'admin-limit-profiles': parseLimitProfiles
};

/** `GET app/projects/{id}` and the move: one project. */
function parseProject(body: unknown) {
	return z.object({ data: projectSchema }).parse(body).data;
}

/** `GET .../participants/{enrollment}`: one row, the same shape as in the list. */
function getAssignmentParticipantRow(body: unknown) {
	return z.object({ data: assignmentParticipantSchema }).parse(body).data;
}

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
		['workspace-delete-host', 409, 'WORKSPACE_NOT_EMPTY'],
		['assignment-create-limit', 422, LEARN_ERROR_CODES.assignmentLimitReached],
		['project-link-invalid', 422, LEARN_ERROR_CODES.assignmentProjectInvalid],
		['project-link-taken', 409, LEARN_ERROR_CODES.assignmentProjectTaken],
		['submission-missing', 409, LEARN_ERROR_CODES.assignmentProjectMissing],
		['submission-nothing-deployed', 409, LEARN_ERROR_CODES.assignmentNothingDeployed],
		['submission-past-due', 409, LEARN_ERROR_CODES.assignmentPastDue],
		['checks-one-rate-limited', 429, LEARN_ERROR_CODES.assignmentCheckRateLimited],
		['checks-round-rate-limited', 429, LEARN_ERROR_CODES.assignmentCheckRateLimited],
		['assignment-update-archived', 409, LEARN_ERROR_CODES.archived],
		['project-link-archived', 409, LEARN_ERROR_CODES.archived],
		['submission-archived', 409, LEARN_ERROR_CODES.archived]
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

	it('reads the roster: every status, both sources, and the account that accepted', () => {
		const page = parseParticipantPage(getLearnFixture('participants').body);
		expect(page.data.map((row) => [row.status, row.source])).toEqual([
			['expired', 'csv'],
			['active', 'link'],
			['invited', 'csv'],
			['invited', 'csv'],
			['active', 'csv'],
			['ended', 'link']
		]);
		const forwarded = page.data[4];
		expect(forwarded.invited_email).toBe('citra.m@mhs.kampus.ac.id');
		expect(forwarded.account).toEqual({
			id: expect.any(Number),
			name: 'Citra M.',
			username: 'citradev',
			github_username: 'citra-dev'
		});
		// The account's own address never comes back, on any row.
		expect(JSON.stringify(page)).not.toContain('citra.dev@gmail.test');
		const ended = page.data[5];
		expect(ended).toMatchObject({ account: null, invited_name: null, seat_workspace_id: null });
		expect(page.meta).toMatchObject({ current_page: 1, last_page: 1, total: 6 });
		expect(parseParticipantPage(getLearnFixture('participants-page-2').body).meta).toMatchObject({
			current_page: 2,
			per_page: 2,
			last_page: 3
		});
	});

	it('counts live invitations next to the participants', () => {
		expect(parseClassroom(getLearnFixture('classroom-show-roster').body)).toMatchObject({
			participants_count: 2,
			invitations_count: 2,
			expired_invitations_count: 1,
			max_participants: 10
		});
		const full = parseClassroom(getLearnFixture('classroom-show-full').body);
		expect(full.participants_count + full.invitations_count).toBe(full.max_participants);
	});

	it('reads an API without invitations as having none', () => {
		const { data } = getLearnFixture('classroom-show').body as { data: Record<string, unknown> };
		delete data.invitations_count;
		delete data.expired_invitations_count;
		expect(parseClassroom({ data })).toMatchObject({
			invitations_count: 0,
			expired_invitations_count: 0
		});
		const invite = getLearnFixture('invite').body as { data: Record<string, unknown> };
		delete invite.data.kind;
		delete invite.data.student_number_provided;
		expect(parseClassroomInvite(invite)).toMatchObject({
			kind: 'link',
			student_number_provided: null
		});
	});

	it('tells a class link from an invitation email', () => {
		expect(parseClassroomInvite(getLearnFixture('invite').body).kind).toBe('link');
		expect(parseClassroomInvite(getLearnFixture('invite-invitation').body).kind).toBe('invitation');
		// Whether the CSV row brought a NIM: never for a link, and never the NIM itself.
		expect(parseClassroomInvite(getLearnFixture('invite').body).student_number_provided).toBeNull();
		expect(
			parseClassroomInvite(getLearnFixture('invite-invitation').body).student_number_provided
		).toBe(true);
		expect(
			parseClassroomInvite(getLearnFixture('invite-invitation-no-nim').body).student_number_provided
		).toBe(false);
		expect(JSON.stringify(getLearnFixture('invite-invitation').body)).not.toContain('2207411004');
		expect(parseClassroomEnrollment(getLearnFixture('accept-invitation').body).source).toBe('csv');
	});

	it('reads every roster issue the API sends, name_invalid included', () => {
		const preview = parseRosterPreview(getLearnFixture('roster-preview-mixed').body);
		const issues = new Set(preview.rows.flatMap((row) => row.issues));
		expect([...issues].sort()).toEqual(
			[
				'already_invited',
				'duplicate_email',
				'duplicate_student_number',
				'email_invalid',
				'email_missing',
				'malformed',
				'name_invalid',
				'name_missing',
				'name_too_long',
				'student_number_invalid',
				'student_number_taken'
			].sort()
		);
		expect(preview).toMatchObject({ delimiter: ';', ready_count: 4, fits: true });
		const again = parseRosterPreview(getLearnFixture('roster-preview-again').body);
		expect(again.rows.map((row) => row.issues)).toEqual([
			['already_invited'],
			['already_invited'],
			['already_participant']
		]);
		expect(parseRosterPreview(getLearnFixture('roster-preview-not-fit').body)).toMatchObject({
			places_left: 1,
			fits: false
		});
	});

	it.each([
		['staff-update-last-teacher', 409, LEARN_ERROR_CODES.lastTeacher],
		['staff-remove-last-teacher', 409, LEARN_ERROR_CODES.lastTeacher],
		['staff-add-not-eligible', 422, LEARN_ERROR_CODES.staffNotEligible],
		['staff-update-not-eligible', 422, LEARN_ERROR_CODES.staffNotEligible],
		['staff-add-already', 409, LEARN_ERROR_CODES.alreadyStaff],
		['roster-invalid-header', 422, LEARN_ERROR_CODES.rosterInvalid],
		['roster-invalid-encoding', 422, LEARN_ERROR_CODES.rosterInvalid],
		['roster-invalid-empty', 422, LEARN_ERROR_CODES.rosterInvalid],
		['roster-invalid-too-many-rows', 422, LEARN_ERROR_CODES.rosterInvalid],
		['roster-import-rate-limited', 429, LEARN_ERROR_CODES.inviteRateLimited],
		['invitation-resend-rate-limited', 429, LEARN_ERROR_CODES.inviteRateLimited],
		['roster-import-full', 422, LEARN_ERROR_CODES.full],
		['invitation-resend-full', 422, LEARN_ERROR_CODES.full],
		['roster-import-email-off', 503, 'EMAIL_DELIVERY_UNAVAILABLE'],
		['accept-invitation-already-joined', 409, LEARN_ERROR_CODES.alreadyJoined]
	])('%s answers %i %s', (name, status, code) => {
		const error = errorFromLearnFixture(name);
		expect(error.status).toBe(status);
		expect(error.code).toBe(code);
	});

	it('reads the extra fields of the slice A2 refusals', () => {
		const lastTeacher = parseClassroomRefusal(
			'CLASSROOM_LAST_TEACHER',
			errorFromLearnFixture('staff-remove-last-teacher').details
		);
		expect(lastTeacher?.classroom_ids).toHaveLength(1);
		expect(
			['header', 'encoding', 'empty', 'too_many_rows'].map(
				(reason) =>
					parseClassroomRefusal(
						'CLASSROOM_ROSTER_INVALID',
						errorFromLearnFixture(`roster-invalid-${reason.replaceAll('_', '-')}`).details
					)?.reason
			)
		).toEqual(['header', 'encoding', 'empty', 'too_many_rows']);
		const limited = errorFromLearnFixture('roster-import-rate-limited');
		expect(parseClassroomRefusal('CLASSROOM_INVITE_RATE_LIMITED', limited.details)).toEqual({
			remaining: 2
		});
		expect(limited.retryAfterSeconds).toBe(86400);
		expect(
			parseClassroomRefusal(
				'CLASSROOM_INVITE_RATE_LIMITED',
				errorFromLearnFixture('invitation-resend-rate-limited').details
			)
		).toEqual({ remaining: 0 });
		expect(errorFromLearnFixture('roster-too-large').errors.file).toHaveLength(1);
		// A mentor and the flag-off answers carry no code.
		expect(errorFromLearnFixture('staff-add-forbidden')).toMatchObject({
			status: 403,
			code: undefined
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

describe('assignments (slice A3)', () => {
	it('reads the extra fields of each assignment refusal', () => {
		expect(
			parseClassroomRefusal(
				'ASSIGNMENT_LIMIT_REACHED',
				errorFromLearnFixture('assignment-create-limit').details
			)
		).toEqual({ limit: 50 });
		const taken = parseClassroomRefusal(
			'ASSIGNMENT_PROJECT_TAKEN',
			errorFromLearnFixture('project-link-taken').details
		);
		expect(taken?.assignment_id).toBe(parseAssignment(getLearnFixture('assignment-show').body).id);
		expect(
			parseClassroomRefusal(
				'ASSIGNMENT_PAST_DUE',
				errorFromLearnFixture('submission-past-due').details
			)
		).toEqual({ due_at: '2026-12-15T17:00:00+00:00' });
		expect(errorFromLearnFixture('checks-one-rate-limited').retryAfterSeconds).toBe(60);
	});

	it('sends no grade: progress has only technical fields', () => {
		const late = parseAssignmentProgress(getLearnFixture('submission-late').body);
		expect(late).toMatchObject({ status: 'healthy', submitted: true, late: true });
		const raw = (getLearnFixture('submission-late').body as { data: Record<string, unknown> }).data;
		expect(Object.keys(raw).some((key) => /grade|score|nilai/i.test(key))).toBe(false);
	});

	it('reads a round with every skip reason', () => {
		const reasons = parseCheckRequests(getLearnFixture('checks-round').body).map(
			(row) => row.reason
		);
		expect(new Set(reasons)).toEqual(
			new Set([null, 'sleeping', 'rate_limited', 'not_running', 'no_project'])
		);
	});
});

describe('finding the class from a class seat (sakala-api #236)', () => {
	it('puts the class on every class seat and nothing on other workspaces', () => {
		const workspaces = parseWorkspaceList(getLearnFixture('workspaces-student-assignments').body);
		expect(workspaces.map((item) => [item.type, item.classroom?.name ?? null])).toEqual([
			['personal', null],
			['class_seat', 'Kelas singkat'],
			['class_seat', 'Pemrograman Web A']
		]);
		const seat = workspaces.find((item) => item.classroom?.name === 'Pemrograman Web A');
		expect(seat?.classroom).toMatchObject({
			status: 'active',
			ends_at: '2027-02-12T17:00:00+00:00'
		});
		const assignment = parseAssignment(getLearnFixture('assignment-show').body);
		expect(seat?.classroom?.id).toBe(assignment.classroom_id);
	});

	it('names the class in CLASSROOM_ALREADY_JOINED', () => {
		const details = parseClassroomRefusal(
			'CLASSROOM_ALREADY_JOINED',
			errorFromLearnFixture('accept-already-joined').details
		);
		expect(details?.classroom_id).toBe(
			parseClassroomEnrollment(getLearnFixture('accept').body).classroom_id
		);
	});

	it('sends the repository and branch with the progress, and 404 for a missing participant', () => {
		const row = getAssignmentParticipantRow(getLearnFixture('assignment-participant').body);
		expect(row.progress.project).toMatchObject({
			repository_url: 'https://github.com/eko/profil-eko',
			branch: 'main'
		});
		expect(errorFromLearnFixture('assignment-participant-missing').status).toBe(404);
		expect(errorFromLearnFixture('assignment-create-archived').code).toBe(
			LEARN_ERROR_CODES.archived
		);
	});
});

describe('the end of a class, the move, and the pilot metrics (slices A4 to A6)', () => {
	it('tells a seat that stays from one that ends or was taken out', () => {
		const [, , active] = parseWorkspaceList(getLearnFixture('workspaces-student-lifecycle').body);
		const ended = parseWorkspaceList(getLearnFixture('workspaces-student-ended').body).find(
			(workspace) => workspace.classroom?.status === 'archived'
		);
		const removed = parseWorkspaceList(getLearnFixture('workspaces-student-removed').body).find(
			(workspace) => workspace.type === 'class_seat'
		);
		expect(active?.classroom).toMatchObject({ seat_status: 'active', seat_deletes_at: null });
		expect(ended?.classroom?.purge_at).toBeTruthy();
		expect(ended?.classroom?.seat_deletes_at).toBe(ended?.classroom?.purge_at);
		expect(removed?.classroom).toMatchObject({ status: 'active', seat_status: 'removed' });
		expect(removed?.classroom?.seat_deletes_at).toBeTruthy();
	});

	it('reads an older seat without the end-of-class fields as one that stays', () => {
		const [seat] = parseWorkspaceList({
			data: [
				{
					...(getLearnFixture('workspaces-student').body as { data: object[] }).data[1],
					classroom: { id: 'c', name: 'Kelas', status: 'active', ends_at: '2027-01-01T00:00:00Z' }
				}
			]
		});
		expect(seat.classroom).toMatchObject({
			purge_at: null,
			seat_status: 'active',
			seat_deletes_at: null
		});
	});

	it('reads the dates of an archived, admin-ended, and purged class', () => {
		expect(parseClassroom(getLearnFixture('classroom-show-archived').body)).toMatchObject({
			status: 'archived',
			ended_by_admin_at: null,
			purged_at: null
		});
		expect(
			parseClassroom(getLearnFixture('classroom-show-ended-by-admin').body).ended_by_admin_at
		).toBeTruthy();
		expect(parseClassroom(getLearnFixture('classroom-show-purged').body)).toMatchObject({
			status: 'purged',
			participants_count: 0
		});
	});

	it('reads every refusal of the move with its fields', () => {
		const quota = errorFromLearnFixture('project-move-quota');
		expect(quota.code).toBe(LEARN_ERROR_CODES.moveQuotaExceeded);
		expect(
			parseClassroomRefusal('PROJECT_MOVE_QUOTA_EXCEEDED', quota.details)?.resources.map(
				(item) => item.resource
			)
		).toEqual(['projects', 'active_containers', 'database_storage_mb']);
		const reasons = ['deployment', 'shared', 'name'].map(
			(name) =>
				parseClassroomRefusal(
					'PROJECT_MOVE_BLOCKED',
					errorFromLearnFixture(`project-move-blocked-${name}`).details
				)?.reason
		);
		expect(reasons).toEqual(['deployment_in_progress', 'resource_shared', 'name_taken']);
		expect(errorFromLearnFixture('project-moved').code).toBe(LEARN_ERROR_CODES.projectMoved);
	});

	it('reads the class limits, with the wait of the build limit', () => {
		const containers = errorFromLearnFixture('deploy-classroom-container-limit');
		expect(parseClassroomRefusal('CLASSROOM_CONTAINER_LIMIT', containers.details)).toEqual({
			limit: 3,
			in_use: 5
		});
		const builds = errorFromLearnFixture('deploy-classroom-build-limit');
		expect(builds.status).toBe(429);
		expect(builds.retryAfterSeconds).toBe(2400);
		expect(parseClassroomRefusal('CLASSROOM_BUILD_LIMIT', builds.details)).toEqual({
			limit: 2,
			in_use: 2
		});
	});

	it('puts the queue position on a deployment the node holds', () => {
		const { data } = parseDeploymentResponse(getLearnFixture('deployment-queued-position').body);
		expect(data).toMatchObject({ queue_state: 'assigned', queue_position: 3 });
	});

	it('counts moved participants and keeps what they submitted', () => {
		expect(
			parseAssignmentSummary(getLearnFixture('assignment-summary-moved').body).counts.moved
		).toBe(1);
		const [row] = parseAssignmentParticipantPage(
			getLearnFixture('assignment-participants-only-moved').body
		).data;
		expect(row.progress).toMatchObject({ status: 'moved', project: null, submitted: true });
		expect(row.progress.project_moved_at).toBeTruthy();
	});

	it('reads an assignment summary from before the move as none moved', () => {
		expect(parseAssignmentSummary(getLearnFixture('assignment-summary').body).counts.moved).toBe(0);
	});

	it('hides the counts of a snapshot of a small class', () => {
		const [snapshot] = parseSnapshotList(getLearnFixture('assignment-snapshots-suppressed').body);
		expect(snapshot).toMatchObject({ suppressed: true, counts: null, submitted_count: null });
		const [full] = parseSnapshotList(getLearnFixture('assignment-snapshots').body);
		expect(full.suppressed).toBe(false);
		expect(full.counts?.healthy).toBe(2);
	});

	it('opens the survey after the end, for a teacher who taught the class', () => {
		expect(parseClassroomSurvey(getLearnFixture('survey-not-open').body)).toMatchObject({
			is_open: false,
			eligible: true
		});
		expect(parseClassroomSurvey(getLearnFixture('survey-not-eligible').body)).toMatchObject({
			is_open: true,
			eligible: false
		});
		expect(parseClassroomSurvey(getLearnFixture('survey-answered').body)).toMatchObject({
			answered: true,
			reuse: 'maybe',
			technical_questions: 'fewer'
		});
		expect(
			parseClassroomRefusal(
				'CLASSROOM_SURVEY_NOT_OPEN',
				errorFromLearnFixture('survey-put-not-open').details
			)?.opens_at
		).toBeTruthy();
	});

	it('names a removed participant and when the seat goes', () => {
		const row = parseParticipant(getLearnFixture('participant-remove').body);
		expect(row.status).toBe('removed');
		expect(row.removed_at).toBeTruthy();
		expect(row.seat_deletes_at).toBeTruthy();
	});

	it('lists classes for admins with their staff, and a class without a teacher', () => {
		expect(parseAdminClassroom(getLearnFixture('admin-classroom-revoke-last').body).staff).toEqual(
			[]
		);
		expect(
			parseSnapshotTotals(getLearnFixture('admin-assignment-snapshot-totals').body)
				.suppressed_snapshots_count
		).toBe(1);
		const [answer] = parseAdminFeedbackList(
			getLearnFixture('admin-feedback-learn-pilot').body
		).data;
		expect(answer.survey).toMatchObject({ reuse: 'maybe', technical_questions: 'fewer' });
		expect(parseLimitProfile(getLearnFixture('admin-limit-profile-host').body)).toMatchObject({
			max_classrooms: 5,
			max_classroom_active_containers: 3
		});
	});
});
