import type { Page, Route } from '@playwright/test';
import { mockAdminApi, type RecordedCall } from './admin';
import { mockEveryRoute } from './all-routes';
import { PROJECT_ID } from './create-project';
import {
	HOST,
	STUDENT,
	capturedLearn,
	capturedStaff,
	mockTeacherApi,
	type MockClassroom,
	type MockParticipant,
	type MockStaff
} from './learn';

/*
 * Sakala Learn slices C5 and C6 (ADR-026): the end of a class, moving a project to the personal
 * workspace, the teacher survey, deadline snapshots, and the admin tools. Every body is a response
 * captured from the integration branch of sakala-api #237, #238, and #240 (5450ba3), kept in
 * memory the way the API keeps it (docs/LEARN.md, "Akhir kelas" and "Metrik pilot dan admin").
 */

const DAY = 24 * 60 * 60 * 1000;
const data = <T>(name: string): T =>
	structuredClone(capturedLearn<{ data: T }>(name).body.data) as T;

function fulfill(route: Route, status: number, body: unknown) {
	if (status === 204) return route.fulfill({ status });
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
const replay = (route: Route, name: string) => {
	const { status, body } = capturedLearn(name);
	return fulfill(route, status, body);
};
const pathOf = (route: Route) => new URL(route.request().url()).pathname;

function pageOf<T>(rows: T[]) {
	return {
		data: rows,
		links: { first: null, last: null, prev: null, next: null },
		meta: {
			current_page: 1,
			from: rows.length ? 1 : null,
			last_page: 1,
			links: [],
			path: null,
			per_page: 25,
			to: rows.length || null,
			total: rows.length
		}
	};
}

/** The day the captured class B was ended early: 6 December 2026, 10.00 WIB. */
export const ENDED_NOW = new Date('2026-12-06T10:00:00+07:00');
/** Two days into the captured class A: 3 December 2026, 10.00 WIB. */
export const RUNNING_NOW = new Date('2026-12-03T10:00:00+07:00');

type Seat = {
	id: string;
	name: string;
	slug: string;
	type: string;
	role: string;
	classroom: { id: string; status: string; seat_status: string } | null;
};

// ---------------------------------------------------------------------------------------------
// The participant

export type SeatStudentOptions = {
	/** The captured workspace list of the participant. */
	workspaces:
		'workspaces-student-lifecycle' | 'workspaces-student-ended' | 'workspaces-student-removed';
	/** Which class seat is open: the one of an archived class, a removed one, or a running one. */
	seat: 'archived' | 'removed' | 'active';
	/** Captured refusals the move answers first, one per request, before it succeeds. */
	moveRefusals?: string[];
	/** A captured refusal for deploying the project. */
	deployRefusal?: string;
	/** The project's latest deployment is queued on a node, with a place in its queue. */
	queued?: boolean;
};

/** The participant's class seat and its project: the banner, the move, and refused deploys. */
export async function mockSeatStudentApi(page: Page, options: SeatStudentOptions) {
	const workspaces = data<Seat[]>(options.workspaces);
	const seat = workspaces.find(
		(workspace) =>
			workspace.type === 'class_seat' &&
			(options.seat === 'removed'
				? workspace.classroom?.seat_status === 'removed'
				: workspace.classroom?.status === options.seat)
	)!;
	const personal = workspaces.find((workspace) => workspace.type === 'personal')!;
	const summary = (workspace: Seat) => ({
		id: workspace.id,
		name: workspace.name,
		slug: workspace.slug,
		type: workspace.type
	});
	// The captured project, under the id every other project mock of the Console answers for.
	const inSeat = {
		...data<Record<string, unknown>>('seat-project'),
		id: PROJECT_ID,
		workspace: summary(seat)
	};
	const moved = {
		...data<Record<string, unknown>>('project-move'),
		id: PROJECT_ID,
		workspace: summary(personal)
	};
	const refusals = [...(options.moveRefusals ?? [])];
	const calls: string[] = [];
	let isMoved = false;

	await mockEveryRoute(page);
	await page.addInitScript(
		([key, id]) => localStorage.setItem(key, id),
		[`sakala.active-workspace.${STUDENT.id}`, seat.id]
	);
	await page.route('**/api/v1/auth/user', (route) => fulfill(route, 200, { data: STUDENT }));
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		fulfill(route, 200, { data: workspaces })
	);
	await page.route(/\/api\/v1\/app\/pilot-limits\?workspace_id=/, (route) =>
		replay(route, 'pilot-limits-seat')
	);
	await page.route(/\/api\/v1\/app\/projects(\?.*)?$/, (route) => {
		if (route.request().method() !== 'GET') return route.fallback();
		const workspaceId = new URL(route.request().url()).searchParams.get('workspace_id');
		const rows = (isMoved ? workspaceId === personal.id : workspaceId === seat.id)
			? [isMoved ? moved : inSeat]
			: [];
		return fulfill(route, 200, pageOf(rows));
	});
	await page.route(`**/api/v1/app/projects/${PROJECT_ID}`, (route) =>
		route.request().method() === 'GET'
			? fulfill(route, 200, { data: isMoved ? moved : inSeat })
			: route.fallback()
	);
	await page.route(`**/api/v1/app/projects/${PROJECT_ID}/move-to-personal`, (route) => {
		calls.push('move');
		const refusal = refusals.shift();
		if (refusal) return replay(route, refusal);
		isMoved = true;
		return fulfill(route, 200, { data: moved });
	});
	if (options.deployRefusal) {
		const refusal = options.deployRefusal;
		await page.route(new RegExp(`/api/v1/app/projects/${PROJECT_ID}/deployments$`), (route) =>
			route.request().method() === 'POST' ? replay(route, refusal) : route.fallback()
		);
	}
	// A participant reads their own assignments; the class itself answers 403, and a removed
	// participant gets 403 for the assignments too.
	await page.route(/\/api\/v1\/app\/classrooms\/[^/]+(\/.*)?$/, (route) =>
		pathOf(route).endsWith('/me/assignments') && options.seat !== 'removed'
			? fulfill(route, 200, { data: [] })
			: replay(route, 'survey-mentor')
	);
	return {
		seat,
		personal,
		calls,
		get moved() {
			return isMoved;
		}
	};
}

