import { describe, expect, it } from 'vitest';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import {
	parseAssignmentProgress,
	parseAssignmentSummary,
	parseCheckRequests,
	parseParticipantAssignments,
	type AssignmentProgress
} from '$lib/api/resources/assignments';
import {
	ASSIGNMENT_FORM_COPY,
	assignmentErrorMessage,
	assignmentServerErrors,
	assignmentStatusView,
	checkRequestMessage,
	checkResultText,
	checkRoundMessage,
	deriveParticipantSteps,
	dueView,
	failureFigures,
	isValidCheckPath,
	localDateTimeToIso,
	moveAssignment,
	progressStatusLabel,
	statusCountItems,
	submitState,
	summaryLine,
	templateRepository,
	validateAssignmentForm
} from './assignments';

const captured = (name: string) =>
	getLearnFixture(name) as { status: number; body: Record<string, unknown> };
const refusal = errorFromLearnFixture;

const progress = (name: string) => parseAssignmentProgress(captured(name).body);
const NOW = Date.parse('2026-12-04T03:00:00Z');

describe('status labels', () => {
	it('names all six derived statuses, "Belum dicek" included, and any other as a general state', () => {
		expect(
			['healthy', 'unhealthy', 'failed', 'in_progress', 'unchecked', 'not_started'].map(
				(status) => assignmentStatusView(status).label
			)
		).toEqual(['Sehat', 'Tidak sehat', 'Gagal build', 'Men-deploy', 'Belum dicek', 'Belum mulai']);
		expect(assignmentStatusView('graded')).toEqual({
			label: 'Status lain',
			count: 'status lain',
			tone: 'muted'
		});
	});

	it('names the failure category of a build that failed elsewhere than build', () => {
		expect(progressStatusLabel({ status: 'failed', failure_category: 'timeout' })).toBe(
			'Gagal build · Timeout'
		);
		expect(progressStatusLabel({ status: 'failed', failure_category: 'build' })).toBe(
			'Gagal build'
		);
		expect(progressStatusLabel({ status: 'healthy', failure_category: null })).toBe('Sehat');
	});
});

describe('check results', () => {
	it('says what the URL answered, as a technical state', () => {
		expect(checkResultText({ result: 'passed', http_status: 200 }, '/health')).toBe(
			'Menjawab 200 di /health'
		);
		expect(checkResultText({ result: 'failed', http_status: 500 })).toBe('Menjawab 500');
		expect(checkResultText({ result: 'failed', http_status: 302 })).toBe(
			'Redirect 302 tidak diikuti'
		);
		expect(checkResultText({ result: 'unreachable', http_status: null }, '/')).toBe(
			'Tidak bisa dijangkau di /'
		);
	});
});

describe('"Periksa ulang"', () => {
	it('explains one queued or skipped participant', () => {
		const [queued] = parseCheckRequests(captured('checks-one').body);
		expect(checkRequestMessage(queued, 'Eko')).toBe(
			'Cek untuk Eko diantrekan. Hasilnya muncul dalam beberapa detik.'
		);
		for (const [reason, text] of [
			['sleeping', 'sedang tidur dan tidak dibangunkan'],
			['not_running', 'tidak sedang berjalan'],
			['no_project', 'belum ada proyek'],
			['rate_limited', 'baru saja dicek']
		]) {
			expect(checkRequestMessage({ ...queued, outcome: 'skipped', reason }, 'Eko')).toContain(text);
		}
	});

	it('counts a round by outcome and reason', () => {
		expect(checkRoundMessage(parseCheckRequests(captured('checks-round').body))).toBe(
			'Cek diantrekan untuk 5 peserta. Dilewati: 1 tidur, 1 baru saja dicek, 4 tidak berjalan, 1 belum menautkan proyek.'
		);
		expect(checkRoundMessage([])).toBe('Tidak ada cek yang diantrekan.');
	});

	it('reads retry_after from ASSIGNMENT_CHECK_RATE_LIMITED, for one project and for a round', () => {
		expect(assignmentErrorMessage(refusal('checks-one-rate-limited'), 'check')).toBe(
			'Proyek ini baru saja dicek. Coba lagi dalam 1 menit.'
		);
		const round = refusal('checks-round-rate-limited');
		expect(round.retryAfterSeconds).toBeGreaterThan(60);
		expect(assignmentErrorMessage(round, 'round')).toMatch(
			/^Cek semua peserta bisa dijalankan lagi dalam \d+ menit\./
		);
	});
});

