import { describe, expect, it } from 'vitest';
import { parseClassroom } from '$lib/api/resources/classrooms';
import { parseSnapshotList, parseClassroomSurvey } from '$lib/api/resources/classroom-pilot';
import { parseWorkspaceList } from '$lib/api/resources/workspaces';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import {
	ARCHIVE_TOO_SHORT,
	SCHEDULE_COPY,
	SNAPSHOT_COPY,
	archiveDaysTooShort,
	canMoveToPersonal,
	classSeatRefusalMessage,
	classroomStage,
	classroomStageBadges,
	deriveSeatNotice,
	healthyPercent,
	moveRefusal,
	purgeDateIfEndedNow,
	projectSeatDeployClosedReason,
	removeErrorMessage,
	seatDeployClosedReason,
	scheduleErrorMessage,
	scheduleState,
	snapshotFor,
	snapshotSentence,
	surveyErrorMessage,
	surveyOffered,
	validateArchiveDays,
	validateNewEndDate,
	validateSurvey
} from './lifecycle';

const DAY = 24 * 60 * 60 * 1000;

function seat(name: string) {
	const workspaces = parseWorkspaceList(getLearnFixture(name).body);
	return workspaces.filter((workspace) => workspace.type === 'class_seat');
}

const classroom = (name: string) => parseClassroom(getLearnFixture(name).body);

describe('the banner of a class seat', () => {
	it('says nothing while the class runs and its end is far', () => {
		const [, active] = seat('workspaces-student-lifecycle');
		expect(deriveSeatNotice(active.classroom, Date.parse('2026-12-01T03:00:00Z'))).toBeNull();
	});

	it('warns a week before the end, without a deletion date yet', () => {
		const [, active] = seat('workspaces-student-lifecycle');
		const notice = deriveSeatNotice(active.classroom, Date.parse('2027-02-08T00:00:00Z'));
		expect(notice).toMatchObject({ kind: 'ending', tone: 'info', deletesAt: null });
		expect(notice?.title).toMatch(/^Kelas selesai /);
	});

	it('says the class ended and when the seat goes', () => {
		const ended = seat('workspaces-student-ended').find(
			(workspace) => workspace.classroom?.status === 'archived'
		);
		const notice = deriveSeatNotice(ended?.classroom ?? null);
		expect(notice).toMatchObject({
			kind: 'ended',
			title: 'Kelas selesai',
			deletesAt: '2027-01-05T03:00:00+00:00'
		});
		expect(notice?.body).toMatch(/Pindahkan proyek yang ingin kamu simpan/);
	});

	it('tells a removed participant first, even while the class runs', () => {
		const [removed] = seat('workspaces-student-removed');
		const notice = deriveSeatNotice(removed.classroom, Date.parse('2026-12-02T05:00:00Z'));
		expect(notice).toMatchObject({ kind: 'removed', deletesAt: '2026-12-16T04:00:00+00:00' });
	});

	it('treats a class past its end as ended before the sweep archives it', () => {
		const notice = deriveSeatNotice(
			{
				status: 'active',
				ends_at: '2026-12-01T00:00:00Z',
				seat_status: 'active',
				seat_deletes_at: null
			},
			Date.parse('2026-12-01T00:30:00Z')
		);
		expect(notice?.kind).toBe('ended');
		expect(notice?.body).toMatch(/akan dihapus/);
	});

	it('offers the move only to the owner of a class seat', () => {
		expect(canMoveToPersonal({ type: 'class_seat', role: 'owner' })).toBe(true);
		expect(canMoveToPersonal({ type: 'class_seat', role: 'viewer' })).toBe(false);
		expect(canMoveToPersonal({ type: 'personal', role: 'owner' })).toBe(false);
		expect(canMoveToPersonal(null)).toBe(false);
	});
});