// ---------------------------------------------------------------------------------------------
// The teacher

export const lifecycleClassroom = (
	name:
		| 'classroom-show-lifecycle'
		| 'classroom-show-archived'
		| 'classroom-show-ended-by-admin'
		| 'classroom-show-purged',
	overrides: Partial<MockClassroom> & Record<string, unknown> = {}
): MockClassroom & Record<string, unknown> => ({
	...data<MockClassroom & Record<string, unknown>>(name),
	host_workspace_id: HOST.id,
	...overrides
});

/** The captured roster of class A, with Eko still active, as before the teacher took him out. */
export const rosterBeforeRemoval = (): MockParticipant[] =>
	data<MockParticipant[]>('participants-with-removed').map((row) =>
		row.status === 'removed'
			? ({ ...row, status: 'active', removed_at: null, seat_deletes_at: null } as MockParticipant)
			: row
	);

type Survey = Record<string, unknown> & { answered: boolean };

export type LifecycleTeacherOptions = {
	classroom: MockClassroom & Record<string, unknown>;
	now: Date;
	participants?: MockParticipant[];
	staff?: MockStaff[];
	/** A captured refusal every change of the class answers. */
	patchRefusal?: string;
	/** The teacher joined after the class ended. */
	surveyEligible?: boolean;
};

/**
 * A class at the end of its life, for its teacher: ending it now, a new end date or archive
 * period, taking a participant out, and the survey. Everything else falls back to
 * `mockTeacherApi`, which this registers first.
 */