describe('the summary', () => {
	const summary = parseAssignmentSummary(captured('assignment-summary').body);

	it('lists the six counts in toolbar order, zeros included', () => {
		expect(statusCountItems(summary.counts).map((item) => `${item.count} ${item.label}`)).toEqual([
			'4 sehat',
			'2 tidak sehat',
			'3 gagal build',
			'1 men-deploy',
			'1 belum dicek',
			'1 belum mulai'
		]);
	});

	it('shows the top build category and "Cek gagal" from counts.unhealthy as large numbers', () => {
		expect(failureFigures(summary).map(({ label, count }) => `${count} ${label}`)).toEqual([
			'2 Deployment gagal saat build',
			'2 Cek gagal, deploy berhasil'
		]);
		expect(
			failureFigures(parseAssignmentSummary(captured('assignment-summary-empty').body))
		).toEqual([]);
	});

	it('says one line per assignment', () => {
		expect(summaryLine(summary)).toBe('4 dari 12 sehat · 5 dikumpulkan · 1 terlambat');
	});
});

describe('participant steps', () => {
	const [withTemplate, withoutTemplate] = parseParticipantAssignments(
		captured('me-assignments-before').body
	).map((row) => row.assignment);

	it('starts at the template, and counts it done once a project is linked', () => {
		const states = (value: AssignmentProgress) =>
			deriveParticipantSteps(withTemplate, value).map((step) => `${step.id}:${step.state}`);
		expect(states(progress('submission-not-started'))).toEqual([
			'template:current',
			'project:upcoming',
			'deploy:upcoming',
			'submit:upcoming'
		]);
		expect(states(progress('project-link'))).toEqual([
			'template:done',
			'project:done',
			'deploy:current',
			'submit:upcoming'
		]);
		expect(states(progress('submission-healthy'))).toEqual([
			'template:done',
			'project:done',
			'deploy:done',
			'submit:current'
		]);
		expect(states(progress('submission-submit')).at(-1)).toBe('submit:done');
	});

	it('has no template step without a template, and numbers from 1', () => {
		const steps = deriveParticipantSteps(withoutTemplate, progress('submission-not-started'));
		expect(steps.map((step) => `${step.number}.${step.id}`)).toEqual([
			'1.project',
			'2.deploy',
			'3.submit'
		]);
	});
});

describe('"Kumpulkan"', () => {
	const assignment = { due_at: '2026-12-08T17:00:00+00:00', allows_late: true };

	it('stays open while the check failed, with one sentence', () => {
		const state = submitState(assignment, progress('submission-unhealthy'), NOW);
		expect(state.enabled).toBe(true);
		expect(state.note).toBe(
			'Cek terakhir gagal. Kamu tetap bisa mengumpulkan, dan pengajar melihat hasil ceknya.'
		);
		expect(submitState(assignment, progress('submission-in-progress'), NOW).enabled).toBe(true);
		expect(submitState(assignment, progress('submission-healthy'), NOW)).toEqual({
			enabled: true,
			note: null,
			warn: false,
			late: false
		});
	});

	it('closes without a project or a deployment, and says why', () => {
		expect(submitState(assignment, progress('submission-not-started'), NOW)).toMatchObject({
			enabled: false,
			note: 'Tautkan proyek dulu.'
		});
		expect(submitState(assignment, progress('project-link-not-deployed'), NOW)).toMatchObject({
			enabled: false
		});
	});

	it('marks a submission after the due date late, and closes when late work is refused', () => {
		const after = Date.parse('2026-12-09T03:00:00Z');
		expect(submitState(assignment, progress('submission-healthy'), after)).toMatchObject({
			enabled: true,
			late: true,
			note: 'Tenggat sudah lewat, jadi pengumpulan ini ditandai terlambat.'
		});
		expect(
			submitState({ ...assignment, allows_late: false }, progress('submission-healthy'), after)
		).toMatchObject({ enabled: false, late: false });
	});
});