describe('a refused move', () => {
	it('lists every limit that does not fit, in words', () => {
		const refusal = moveRefusal(errorFromLearnFixture('project-move-quota'));
		expect(refusal.items).toEqual([
			{ key: 'projects', label: 'Proyek', detail: 'terpakai 1 dari 1, butuh 1' },
			{
				key: 'active_containers',
				label: 'Aplikasi berjalan',
				detail: 'terpakai 0 dari 0, butuh 1'
			},
			{
				key: 'database_storage_mb',
				label: 'Penyimpanan database (MB)',
				detail: 'terpakai 0 dari 5, butuh 12'
			}
		]);
		expect(refusal.message).toMatch(/belum ada yang dipindahkan/);
	});

	it('says what to do for each blocked reason', () => {
		expect(moveRefusal(errorFromLearnFixture('project-move-blocked-deployment')).message).toBe(
			'Proyek ini sedang di-deploy. Pindahkan setelah deployment-nya selesai.'
		);
		expect(moveRefusal(errorFromLearnFixture('project-move-blocked-shared')).message).toBe(
			'Database profil-db juga dipakai proyek lain di ruang ini, jadi tidak bisa ikut pindah. Lepaskan dari proyek lain itu dulu.'
		);
		expect(moveRefusal(errorFromLearnFixture('project-move-blocked-name')).message).toBe(
			'Workspace pribadimu sudah punya database bernama profil-db. Ganti salah satu namanya dulu.'
		);
		expect(moveRefusal(errorFromLearnFixture('project-move-forbidden')).message).toMatch(
			/pemilik ruang kelas/
		);
	});
});

describe('deploying and creating in a class seat', () => {
	it('closes deploys once the class ended or the participant was taken out, not before', () => {
		const [, active] = seat('workspaces-student-lifecycle');
		// A week before the end, the notice warns but deploys stay open.
		expect(seatDeployClosedReason(active.classroom, Date.parse('2027-02-08T00:00:00Z'))).toBeNull();
		expect(seatDeployClosedReason(null)).toBeNull();
		const ended = seat('workspaces-student-ended').find(
			(workspace) => workspace.classroom?.status === 'archived'
		);
		expect(seatDeployClosedReason(ended?.classroom ?? null)).toBe(
			'Kelas sudah selesai, jadi deploy di ruang ini ditutup.'
		);
		const [removed] = seat('workspaces-student-removed');
		expect(seatDeployClosedReason(removed.classroom, Date.parse('2026-12-02T05:00:00Z'))).toBe(
			'Kamu dikeluarkan dari kelas ini, jadi deploy di ruang ini ditutup.'
		);
	});

	it('gives the reason to the seat owner only, never to staff who read the seat', () => {
		const workspaces = parseWorkspaceList(getLearnFixture('workspaces-student-ended').body);
		const ended = workspaces.find((workspace) => workspace.classroom?.status === 'archived');
		if (!ended) throw new Error('fixture without an ended seat');
		const target = { id: ended.id, type: ended.type };
		expect(projectSeatDeployClosedReason(target, workspaces)).toMatch(/Kelas sudah selesai/);
		// A teacher or mentor holds the seat as a viewer: no deploy controls, so no sentence either.
		expect(projectSeatDeployClosedReason(target, [{ ...ended, role: 'viewer' }])).toBeNull();
		// A site admin does not hold the seat at all.
		expect(projectSeatDeployClosedReason(target, [])).toBeNull();
		expect(projectSeatDeployClosedReason({ id: 'x', type: 'personal' }, workspaces)).toBeNull();
	});

	it('names each class refusal, with the wait of the build limit', () => {
		expect(classSeatRefusalMessage(errorFromLearnFixture('deploy-classroom-container-limit'))).toBe(
			'Kelas ini sedang menjalankan aplikasi sebanyak batasnya (5 dari 3). Aplikasi peserta yang tidak dibuka tidur sendiri, jadi coba lagi beberapa menit lagi.'
		);
		expect(classSeatRefusalMessage(errorFromLearnFixture('deploy-classroom-build-limit'))).toBe(
			'Kelas ini sudah memakai semua jatah build-nya (2 build per jam). Coba deploy lagi dalam 40 menit.'
		);
		expect(classSeatRefusalMessage(errorFromLearnFixture('deploy-classroom-archived'))).toMatch(
			/sudah selesai/
		);
		expect(classSeatRefusalMessage(errorFromLearnFixture('project-create-removed'))).toMatch(
			/dikeluarkan/
		);
		// Redeploy is off in a closed seat, so this one only meets a Console whose list is stale.
		expect(classSeatRefusalMessage(errorFromLearnFixture('deploy-participant-removed'))).toMatch(
			/dikeluarkan dari kelas ini, jadi ruang kelasnya tidak menerima deploy/
		);
		expect(classSeatRefusalMessage(errorFromLearnFixture('project-moved'))).toMatch(
			/baru saja dipindahkan/
		);
		expect(classSeatRefusalMessage(errorFromLearnFixture('survey-mentor'))).toBeNull();
		expect(classSeatRefusalMessage(new Error('x'))).toBeNull();
	});
});