export async function mockLifecycleTeacherApi(page: Page, options: LifecycleTeacherOptions) {
	const now = options.now.getTime();
	const state = await mockTeacherApi(page, {
		classrooms: [options.classroom],
		participants: options.participants ?? rosterBeforeRemoval(),
		staff: options.staff ?? capturedStaff()
	});
	const id = options.classroom.id;
	const current = () => state.classrooms.get(id) as MockClassroom & Record<string, unknown>;
	const set = (next: MockClassroom & Record<string, unknown>) => state.classrooms.set(id, next);
	let survey: Survey | null = null;
	const sent: { method: string; path: string; body: unknown }[] = [];

	await page.route(new RegExp(`/api/v1/app/classrooms/${id}(/.*)?$`), (route) => {
		const request = route.request();
		const method = request.method();
		const sub = pathOf(route).replace(/^.*\/classrooms\/[^/]+/, '');
		const body = request.postData() ? request.postDataJSON() : null;
		if (method !== 'GET') sent.push({ method, path: sub || '/', body });
		const classroom = current();
		const ended = classroom.status !== 'active' || Date.parse(classroom.ends_at) <= now;

		if (sub === '' && method === 'PATCH') {
			if (options.patchRefusal) return replay(route, options.patchRefusal);
			const next = { ...classroom, ...(body as object) } as typeof classroom;
			if (body.ends_at && classroom.status === 'archived') {
				Object.assign(next, { status: 'active', archived_at: null, purge_at: null });
			}
			if (body.archive_days && next.status === 'archived') {
				next.purge_at = new Date(Date.parse(next.ends_at) + body.archive_days * DAY).toISOString();
			}
			set(next);
			return fulfill(route, 200, { data: next });
		}
		if (sub === '/end') {
			if (ended) return replay(route, 'classroom-end-archived');
			const at = new Date(now).toISOString();
			const next = {
				...classroom,
				status: 'archived',
				ends_at: at,
				archived_at: at,
				purge_at: new Date(now + classroom.archive_days * DAY).toISOString(),
				join_link_expires_at: null
			};
			set(next);
			return fulfill(route, 200, { data: next });
		}
		if (sub === '/survey') {
			const eligible = options.surveyEligible ?? true;
			const base = {
				...data<Survey>('survey-open'),
				classroom_id: id,
				opens_at: classroom.ends_at,
				is_open: ended,
				eligible
			};
			if (method === 'GET') return fulfill(route, 200, { data: survey ?? { ...base } });
			if (!ended) return replay(route, 'survey-put-not-open');
			if (!eligible) return replay(route, 'survey-put-not-eligible');
			const at = new Date(now).toISOString();
			survey = {
				...base,
				...(body as object),
				answered: true,
				answered_at: survey?.answered_at ?? at,
				updated_at: at
			};
			return fulfill(route, 200, { data: survey });
		}
		if (sub === '/assignment-snapshots') return fulfill(route, 200, { data: [] });
		const removal = /^\/participants\/([^/]+)$/.exec(sub);
		if (removal && method === 'DELETE') {
			const index = state.participants.findIndex((row) => row.id === removal[1]);
			if (index < 0 || state.participants[index].status !== 'active') {
				return replay(route, 'participant-remove-missing');
			}
			const removed = data<Record<string, unknown>>('participant-remove');
			const row = {
				...state.participants[index],
				status: 'removed',
				removed_at: removed.removed_at,
				seat_deletes_at: removed.seat_deletes_at
			} as MockParticipant;
			state.participants[index] = row;
			set({ ...classroom, participants_count: classroom.participants_count - 1 });
			return fulfill(route, 200, { data: row });
		}
		return route.fallback();
	});
	return { ...state, sent, current };
}

// ---------------------------------------------------------------------------------------------
// The admin

type AdminClassroom = Record<string, unknown> & {
	id: string;
	name: string;
	status: string;
	has_ended: boolean;
	ends_at: string;
	ended_by_admin_at: string | null;
	purge_at: string | null;
	host: { id: string; name: string; slug: string };
	staff: MockStaff[];
};

const adminList = () => data<AdminClassroom[]>('admin-classrooms');
/** The captured class A, running, with Rani and Tono as teachers. */
export const ADMIN_CLASS_A = data<AdminClassroom>('admin-classroom');
/** The captured class E, whose only teacher was taken off. */
export const ADMIN_CLASS_E = data<AdminClassroom>('admin-classroom-revoke-last');

export type AdminClassroomsOptions = {
	now: Date;
	/** Classes to start with, by id; the captured list by default. */
	classrooms?: AdminClassroom[];
};

