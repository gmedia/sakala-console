import { expect, type Page, type Route } from '@playwright/test';
import { STUDENT, capturedLearn, classroom, mockStudentApi, mockTeacherApi } from './learn';

/*
 * Sakala Learn slices C3 and C4 (ADR-026): assignments for staff and participants, against the
 * responses captured from sakala-api main e1b96f0 (tests/fixtures/learn), kept in memory the way
 * the API keeps them (docs/LEARN.md#penugasan-irisan-a3).
 */

const data = <T>(name: string): T =>
	structuredClone(capturedLearn<{ data: T }>(name).body.data) as T;

export type MockAssignment = {
	id: string;
	classroom_id: string;
	title: string;
	description: string | null;
	template_repository: string | null;
	template_url: string | null;
	template_generate_url: string | null;
	check_path: string;
	due_at: string;
	allows_late: boolean;
	position: number;
	created_at: string | null;
	updated_at: string | null;
};
type Progress = Record<string, unknown> & {
	project: { id: string; name: string } | null;
	submitted: boolean;
	latest_deployment: unknown;
};
type Participant = {
	enrollment_id: string;
	account: { id: number; name: string; username: string } | null;
	student_number: string | null;
	progress: Progress;
};

export const capturedAssignments = () => data<MockAssignment[]>('assignments');
const [FIRST, SECOND, THIRD] = capturedAssignments();
/** "Deploy halaman profil": a template, `/health`, due 8 December 2026 00.00 WIB, late accepted. */
export const ASSIGNMENT = FIRST;
/** "API daftar buku": no template, due 16 December 2026 00.00 WIB, no late work. */
export const NO_LATE_ASSIGNMENT = SECOND;
export const LAST_ASSIGNMENT = THIRD;
/** The class of the captured assignments; its participants are twelve. */
export const ASSIGNMENT_CLASSROOM_ID = FIRST.classroom_id;
export const assignmentParticipants = () => data<Participant[]>('assignment-participants');
export const participantNamed = (username: string) =>
	assignmentParticipants().find((row) => row.account?.username === username)!;

const enrollment = data<{ seat_workspace: { id: string; name: string } }>('assignment-accept');
/** The participant's seat in the class of the captured assignments. */
export const ASSIGNMENT_SEAT = enrollment.seat_workspace;

/** Four days in, before the first due date: 4 December 2026, 10.00 WIB. */
export const BEFORE_DUE = new Date('2026-12-04T10:00:00+07:00');
/** After the first due date, before the second: 9 December 2026, 10.00 WIB. */
export const AFTER_FIRST_DUE = new Date('2026-12-09T10:00:00+07:00');
/** After the second due date, which takes no late work: 16 December 2026, 10.00 WIB. */
export const AFTER_SECOND_DUE = new Date('2026-12-16T10:00:00+07:00');