describe('the state of a class for its teachers', () => {
	it('names each stage, with the archive date and the admin mark', () => {
		const now = Date.parse('2026-12-06T04:00:00Z');
		expect(classroomStageBadges(classroom('classroom-show-lifecycle'), now)).toEqual([
			{ key: 'stage', label: 'Aktif', tone: 'success' }
		]);
		expect(classroomStageBadges(classroom('classroom-show-archived'), now)[0].label).toMatch(
			/^Arsip sampai /
		);
		expect(
			classroomStageBadges(classroom('classroom-show-ended-by-admin'), now).map((b) => b.label)
		).toContain('Diakhiri admin');
		expect(classroomStageBadges(classroom('classroom-show-purged'), now)[0].label).toBe(
			'Data peserta dihapus'
		);
		expect(classroomStage({ status: 'active', ends_at: '2026-12-01T00:00:00Z' }, now)).toBe(
			'ending'
		);
	});

	it('lets a teacher end a running class and change its dates', () => {
		const state = scheduleState(
			classroom('classroom-show-lifecycle'),
			Date.parse('2026-12-01T04:00:00Z')
		);
		expect(state).toMatchObject({
			canEnd: true,
			readOnly: false,
			endDate: { editable: true, reason: null },
			archiveDays: { editable: true }
		});
	});

	it('keeps the end date of a class an admin ended, and says why', () => {
		const state = scheduleState(
			classroom('classroom-show-ended-by-admin'),
			Date.parse('2026-12-06T04:00:00Z')
		);
		expect(state.endDate).toEqual({ editable: false, reason: SCHEDULE_COPY.endedByAdmin });
		expect(state.archiveDays.editable).toBe(true);
		expect(state.canEnd).toBe(false);
	});

	it('closes the dates once the purge started, and everything once purged', () => {
		const archived = classroom('classroom-show-archived');
		const pastPurge = Date.parse(archived.purge_at ?? '') + DAY;
		expect(scheduleState(archived, pastPurge).endDate.reason).toBe(SCHEDULE_COPY.purgeStarted);
		expect(scheduleState(classroom('classroom-show-purged'))).toMatchObject({
			readOnly: true,
			canEnd: false,
			endDate: { editable: false }
		});
	});

	it('shows a mentor the dates without any action', () => {
		const mentor = { ...classroom('classroom-show-lifecycle'), role: 'mentor' };
		expect(scheduleState(mentor, Date.parse('2026-12-01T04:00:00Z'))).toMatchObject({
			canEnd: false,
			readOnly: true,
			endDate: { editable: false, reason: null }
		});
	});

	it('works out the purge date of ending now', () => {
		const now = Date.parse('2026-12-06T03:00:00Z');
		expect(purgeDateIfEndedNow({ archive_days: 30 }, now)).toBe('2027-01-05T03:00:00.000Z');
	});

	it('checks a new end date and archive period like the API', () => {
		const now = new Date('2026-12-06T03:00:00Z');
		expect(validateNewEndDate('', now)).not.toBeNull();
		expect(validateNewEndDate('2026-12-01', now)).not.toBeNull();
		expect(validateNewEndDate('2028-01-01', now)).not.toBeNull();
		expect(validateNewEndDate('2026-12-20', now)).toBeNull();
		expect(validateArchiveDays(6)).not.toBeNull();
		expect(validateArchiveDays(91)).not.toBeNull();
		expect(validateArchiveDays(30)).toBeNull();
		const archived = classroom('classroom-show-archived');
		expect(archiveDaysTooShort(archived, 7, Date.parse('2026-12-20T03:00:00Z'))).toBe(true);
		expect(archiveDaysTooShort(archived, 45, Date.parse('2026-12-20T03:00:00Z'))).toBe(false);
	});

	it('says each refused change in the Console words', () => {
		const fallback = 'gagal';
		expect(
			scheduleErrorMessage(errorFromLearnFixture('classroom-update-ended-by-admin'), fallback)
		).toBe(SCHEDULE_COPY.endedByAdmin);
		expect(
			scheduleErrorMessage(errorFromLearnFixture('classroom-update-purge-started'), fallback)
		).toBe(SCHEDULE_COPY.purgeStarted);
		expect(scheduleErrorMessage(errorFromLearnFixture('classroom-update-purged'), fallback)).toBe(
			SCHEDULE_COPY.purgedNote
		);
		expect(
			scheduleErrorMessage(errorFromLearnFixture('classroom-update-archive-days-invalid'), fallback)
		).toBe(ARCHIVE_TOO_SHORT);
		expect(scheduleErrorMessage(errorFromLearnFixture('classroom-end-archived'), fallback)).toBe(
			'Kelas ini sudah selesai.'
		);
	});

	it('says a participant who is no longer active was already taken out', () => {
		expect(removeErrorMessage(errorFromLearnFixture('participant-remove-missing'))).toMatch(
			/sudah tidak aktif/
		);
	});
});