/** The admin's class tools over the captured classes, kept in memory. */
export async function mockAdminClassroomsApi(page: Page, options: AdminClassroomsOptions) {
	const now = options.now.getTime();
	const classrooms = new Map(
		(options.classrooms ?? adminList()).map((row) => [row.id, structuredClone(row)])
	);
	const hostMembers = data<{ members: { role: string; user: MockStaff['user'] }[] }>(
		'admin-workspace-host'
	);
	const calls = await mockAdminApi(page, {
		override: (call: RecordedCall) => answer(call)
	});

	function answer({ method, path, search, body }: RecordedCall) {
		const [resource, id, sub, staffId] = path.split('/');
		if (resource === 'feedback' && method === 'GET' && search.get('category') === 'learn_pilot') {
			return capturedLearn('admin-feedback-learn-pilot');
		}
		if (
			resource === 'workspaces' &&
			id &&
			!sub &&
			[...classrooms.values()].some((row) => row.host.id === id)
		) {
			const detail = data<Record<string, unknown>>('admin-workspace-host');
			return { status: 200, body: { data: { ...detail, members: hostMembers.members } } };
		}
		if (resource === 'assignment-snapshots') {
			return capturedLearn(
				id === 'totals' ? 'admin-assignment-snapshot-totals' : 'admin-assignment-snapshots'
			);
		}
		if (
			resource === 'limit-profiles' &&
			id === data<{ id: string }>('admin-limit-profile-host').id
		) {
			return capturedLearn(
				method === 'GET' ? 'admin-limit-profile-host' : 'admin-limit-profile-host-update'
			);
		}
		if (resource !== 'classrooms') return undefined;

		if (!id) {
			const status = search.get('status');
			const host = search.get('host_workspace_id');
			const term = search.get('search')?.toLowerCase();
			const rows = [...classrooms.values()].filter(
				(row) =>
					(!status || row.status === status) &&
					(!host || row.host.id === host) &&
					(!term || row.name.toLowerCase().includes(term))
			);
			const perPage = Number(search.get('per_page') ?? 25);
			return { status: 200, body: pageOf(rows.slice(0, perPage)) };
		}
		const classroom = classrooms.get(id);
		if (!classroom) return { status: 404, body: { message: 'Data tidak ditemukan.' } };
		if (method === 'GET') return { status: 200, body: { data: classroom } };

		const reason = (body as { reason?: string } | null)?.reason?.trim();
		if (!reason) return capturedLearn('admin-classroom-end-invalid');
		const at = new Date(now).toISOString();
		const save = (next: AdminClassroom) => {
			classrooms.set(id, next);
			return { status: 200, body: { data: next } };
		};
		switch (sub) {
			case 'end':
				if (classroom.ended_by_admin_at) return { status: 200, body: { data: classroom } };
				return save({
					...classroom,
					status: 'archived',
					has_ended: true,
					ends_at: classroom.has_ended ? classroom.ends_at : at,
					ended_by_admin_at: at,
					purge_at: new Date(now + Number(classroom.archive_days) * DAY).toISOString()
				});
			case 'reopen':
				if (!classroom.has_ended) return capturedLearn('admin-classroom-reopen-not-ended');
				if (classroom.status === 'purged') return capturedLearn('admin-classroom-reopen-purged');
				return save({
					...classroom,
					status: 'active',
					has_ended: false,
					ends_at: String((body as { ends_at: string }).ends_at),
					ended_by_admin_at: null,
					purge_at: null
				});
			case 'teachers': {
				const userId = (body as { user_id: number }).user_id;
				const member = hostMembers.members.find((row) => row.user.id === userId);
				if (!member || member.role === 'viewer') {
					return capturedLearn('admin-classroom-teachers-not-eligible');
				}
				const existing = classroom.staff.find((row) => row.user.id === userId);
				const staff = existing
					? classroom.staff.map((row) =>
							row.user.id === userId ? { ...row, role: 'teacher' } : row
						)
					: [
							...classroom.staff,
							{ id: `staff-${userId}`, role: 'teacher', added_at: at, user: member.user }
						];
				return save({ ...classroom, staff });
			}
			case 'staff':
				return save({ ...classroom, staff: classroom.staff.filter((row) => row.id !== staffId) });
		}
		return undefined;
	}

	return { calls, classrooms };
}

// ---------------------------------------------------------------------------------------------
// Every new page and state, for the accessibility floor and the screenshots

const adminSettled = async (page: Page) => {
	await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
};

/**
 * The pages and states of slices C5 and C6, opened the way a person would. The accessibility floor
 * in page-templates.spec.ts and the screenshots in learn-lifecycle.spec.ts walk this list.
 */