describe('due dates', () => {
	it('reads as days, hours, or past', () => {
		expect(dueView('2026-12-08T17:00:00Z', NOW).label).toBe('5 hari lagi');
		expect(dueView('2026-12-04T08:00:00Z', NOW).label).toBe('5 jam lagi');
		expect(dueView('2026-12-04T03:30:00Z', NOW).label).toBe('Kurang dari 1 jam lagi');
		expect(dueView('2026-12-01T03:00:00Z', NOW)).toEqual({
			label: 'Tenggat lewat',
			tone: 'warning',
			past: true
		});
	});
});

describe('the check path, as the API checks it (AssignmentCheckPathTest)', () => {
	it.each([
		'/',
		'/health',
		'/api/v1/status',
		'/.well-known/health',
		'/a-b_c~d.e',
		"/a;b=c,d:e!f$g&h'i(j)k*l+m",
		'/caf%C3%A9',
		'/%41bc',
		'/health/',
		`/${'a'.repeat(199)}`
	])('accepts %s', (path) => expect(isValidCheckPath(path)).toBe(true));

	it.each([
		'',
		'health',
		'//evil.example/x',
		'http://evil.example/',
		'/http://evil.example',
		'/@evil.example',
		'/user@host',
		'/\\evil.example',
		'/a b',
		'/a\tb',
		'/a\nb',
		'/a\0b',
		'/a\x7Fb',
		'/health?x=1',
		'/health#top',
		'/a//b',
		'/.',
		'/..',
		'/a/../b',
		'/%2e%2e/admin',
		'/%2E%2E',
		'/.%2e',
		'/a%2fb',
		'/a%5cb',
		'/a%00',
		'/a%20b',
		'/a%40b',
		'/a%3fb',
		'/a%23b',
		'/%252e%252e',
		'/%zz',
		'/100%',
		'/café',
		'/<script>',
		'/a"b',
		`/${'a'.repeat(200)}`
	])('refuses %j', (path) => expect(isValidCheckPath(path)).toBe(false));
});