function fulfill(route: Route, status: number, body: unknown) {
	if (status === 204) return route.fulfill({ status });
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
const replay = (route: Route, name: string) => {
	const { status, body } = capturedLearn(name);
	return fulfill(route, status, body);
};
const pathOf = (route: Route) => new URL(route.request().url()).pathname;

function pageOf<T>(rows: T[], page: number, perPage: number) {
	const start = (page - 1) * perPage;
	const slice = rows.slice(start, start + perPage);
	return {
		data: slice,
		links: { first: null, last: null, prev: null, next: null },
		meta: {
			current_page: page,
			from: slice.length ? start + 1 : null,
			last_page: Math.max(1, Math.ceil(rows.length / perPage)),
			links: [],
			path: null,
			per_page: perPage,
			to: slice.length ? start + slice.length : null,
			total: rows.length
		}
	};
}

export type AssignmentCall = { method: string; path: string; body: unknown };

export type TeacherAssignmentOptions = {
	role?: 'teacher' | 'mentor';
	assignments?: MockAssignment[];
	/** A class nobody joined yet: empty summaries and lists. */
	noParticipants?: boolean;
	/** A captured refusal for creating, instead of the store. */
	createRefusal?: string;
	/** A captured refusal for changing, instead of the store. */
	updateRefusal?: string;
	/** The class ended a day before the clock. */
	ended?: boolean;
};

/**
 * Staff on the class of the captured assignments: the list, create, change, order, and delete;
 * the summary and participants of each; and "Periksa ulang" with both limits, which a second ask
 * reaches as the API does.
 */
export async function mockAssignmentTeacherApi(page: Page, options: TeacherAssignmentOptions = {}) {
	const { role = 'teacher', noParticipants = false } = options;
	const current = classroom({
		id: ASSIGNMENT_CLASSROOM_ID,
		role,
		participants_count: noParticipants ? 0 : 12,
		max_participants: 20,
		join_link_expires_at: '2026-12-14T03:00:00+00:00',
		...(options.ended ? { ends_at: '2026-12-01T17:00:00+00:00' } : {})
	});
	await mockTeacherApi(page, { classrooms: [current], participants: [] });

	const assignments = options.assignments ?? capturedAssignments();
	const calls: AssignmentCall[] = [];
	const checked = new Set<string>();
	let rounds = 0;
	let created = 0;

	const record = (route: Route) => {
		const request = route.request();
		const raw = request.postData();
		calls.push({
			method: request.method(),
			path: pathOf(route).replace(/^.*\/api\/v1\//, ''),
			body: raw ? JSON.parse(raw) : null
		});
	};

	await page.route(/\/api\/v1\/app\/classrooms\/[^/]+\/assignments(\/order)?$/, (route) => {
		record(route);
		const method = route.request().method();
		if (method === 'GET') {
			return fulfill(route, 200, {
				data: assignments.map((item, index) => ({ ...item, position: index + 1 }))
			});
		}
		if (method === 'PUT') {
			const { assignment_ids: ids } = route.request().postDataJSON() as {
				assignment_ids: string[];
			};
			const byId = new Map(assignments.map((item) => [item.id, item]));
			assignments.splice(0, assignments.length, ...ids.map((id) => byId.get(id)!));
			return fulfill(route, 204, null);
		}
		if (options.createRefusal) return replay(route, options.createRefusal);
		const body = route.request().postDataJSON() as Partial<MockAssignment>;
		const repository = body.template_repository ?? null;
		const fresh: MockAssignment = {
			...data<MockAssignment>('assignment-create'),
			id: `01a22fb0-0000-7000-8000-${String(++created).padStart(12, '0')}`,
			classroom_id: ASSIGNMENT_CLASSROOM_ID,
			title: String(body.title),
			description: body.description ?? null,
			template_repository: repository,
			template_url: repository ? `https://github.com/${repository}` : null,
			template_generate_url: repository ? `https://github.com/${repository}/generate` : null,
			check_path: body.check_path ?? '/',
			due_at: String(body.due_at),
			allows_late: body.allows_late ?? true,
			position: assignments.length + 1
		};
		assignments.push(fresh);
		return fulfill(route, 201, { data: fresh });
	});

	await page.route(/\/api\/v1\/app\/assignments\/[^/]+(\/.*)?$/, (route) => {
		record(route);
		const method = route.request().method();
		const [, , id, sub, enrollmentId, rest] = pathOf(route)
			.replace(/^.*\/api\/v1\//, '')
			.split('/');
		const index = assignments.findIndex((item) => item.id === id);
		if (index < 0) return fulfill(route, 404, { message: 'Data tidak ditemukan.' });
		const assignment = assignments[index];
		const captured = assignment.id === FIRST.id ? '' : assignment.id === SECOND.id ? '-b' : '-c';

		if (!sub) {
			if (method === 'DELETE') {
				assignments.splice(index, 1);
				return fulfill(route, 204, null);
			}
			if (method === 'PATCH') {
				if (options.updateRefusal) return replay(route, options.updateRefusal);
				assignments[index] = { ...assignment, ...(route.request().postDataJSON() as object) };
				return fulfill(route, 200, { data: assignments[index] });
			}
			return fulfill(route, 200, { data: assignment });
		}
		if (sub === 'summary') {
			if (noParticipants) {
				return fulfill(route, 200, {
					data: { ...data<object>('assignment-summary-empty'), assignment_id: id }
				});
			}
			const name =
				captured === '-b'
					? 'assignment-summary-b'
					: captured === '-c'
						? 'assignment-summary-c'
						: 'assignment-summary';
			return fulfill(route, 200, { data: { ...data<object>(name), assignment_id: id } });
		}
		if (sub === 'participants' && enrollmentId && !rest) {
			const row = assignmentParticipants().find((item) => item.enrollment_id === enrollmentId);
			return row
				? fulfill(route, 200, { data: row })
				: replay(route, 'assignment-participant-missing');
		}
		if (sub === 'participants' && enrollmentId) {
			const username = assignmentParticipants().find((row) => row.enrollment_id === enrollmentId)
				?.account?.username;
			if (username === 'eko') return replay(route, 'participant-checks');
			if (username === 'fajar') return replay(route, 'participant-checks-redirect');
			return replay(route, 'participant-checks-empty');
		}
		if (sub === 'participants') {
			const query = new URL(route.request().url()).searchParams;
			const rows = noParticipants
				? []
				: data<Participant[]>(
						captured === '-b' ? 'assignment-participants-b' : 'assignment-participants'
					);
			const status = query.get('status');
			const filtered = status ? rows.filter((row) => row.progress.status === status) : rows;
			return fulfill(
				route,
				200,
				pageOf(filtered, Number(query.get('page') ?? 1), Number(query.get('per_page') ?? 25))
			);
		}
		if (sub === 'checks') {
			const { enrollment_id: one } = (route.request().postDataJSON() ?? {}) as {
				enrollment_id?: string;
			};
			if (one) {
				if (checked.has(one)) return replay(route, 'checks-one-rate-limited');
				checked.add(one);
				const [row] = data<object[]>('checks-one');
				return fulfill(route, 202, { data: [{ ...row, enrollment_id: one }] });
			}
			if (rounds++ > 0) return replay(route, 'checks-round-rate-limited');
			return replay(route, 'checks-round');
		}
		return fulfill(route, 404, { message: 'Data tidak ditemukan.' });
	});

	return { calls, assignments, classroom: current };
}

export type StudentStage = 'fresh' | 'unhealthy' | 'submitted' | 'late';

export type StudentAssignmentOptions = {
	stage?: StudentStage;
	/** The API's clock, which decides late and past due; the page's own clock is set apart. */
	now: Date;
	/** Override the first assignment, such as a description with markup in it. */
	first?: Partial<MockAssignment>;
	/** The API refuses linking and submitting as archived, while the seat still says active. */
	ended?: boolean;
	/** The seat's class says it ended a day before the clock (`classroom.ends_at`). */
	classEnded?: boolean;
	/** A fresh browser: nothing in localStorage, so the personal workspace is active. */
	freshBrowser?: boolean;
	/** The teacher made no assignment yet. */
	empty?: boolean;
};

/**
 * The participant Dewi in the class of the captured assignments: her seat with two projects, her
 * own progress on each assignment, linking, and "Kumpulkan", with the same refusals as the API.
 */
export async function mockAssignmentStudentApi(page: Page, options: StudentAssignmentOptions) {
	const { stage = 'fresh' } = options;
	await mockStudentApi(page, { signedIn: true, joined: true });
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) => {
		const { status, body } = capturedLearn<{ data: { classroom: { ends_at: string } | null }[] }>(
			'workspaces-student-assignments'
		);
		if (options.classEnded) {
			const ended = new Date(options.now.getTime() - 24 * 60 * 60 * 1000).toISOString();
			for (const item of body.data) if (item.classroom) item.classroom.ends_at = ended;
		}
		return fulfill(route, status, body);
	});
	await page.route(/\/api\/v1\/app\/projects\?.*workspace_id=/, (route) =>
		replay(route, 'seat-projects')
	);
	if (!options.freshBrowser) {
		await page.addInitScript(([key, seat]) => localStorage.setItem(key, seat), [
			`sakala.active-workspace.${STUDENT.id}`,
			ASSIGNMENT_SEAT.id
		] as const);
	}

	const assignments = options.empty ? [] : capturedAssignments();
	if (options.first && assignments[0]) assignments[0] = { ...assignments[0], ...options.first };
	const notStarted = data<Progress>('submission-not-started');
	const progress = new Map<string, Progress>(
		assignments.map((item) => [item.id, structuredClone(notStarted)])
	);
	if (stage !== 'fresh') {
		const rows = data<{ assignment: MockAssignment; progress: Progress }[]>(
			stage === 'late' ? 'me-assignments-late' : 'me-assignments'
		);
		for (const row of rows) progress.set(row.assignment.id, row.progress);
		if (stage === 'unhealthy') {
			progress.set(FIRST.id, data<Progress>('submission-unhealthy'));
		}
	}
	const projects = data<{ id: string; name: string }[]>('seat-projects');
	const profil = projects.find((item) => item.name === 'Profil Dewi')!;
	const calls: AssignmentCall[] = [];

	await page.route(/\/api\/v1\/app\/classrooms\/[^/]+(\/.*)?$/, (route) => {
		if (pathOf(route).endsWith('/me/assignments')) {
			return fulfill(route, 200, {
				data: assignments.map((assignment) => ({
					assignment,
					progress: progress.get(assignment.id)
				}))
			});
		}
		// The class itself is for its staff.
		return fulfill(route, 403, { message: 'This action is unauthorized.' });
	});

	await page.route(/\/api\/v1\/app\/assignments\/[^/]+(\/.*)?$/, (route) => {
		const request = route.request();
		const method = request.method();
		const [, , id, sub, rest] = pathOf(route)
			.replace(/^.*\/api\/v1\//, '')
			.split('/');
		calls.push({
			method,
			path: pathOf(route).replace(/^.*\/api\/v1\//, ''),
			body: request.postData() ? request.postDataJSON() : null
		});
		const assignment = assignments.find((item) => item.id === id);
		if (!assignment) return fulfill(route, 404, { message: 'Data tidak ditemukan.' });
		const mine = progress.get(id)!;

		if (!sub) return fulfill(route, 200, { data: assignment });
		if (sub === 'submission' && rest === 'checks') {
			// Only the checks up to the progress's own last one, so the history matches the stage.
			const last = (mine.last_check as { checked_at: string } | null)?.checked_at;
			const checks = data<{ checked_at: string }[]>('submission-checks').filter(
				(check) => last && check.checked_at <= last
			);
			return fulfill(route, 200, { data: mine.project ? checks : [] });
		}
		if (sub === 'project') {
			if (options.ended) return replay(route, 'project-link-archived');
			const { project_id: projectId } = request.postDataJSON() as { project_id: string };
			const project = projects.find((item) => item.id === projectId);
			if (!project) return replay(route, 'project-link-invalid');
			const other = [...progress].find(
				([otherId, value]) => otherId !== id && value.project?.id === projectId
			);
			if (other) {
				const { status, body } = capturedLearn<Record<string, unknown>>('project-link-taken');
				return fulfill(route, status, { ...body, assignment_id: other[0] });
			}
			const linked = data<Progress>(
				project.id === profil.id ? 'project-link' : 'project-link-not-deployed'
			);
			progress.set(id, linked);
			return fulfill(route, 200, { data: linked });
		}
		if (sub === 'submission' && method === 'POST') {
			if (options.ended) return replay(route, 'submission-archived');
			if (!mine.project) return replay(route, 'submission-missing');
			const past = options.now.getTime() > Date.parse(assignment.due_at);
			if (past && !assignment.allows_late) {
				const { status, body } = capturedLearn<Record<string, unknown>>('submission-past-due');
				return fulfill(route, status, { ...body, due_at: assignment.due_at });
			}
			if (!mine.latest_deployment) return replay(route, 'submission-nothing-deployed');
			const submitted = data<Progress>(past ? 'submission-late' : 'submission-submit');
			progress.set(id, submitted);
			return fulfill(route, 200, { data: submitted });
		}
		if (sub === 'submission') return fulfill(route, 200, { data: mine });
		return fulfill(route, 404, { message: 'Data tidak ditemukan.' });
	});

	return { calls, assignments, progress };
}

/** Opens the participant's assignment page and waits for its steps. */
export async function openStudentAssignment(page: Page, assignmentId: string) {
	await page.goto(`/kelas/${ASSIGNMENT_CLASSROOM_ID}/penugasan/${assignmentId}`);
	await expect(page.getByTestId('participant-steps')).toBeVisible();
}

/** Opens the staff summary of an assignment and waits for its table. */
export async function openSummary(page: Page, assignmentId = ASSIGNMENT.id) {
	await page.goto(`/kelas/${ASSIGNMENT_CLASSROOM_ID}/penugasan/${assignmentId}`);
	await expect(page.getByTestId('status-counts')).toBeVisible();
}

const teacherAt = async (page: Page, options: TeacherAssignmentOptions = {}) => {
	await page.clock.setFixedTime(BEFORE_DUE);
	return mockAssignmentTeacherApi(page, options);
};
const studentAt = async (
	page: Page,
	now: Date,
	options: Omit<StudentAssignmentOptions, 'now'> = {}
) => {
	await page.clock.setFixedTime(now);
	return mockAssignmentStudentApi(page, { ...options, now });
};
const base = `/kelas/${ASSIGNMENT_CLASSROOM_ID}/penugasan`;

/**
 * Every new assignment page and state, opened the way a person would. The screenshots and the
 * accessibility floor (page-templates.spec.ts) walk this list.
 */
export const ASSIGNMENT_PAGES: Record<string, (page: Page) => Promise<void>> = {
	'penugasan-kosong': async (page) => {
		await teacherAt(page, { assignments: [] });
		await page.goto(base);
		await expect(page.getByText('Belum ada penugasan')).toBeVisible();
	},
	'penugasan-daftar': async (page) => {
		await teacherAt(page);
		await page.goto(base);
		await expect(page.getByTestId('assignment-summary-line').first()).toBeVisible();
	},
	'penugasan-daftar-mentor': async (page) => {
		await teacherAt(page, { role: 'mentor' });
		await page.goto(base);
		await expect(page.getByTestId('assignment-row').first()).toBeVisible();
	},
	'penugasan-baru': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/baru`);
		await expect(page.getByLabel('Judul')).toBeVisible();
	},
	'penugasan-baru-error': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/baru`);
		await page.getByLabel('Path cek').fill('/health?x=1');
		await page.getByRole('button', { name: 'Buat penugasan' }).click();
		await expect(page.getByLabel('Judul')).toBeFocused();
	},
	'penugasan-ubah': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/${ASSIGNMENT.id}/ubah`);
		await expect(page.getByTestId('assignment-danger-zone')).toBeVisible();
	},
	'penugasan-ringkasan': async (page) => {
		await teacherAt(page);
		await openSummary(page);
		await expect(page.getByTestId('assignment-participant-row')).toHaveCount(12);
	},
	'penugasan-ringkasan-tersaring': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/${ASSIGNMENT.id}?status=failed`);
		await expect(page.getByTestId('assignment-participant-row')).toHaveCount(3);
	},
	'penugasan-ringkasan-periksa': async (page) => {
		await teacherAt(page, { role: 'mentor' });
		await openSummary(page);
		await page.getByTestId('recheck-all').click();
		await expect(page.getByTestId('check-message')).toContainText('Cek diantrekan');
	},
	'penugasan-ringkasan-batas': async (page) => {
		await teacherAt(page);
		await openSummary(page);
		await page.getByTestId('recheck-all').click();
		await expect(page.getByTestId('check-message')).toContainText('Cek diantrekan');
		await page.getByTestId('recheck-all').click();
		await expect(page.getByTestId('check-message')).toContainText('bisa dijalankan lagi');
	},
	'penugasan-ringkasan-kosong': async (page) => {
		await teacherAt(page, { noParticipants: true });
		await openSummary(page);
		await expect(page.getByText('Belum ada peserta')).toBeVisible();
	},
	'penugasan-peserta': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/${ASSIGNMENT.id}/peserta/${participantNamed('eko').enrollment_id}`);
		await expect(page.getByTestId('check-row').first()).toBeVisible();
	},
	'penugasan-peserta-redirect': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/${ASSIGNMENT.id}/peserta/${participantNamed('fajar').enrollment_id}`);
		await expect(page.getByTestId('check-row').first()).toBeVisible();
	},
	'penugasan-peserta-belum-mulai': async (page) => {
		await teacherAt(page);
		await page.goto(`${base}/${ASSIGNMENT.id}/peserta/${participantNamed('lukman').enrollment_id}`);
		await expect(page.getByText('Peserta ini belum menautkan proyek.')).toBeVisible();
	},
	'peserta-kelas': async (page) => {
		await studentAt(page, BEFORE_DUE, { stage: 'submitted' });
		await page.goto(`/kelas/${ASSIGNMENT_CLASSROOM_ID}`);
		await expect(page.getByTestId('my-assignment-row')).toHaveCount(3);
	},
	'peserta-kelas-kosong': async (page) => {
		await studentAt(page, BEFORE_DUE, { empty: true });
		await page.goto(`/kelas/${ASSIGNMENT_CLASSROOM_ID}`);
		await expect(page.getByText('Belum ada penugasan')).toBeVisible();
	},
	'peserta-penugasan-baru': async (page) => {
		await studentAt(page, BEFORE_DUE);
		await openStudentAssignment(page, ASSIGNMENT.id);
	},
	'peserta-penugasan-tidak-sehat': async (page) => {
		await studentAt(page, BEFORE_DUE, { stage: 'unhealthy' });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('submit-note')).toBeVisible();
	},
	'peserta-penugasan-dikumpulkan': async (page) => {
		await studentAt(page, BEFORE_DUE, { stage: 'submitted' });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('submitted-info')).toBeVisible();
	},
	'peserta-penugasan-terlambat': async (page) => {
		await studentAt(page, AFTER_FIRST_DUE, { stage: 'late' });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('submitted-info')).toContainText('Terlambat');
	},
	'peserta-penugasan-lewat-tenggat': async (page) => {
		await studentAt(page, AFTER_SECOND_DUE, { stage: 'submitted' });
		await openStudentAssignment(page, NO_LATE_ASSIGNMENT.id);
		await expect(page.getByTestId('submit-note')).toContainText('tidak menerima');
	},
	'peserta-penugasan-kelas-selesai': async (page) => {
		await studentAt(page, BEFORE_DUE, { stage: 'unhealthy', classEnded: true });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('submit-note')).toContainText('Kelas ini sudah selesai');
	},
	'peserta-penugasan-error': async (page) => {
		await studentAt(page, BEFORE_DUE, { stage: 'submitted' });
		await openStudentAssignment(page, LAST_ASSIGNMENT.id);
		await page.getByLabel('Proyek di ruang kelas').selectOption({ label: 'Profil Dewi' });
		await page.getByRole('button', { name: 'Tautkan' }).click();
		await expect(page.getByTestId('link-error')).toBeVisible();
	}
};