export const LIFECYCLE_PAGES: Record<string, (page: Page) => Promise<void>> = {
	'proyek-kelas-selesai': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockSeatStudentApi(page, { workspaces: 'workspaces-student-ended', seat: 'archived' });
		await page.goto('/projects');
		await page.getByTestId('class-seat-notice').waitFor();
	},
	'proyek-ruang-kelas-pindah': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockSeatStudentApi(page, { workspaces: 'workspaces-student-ended', seat: 'archived' });
		await page.goto(`/projects/${PROJECT_ID}`);
		await page.getByTestId('move-project').waitFor();
	},
	'proyek-pindah-tidak-muat': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockSeatStudentApi(page, {
			workspaces: 'workspaces-student-ended',
			seat: 'archived',
			moveRefusals: ['project-move-quota']
		});
		await page.goto(`/projects/${PROJECT_ID}`);
		await page.getByTestId('move-project').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Pindahkan' }).click();
		await page.getByTestId('move-project-limits').waitFor();
	},
	'proyek-zona-berbahaya-kelas': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		await mockSeatStudentApi(page, { workspaces: 'workspaces-student-lifecycle', seat: 'active' });
		await page.goto(`/projects/${PROJECT_ID}/settings/danger`);
		await page.getByTestId('move-project-row').waitFor();
	},
	'kelas-peserta-dikeluarkan': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const { seat } = await mockSeatStudentApi(page, {
			workspaces: 'workspaces-student-removed',
			seat: 'removed'
		});
		await page.goto(`/kelas/${seat.classroom?.id}`);
		await page.getByTestId('participant-removed').waitFor();
	},
	'kelas-pengaturan-aktif': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('end-classroom').waitFor();
	},
	'kelas-akhiri-dialog': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('end-classroom').click();
		await page.getByTestId('end-classroom-dialog').waitFor();
	},
	'kelas-pengaturan-selesai-survei': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const current = lifecycleClassroom('classroom-show-archived');
		await mockLifecycleTeacherApi(page, { classroom: current, now: ENDED_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('classroom-survey').waitFor();
	},
	'kelas-pengaturan-diakhiri-admin': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const current = lifecycleClassroom('classroom-show-ended-by-admin');
		await mockLifecycleTeacherApi(page, { classroom: current, now: ENDED_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('classroom-ends-locked').waitFor();
	},
	'kelas-pengaturan-dihapus': async (page) => {
		const now = new Date('2027-01-22T10:00:00+07:00');
		await page.clock.setFixedTime(now);
		const current = lifecycleClassroom('classroom-show-purged');
		await mockLifecycleTeacherApi(page, { classroom: current, now, participants: [] });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('classroom-purged-note').waitFor();
	},
	'kelas-ringkasan-arsip': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const current = lifecycleClassroom('classroom-show-archived');
		await mockLifecycleTeacherApi(page, { classroom: current, now: ENDED_NOW });
		await page.goto(`/kelas/${current.id}`);
		await page.getByRole('link', { name: 'Isi survei pengajar' }).waitFor();
	},
	'kelas-peserta-keluarkan': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		await mockLifecycleTeacherApi(page, {
			classroom: current,
			now: RUNNING_NOW,
			participants: data<MockParticipant[]>('participants-with-removed')
		});
		await page.goto(`/kelas/${current.id}/peserta`);
		await page.getByTestId('participant-status-filter').waitFor();
	},
	'kelas-keluarkan-dialog': async (page) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/peserta`);
		await page.getByRole('button', { name: 'Keluarkan Dewi Anggraini dari kelas' }).click();
		await page.getByTestId('remove-participant-dialog').waitFor();
	},
	'admin-kelas': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/classrooms');
		await page.getByTestId('admin-classroom-row').first().waitFor();
		await adminSettled(page);
	},
	'admin-kelas-detail': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto(`/admin/classrooms/${ADMIN_CLASS_A.id}`);
		await page.getByTestId('admin-classroom-staff-row').first().waitFor();
		await adminSettled(page);
	},
	'admin-kelas-tanpa-pengajar': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto(`/admin/classrooms/${ADMIN_CLASS_E.id}`);
		await page.getByTestId('admin-classroom-no-teacher').waitFor();
		await adminSettled(page);
	},
	'admin-kelas-tunjuk-pengajar': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto(`/admin/classrooms/${ADMIN_CLASS_E.id}`);
		await page.getByTestId('admin-appoint-teacher').click();
		await page.getByRole('dialog').getByLabel('Anggota tim host').waitFor();
	},
	'admin-kelas-cabut-terakhir': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const single = { ...ADMIN_CLASS_A, staff: ADMIN_CLASS_A.staff.slice(0, 1) };
		await mockAdminClassroomsApi(page, { now: ENDED_NOW, classrooms: [single] });
		await page.goto(`/admin/classrooms/${single.id}`);
		await page.getByTestId('admin-revoke-staff').click();
		await page.getByRole('dialog').waitFor();
	},
	'admin-metrik-kelas': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/classrooms/metrics');
		await page.getByTestId('snapshot-row').first().waitFor();
		await adminSettled(page);
	},
	'admin-masukan-survei': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/feedback?category=learn_pilot');
		await page.getByTestId('feedback-survey').waitFor();
	},
	'admin-profil-host': async (page) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		const profile = data<{ id: string }>('admin-limit-profile-host');
		await page.goto(`/admin/limit-profiles/${profile.id}`);
		await page.locator('#profile-max_classrooms').waitFor();
	}
};