describe('the assignment form', () => {
	const now = new Date('2026-12-01T03:00:00Z');
	const endsAt = '2027-02-12T17:00:00+00:00';
	const valid = {
		title: 'Deploy halaman profil',
		description: 'Baris satu\nBaris dua',
		template: 'https://github.com/gmedia/sakala-examples/tree/main',
		checkPath: '/health',
		dueAt: '2026-12-08T23:59'
	};

	it('accepts a valid form and reads the template as owner/repo', () => {
		expect(validateAssignmentForm(valid, endsAt, now)).toEqual({});
		expect(templateRepository(valid.template)).toEqual({
			ok: true,
			value: 'gmedia/sakala-examples'
		});
		expect(templateRepository('  ')).toEqual({ ok: true, value: null });
	});

	it('says what is wrong under each field', () => {
		const errors = validateAssignmentForm(
			{
				title: '',
				description: 'x'.repeat(2001),
				template: 'gitlab.com/owner/repo',
				checkPath: '/health?x=1',
				dueAt: '2026-11-20T10:00'
			},
			endsAt,
			now
		);
		expect(errors.title).toBe(ASSIGNMENT_FORM_COPY.titleMissing);
		expect(errors.description).toBe(ASSIGNMENT_FORM_COPY.descriptionTooLong);
		expect(errors.template_repository).toContain('GitHub');
		expect(errors.check_path).toBe(ASSIGNMENT_FORM_COPY.checkPathInvalid);
		expect(errors.due_at).toBe(ASSIGNMENT_FORM_COPY.duePast);
	});

	it('refuses a due date after the class ends, invisible characters, and a missing date', () => {
		expect(
			validateAssignmentForm({ ...valid, dueAt: '2027-03-01T10:00' }, endsAt, now).due_at
		).toBe(ASSIGNMENT_FORM_COPY.dueAfterEnd);
		expect(validateAssignmentForm({ ...valid, title: 'Tugas‮1' }, endsAt, now).title).toBe(
			ASSIGNMENT_FORM_COPY.titleInvalid
		);
		expect(
			validateAssignmentForm({ ...valid, description: 'a\u0007b' }, endsAt, now).description
		).toBe(ASSIGNMENT_FORM_COPY.descriptionInvalid);
		expect(validateAssignmentForm({ ...valid, dueAt: '' }, endsAt, now).due_at).toBe(
			ASSIGNMENT_FORM_COPY.dueMissing
		);
		expect(localDateTimeToIso('2026-12-08T23:59')).toMatch(/^2026-12-0[89]T/);
	});

	it('puts the API refusals under their fields', () => {
		const errors = assignmentServerErrors(refusal('assignment-create-invalid'));
		expect(Object.keys(errors).sort()).toEqual([
			'check_path',
			'due_at',
			'template_repository',
			'title'
		]);
		expect(errors.check_path).toBe(ASSIGNMENT_FORM_COPY.checkPathInvalid);
		expect(assignmentServerErrors(refusal('assignment-create-path-invalid')).check_path).toBe(
			ASSIGNMENT_FORM_COPY.checkPathInvalid
		);
		expect(assignmentServerErrors(refusal('assignment-create-after-end')).due_at).toBeDefined();
	});
});

describe('every A3 refusal reads from code', () => {
	it.each([
		['assignment-create-limit', 'save', 'Kelas ini sudah punya 50 penugasan'],
		['project-link-invalid', 'link', 'bukan di ruang kelasmu'],
		['project-link-taken', 'link', 'penugasan "Deploy halaman profil"'],
		['submission-missing', 'submit', 'Tautkan proyek dulu'],
		['submission-nothing-deployed', 'submit', 'belum punya deployment'],
		['submission-past-due', 'submit', 'tidak menerima pengumpulan terlambat'],
		['checks-one-rate-limited', 'check', 'baru saja dicek'],
		['assignment-update-archived', 'save', 'sudah selesai, jadi penugasan tidak bisa ditambah'],
		['project-link-archived', 'link', 'sudah selesai, jadi proyek tidak bisa ditautkan'],
		['submission-archived', 'submit', 'sudah selesai, jadi proyek tidak bisa ditautkan'],
		['assignment-create-forbidden', 'save', 'Hanya pengajar kelas ini']
	] as const)('%s', (name, action, text) => {
		const shownId = (captured('assignment-show').body.data as { id: string }).id;
		const titles = (id: string) => (id === shownId ? 'Deploy halaman profil' : null);
		expect(assignmentErrorMessage(refusal(name), action, titles)).toContain(text);
	});

	it('names the other assignment only when known', () => {
		expect(assignmentErrorMessage(refusal('project-link-taken'), 'link')).toContain(
			'ditautkan ke penugasan lain'
		);
	});
});

describe('ordering', () => {
	it('moves one place and stops at the edges', () => {
		expect(moveAssignment(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
		expect(moveAssignment(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
		expect(moveAssignment(['a', 'b'], 'a', -1)).toBeNull();
		expect(moveAssignment(['a', 'b'], 'b', 1)).toBeNull();
	});
});