describe('deadline snapshots', () => {
	const [full] = parseSnapshotList(getLearnFixture('assignment-snapshots').body);
	const [small] = parseSnapshotList(getLearnFixture('assignment-snapshots-suppressed').body);

	it('matches the snapshot of the current deadline only', () => {
		const assignment = { id: full.assignment_id ?? '', due_at: full.due_at };
		expect(snapshotFor([small, full], assignment)).toBe(full);
		expect(snapshotFor([full], { ...assignment, due_at: '2026-12-09T17:00:00Z' })).toBeNull();
		// The same moment written another way still matches.
		expect(snapshotFor([full], { ...assignment, due_at: '2026-12-05T17:00:00.000Z' })).toBe(full);
	});

	it('says how many were healthy, or why a small class has no counts', () => {
		expect(snapshotSentence(full)).toBe('Saat tenggat: 2 dari 6 sehat');
		expect(snapshotSentence(small)).toBe(SNAPSHOT_COPY.suppressed);
		expect(healthyPercent(full)).toBe(33);
		expect(healthyPercent(small)).toBeNull();
	});
});

describe('the teacher survey', () => {
	it('is offered once open, only to a teacher who taught the class', () => {
		expect(surveyOffered(parseClassroomSurvey(getLearnFixture('survey-open').body))).toBe(true);
		expect(surveyOffered(parseClassroomSurvey(getLearnFixture('survey-not-open').body))).toBe(
			false
		);
		expect(surveyOffered(parseClassroomSurvey(getLearnFixture('survey-not-eligible').body))).toBe(
			false
		);
		expect(surveyOffered(undefined)).toBe(false);
	});

	it('asks for both answers and keeps the suggestion within its length', () => {
		expect(validateSurvey({ reuse: '', technical_questions: '', suggestion: '' })).toEqual({
			reuse: expect.any(String),
			technical_questions: expect.any(String)
		});
		expect(
			validateSurvey({ reuse: 'yes', technical_questions: 'fewer', suggestion: 'a'.repeat(2001) })
		).toEqual({ suggestion: expect.any(String) });
		expect(validateSurvey({ reuse: 'no', technical_questions: 'same', suggestion: '' })).toEqual(
			{}
		);
	});

	it('names the date the survey opens, and a teacher appointed too late', () => {
		expect(surveyErrorMessage(errorFromLearnFixture('survey-put-not-open'))).toMatch(
			/^Survei dibuka setelah kelas selesai, /
		);
		expect(surveyErrorMessage(errorFromLearnFixture('survey-put-not-eligible'))).toMatch(
			/sebelum kelas selesai/
		);
	});
});
