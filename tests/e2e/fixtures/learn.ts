import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { mockEveryRoute, signedInUser } from './all-routes';

/**
 * Bodies captured from sakala-api main e1b96f0 (#236) for Sakala Learn (tests/fixtures/learn),
 * through a one-off Pest test that is not committed to the API; slices A4 to A6 from the
 * integration branch of sakala-api #237, #238, and #240 (5450ba3).
 */
export function capturedLearn<T = unknown>(name: string): { status: number; body: T } {
	const file = new URL(`../../fixtures/learn/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as { status: number; body: T };
}

const data = <T>(name: string): T =>
	structuredClone(capturedLearn<{ data: T }>(name).body.data) as T;

type Reply = { status: number; body: unknown };
type Workspace = { id: string; name: string; type: string; role: string; [key: string]: unknown };
export type MockClassroom = {
	id: string;
	host_workspace_id: string;
	name: string;
	status: string;
	ends_at: string;
	archive_days: number;
	asks_student_number: boolean;
	participants_count: number;
	invitations_count: number;
	expired_invitations_count: number;
	max_participants: number;
	role: string | null;
	join_link_expires_at: string | null;
	created_at: string | null;
	updated_at: string | null;
};
type Enrollment = { classroom_id: string; seat_workspace: { id: string; name: string } };
export type MockParticipant = {
	id: string;
	status: string;
	source: string;
	invited_name: string | null;
	invited_email: string | null;
	student_number: string | null;
	account: { id: number; name: string; username: string; github_username: string | null } | null;
	seat_workspace_id: string | null;
	invited_at: string | null;
	invite_expires_at: string | null;
	joined_at: string | null;
};
export type MockStaff = {
	id: string;
	role: string;
	added_at: string | null;
	user: { id: number; name: string; username: string; avatar_url: string | null };
};
type PreviewRow = { status: string; name: string; email: string; student_number: string | null };
type Limits = {
	learn: { enabled: boolean; max_classrooms: number; current_classrooms_count: number };
};

const teacherWorkspaces = data<Workspace[]>('workspaces-teacher');
/** The host team of the captured teacher, and the class seat they read as a viewer. */
export const HOST = teacherWorkspaces[1];
export const STAFF_SEAT = teacherWorkspaces[2];
/** The class seat the captured participant gets on joining. */
export const SEAT = data<Enrollment>('accept').seat_workspace;
/** The class the captured participant joins. */
export const JOINED_CLASSROOM_ID = data<Enrollment>('accept').classroom_id;
/** A class link token the mock accepts; the captured one. */
export const TOKEN = data<{ token: string }>('join-link-show').token;
export const REPLACED_TOKEN = data<{ token: string }>('join-link-replace').token;
/** Tokens the mock answers with a refusal. */
export const STALE_TOKEN = 'tautan-lama-sudah-diganti';
export const ENDED_TOKEN = 'kelas-sudah-selesai';

/** A class as the API answers it to its teacher, with only the fields a test cares about changed. */
export function classroom(overrides: Partial<MockClassroom> = {}): MockClassroom {
	return { ...data<MockClassroom>('classroom-show'), ...overrides };
}

export const STUDENT = {
	...signedInUser,
	id: 2,
	name: 'Dewi Anggraini',
	username: 'dewi',
	email: 'dewi@kampus.test'
};

function fulfill(route: Route, { status, body }: Reply) {
	if (status === 204) return route.fulfill({ status });
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

const pathOf = (route: Route) => new URL(route.request().url()).pathname;

export type LearnCall = { method: string; path: string; body: unknown; referer: string | null };

/** JSON bodies parsed; a CSV upload is recorded as `multipart`, its file is not the test's point. */
function bodyOf(data: string | null, contentType: string | undefined): unknown {
	if (!data) return null;
	return contentType?.startsWith('multipart/form-data') ? 'multipart' : JSON.parse(data);
}

async function recordCalls(page: Page, calls: LearnCall[]) {
	await page.route(
		/\/api\/v1\/(app|public)\/(classroom|workspaces\/[^/]+\/classrooms)/,
		async (route) => {
			const request = route.request();
			calls.push({
				method: request.method(),
				path: pathOf(route).replace(/^.*\/api\/v1\//, ''),
				body: bodyOf(request.postData(), request.headers()['content-type']),
				referer: (await request.allHeaders())['referer'] ?? null
			});
			return route.fallback();
		}
	);
}

export type TeacherOptions = {
	/** `SAKALA_LEARN_ENABLED`. Off, every class endpoint answers 404 and pilot-limits says so. */
	enabled?: boolean;
	classrooms?: MockClassroom[];
	/** The host's `max_classrooms`. */
	maxClassrooms?: number;
	/** Opens the host team instead of the personal workspace. */
	activeHost?: boolean;
	/** The roster of every class, as the API lists it; `participants` (captured) by default. */
	participants?: MockParticipant[];
	/** The staff of every class; the captured teacher alone by default. */
	staff?: MockStaff[];
	/** The captured preview the API answers for any file. */
	preview?: string;
	/** A captured refusal for reading the file, instead of the preview. */
	previewRefusal?: string;
	/** A captured refusal for importing, instead of inviting the ready rows. */
	importRefusal?: string;
	/** A captured refusal for sending an invitation again. */
	resendRefusal?: string;
};

/** The captured roster, ready to change in memory. */
export const capturedParticipants = (): MockParticipant[] =>
	data<MockParticipant[]>('participants');
export const capturedStaff = (name = 'staff-only-teacher'): MockStaff[] => data<MockStaff[]>(name);

/** Laravel's page of a list, with only the fields the Console reads filled in. */
function pageOf<T>(rows: T[], page: number, perPage: number) {
	const total = rows.length;
	const lastPage = Math.max(1, Math.ceil(total / perPage));
	const start = (page - 1) * perPage;
	const slice = rows.slice(start, start + perPage);
	return {
		data: slice,
		links: { first: null, last: null, prev: null, next: null },
		meta: {
			current_page: page,
			from: slice.length ? start + 1 : null,
			last_page: lastPage,
			links: [],
			path: null,
			per_page: perPage,
			to: slice.length ? start + slice.length : null,
			total
		}
	};
}

/**
 * The teacher's side, kept in memory like the API: classes on the host team, the class link (made,
 * read again, replaced, revoked), and deleting an empty class. Every body comes from a captured
 * response. Registered after `mockEveryRoute`, so these win.
 */
export async function mockTeacherApi(page: Page, options: TeacherOptions = {}) {
	const { enabled = true, maxClassrooms = 2, activeHost = true } = options;
	const classrooms = new Map((options.classrooms ?? []).map((item) => [item.id, item]));
	const participants = options.participants ?? [];
	const staff = options.staff ?? capturedStaff();
	let added = 0;
	const tokens = new Map<string, string>();
	for (const item of classrooms.values()) if (item.join_link_expires_at) tokens.set(item.id, TOKEN);
	const calls: LearnCall[] = [];

	await mockEveryRoute(page);
	if (activeHost) {
		await page.addInitScript(
			([key, id]) => localStorage.setItem(key, id),
			[`sakala.active-workspace.${signedInUser.id}`, HOST.id]
		);
	}
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		fulfill(route, { status: 200, body: { data: teacherWorkspaces } })
	);
	await page.route(/\/api\/v1\/app\/workspaces\/[^/]+\/members$/, (route) =>
		fulfill(
			route,
			capturedLearn(pathOf(route).includes(HOST.id) ? 'host-members' : 'seat-members-teacher')
		)
	);
	await page.route(/\/api\/v1\/app\/pilot-limits\?workspace_id=/, (route) => {
		const id = new URL(route.request().url()).searchParams.get('workspace_id');
		if (id === STAFF_SEAT.id) return fulfill(route, capturedLearn('pilot-limits-seat-teacher'));
		const limits = data<Limits>(enabled ? 'pilot-limits-host-empty' : 'pilot-limits-off');
		limits.learn = {
			enabled,
			max_classrooms: maxClassrooms,
			current_classrooms_count: classrooms.size
		};
		return fulfill(route, { status: 200, body: { data: limits } });
	});

	await page.route(/\/api\/v1\/app\/(workspaces\/[^/]+\/)?classrooms(\/.*)?$/, (route) => {
		const request = route.request();
		const method = request.method();
		if (!enabled) return fulfill(route, capturedLearn('classrooms-off'));
		const parts = pathOf(route)
			.replace(/^.*\/api\/v1\/app\//, '')
			.split('/');

		if (parts[0] === 'workspaces') {
			if (method === 'GET') {
				return fulfill(route, { status: 200, body: { data: [...classrooms.values()].reverse() } });
			}
			if (classrooms.size >= maxClassrooms)
				return fulfill(route, capturedLearn('classroom-create-limit'));
			const body = request.postDataJSON() as Record<string, unknown>;
			const created = classroom({
				id: `${data<MockClassroom>('classroom-create').id.slice(0, -4)}${String(classrooms.size).padStart(4, '0')}`,
				name: String(body.name),
				ends_at: String(body.ends_at),
				archive_days: Number(body.archive_days),
				asks_student_number: Boolean(body.asks_student_number)
			});
			classrooms.set(created.id, created);
			return fulfill(route, { status: 201, body: { data: created } });
		}

		const [, id, sub] = parts;
		const current = classrooms.get(id);
		if (!current) return fulfill(route, { status: 404, body: { message: 'Not Found.' } });

		if (sub === 'join-link') {
			if (method === 'GET') {
				const token = tokens.get(id);
				return token
					? fulfill(route, {
							status: 200,
							body: { data: { ...data<object>('join-link-show'), classroom_id: id, token } }
						})
					: fulfill(route, capturedLearn('join-link-missing'));
			}
			if (method === 'DELETE') {
				tokens.delete(id);
				classrooms.set(id, { ...current, join_link_expires_at: null });
				return fulfill(route, { status: 204, body: null });
			}
			if (Date.parse(current.ends_at) <= Date.now()) {
				return fulfill(route, capturedLearn('join-link-create-archived'));
			}
			const fresh = data<{ token: string; expires_at: string }>(
				tokens.has(id) ? 'join-link-replace' : 'join-link-create'
			);
			tokens.set(id, fresh.token);
			classrooms.set(id, { ...current, join_link_expires_at: fresh.expires_at });
			return fulfill(route, { status: 201, body: { data: { ...fresh, classroom_id: id } } });
		}

		const roster = handleRoster(route, current, parts.slice(2), {
			participants,
			staff,
			options,
			update: (next) => classrooms.set(id, next),
			nextId: () => `01a22c67-0000-7000-8000-${String(++added).padStart(12, '0')}`
		});
		if (roster) return roster;

		if (method === 'DELETE') {
			if (current.participants_count > 0) {
				return fulfill(route, capturedLearn('classroom-delete-not-empty'));
			}
			classrooms.delete(id);
			return fulfill(route, { status: 204, body: null });
		}
		return fulfill(route, { status: 200, body: { data: current } });
	});

	await recordCalls(page, calls);
	return { calls, classrooms, tokens, participants, staff };
}

type RosterState = {
	participants: MockParticipant[];
	staff: MockStaff[];
	options: TeacherOptions;
	update: (classroom: MockClassroom) => void;
	nextId: () => string;
};

/**
 * Staff, the roster, CSV imports, and invitations of one class, kept in memory the way the API
 * keeps them (docs/LEARN.md). Answers null for anything else under the class.
 */
function handleRoster(
	route: Route,
	current: MockClassroom,
	[sub, itemId, action]: string[],
	state: RosterState
): Promise<void> | null {
	const request = route.request();
	const method = request.method();
	const { participants, staff, options } = state;
	const refuse = (name: string) => fulfill(route, capturedLearn(name));

	if (sub === 'staff') {
		if (method === 'GET') return fulfill(route, { status: 200, body: { data: staff } });
		const teachers = staff.filter((row) => row.role === 'teacher').length;
		if (method === 'POST') {
			const body = request.postDataJSON() as { user_id: number; role: string };
			if (staff.some((row) => row.user.id === body.user_id)) return refuse('staff-add-already');
			const member = data<{ role: string; user: MockStaff['user'] }[]>('host-members').find(
				(row) => row.user.id === body.user_id
			);
			if (!member || (body.role === 'teacher' && member.role === 'viewer')) {
				return refuse('staff-add-not-eligible');
			}
			const row: MockStaff = {
				...data<MockStaff>('staff-add-mentor'),
				id: state.nextId(),
				role: body.role,
				user: member.user
			};
			staff.push(row);
			return fulfill(route, { status: 201, body: { data: row } });
		}
		const index = staff.findIndex((row) => row.id === itemId);
		if (index < 0) return fulfill(route, { status: 404, body: { message: 'Not Found.' } });
		const row = staff[index];
		if (method === 'PATCH') {
			const { role } = request.postDataJSON() as { role: string };
			if (row.role === 'teacher' && role !== 'teacher' && teachers <= 1) {
				return refuse('staff-update-last-teacher');
			}
			staff[index] = { ...row, role };
			return fulfill(route, { status: 200, body: { data: staff[index] } });
		}
		if (row.role === 'teacher' && teachers <= 1) return refuse('staff-remove-last-teacher');
		staff.splice(index, 1);
		return fulfill(route, { status: 204, body: null });
	}

	if (sub === 'participants') {
		const query = new URL(request.url()).searchParams;
		const status = query.get('status');
		const rows = status ? participants.filter((row) => row.status === status) : participants;
		const body = pageOf(rows, Number(query.get('page') ?? 1), Number(query.get('per_page') ?? 25));
		return fulfill(route, { status: 200, body });
	}

	if (sub === 'roster') {
		const previewBody = capturedLearn<{ data: { rows: PreviewRow[] } }>(
			options.preview ?? 'roster-preview'
		);
		if (itemId === 'preview') {
			return options.previewRefusal ? refuse(options.previewRefusal) : fulfill(route, previewBody);
		}
		if (options.importRefusal) return refuse(options.importRefusal);
		const ready = previewBody.body.data.rows.filter((row) => row.status === 'ready');
		const template = capturedParticipants().find((row) => row.status === 'invited');
		for (const row of ready) {
			participants.push({
				...(template as MockParticipant),
				id: state.nextId(),
				invited_name: row.name,
				invited_email: row.email,
				student_number: row.student_number
			});
		}
		state.update({ ...current, invitations_count: current.invitations_count + ready.length });
		return fulfill(route, {
			status: 200,
			body: {
				data: {
					invited_count: ready.length,
					skipped_count: previewBody.body.data.rows.length - ready.length,
					invalid_count: 0
				}
			}
		});
	}

	if (sub === 'invitations') {
		const index = participants.findIndex((row) => row.id === itemId);
		if (index < 0) return refuse('invitation-missing');
		const row = participants[index];
		if (method === 'DELETE') {
			participants.splice(index, 1);
			if (row.status === 'invited') {
				state.update({ ...current, invitations_count: current.invitations_count - 1 });
			}
			return fulfill(route, { status: 204, body: null });
		}
		if (action === 'resend') {
			if (options.resendRefusal) return refuse(options.resendRefusal);
			const fresh = data<MockParticipant>('invitation-resend');
			participants[index] = {
				...row,
				status: 'invited',
				invited_at: fresh.invited_at,
				invite_expires_at: fresh.invite_expires_at
			};
			return fulfill(route, { status: 200, body: { data: participants[index] } });
		}
	}
	return null;
}

export type StudentOptions = {
	enabled?: boolean;
	/** Starts signed out; signing in with the email form makes the session. */
	signedIn?: boolean;
	/** Answers joining with this captured refusal instead of the store. */
	refuse?: 'accept-full' | 'accept-unverified' | 'accept-archived';
	/** Already a participant: joining answers CLASSROOM_ALREADY_JOINED. */
	joined?: boolean;
	/** The invite read of this token, `invite` by default; `invite-invitation` for an email's token. */
	invite?: 'invite' | 'invite-no-nim' | 'invite-invitation' | 'invite-invitation-no-nim';
};

/**
 * The participant's side: the public class link (no session), signing in, joining, and the class
 * seat it creates. Captured bodies throughout; joining once moves the workspace list from
 * `workspaces-student-before` to `workspaces-student`, as in the API.
 */
export async function mockStudentApi(page: Page, options: StudentOptions = {}) {
	const { enabled = true, invite = 'invite' } = options;
	let signedIn = options.signedIn ?? false;
	let joined = options.joined ?? false;
	const calls: LearnCall[] = [];

	await mockEveryRoute(page);
	await page.route('**/api/v1/auth/user', (route) =>
		signedIn
			? fulfill(route, { status: 200, body: { data: STUDENT } })
			: fulfill(route, { status: 401, body: { message: 'Unauthenticated.' } })
	);
	await page.route('**/api/v1/auth/login', (route) => {
		signedIn = true;
		return fulfill(route, { status: 200, body: { data: STUDENT } });
	});
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		fulfill(route, capturedLearn(joined ? 'workspaces-student' : 'workspaces-student-before'))
	);
	await page.route(/\/api\/v1\/app\/workspaces\/[^/]+\/members$/, (route) =>
		fulfill(route, capturedLearn('seat-members-student'))
	);
	await page.route(/\/api\/v1\/app\/pilot-limits\?workspace_id=/, (route) =>
		fulfill(route, capturedLearn('pilot-limits-seat'))
	);

	await page.route(/\/api\/v1\/public\/classroom-invites\/[^/]+$/, (route) => {
		if (!enabled) return fulfill(route, capturedLearn('invite-off'));
		const token = decodeURIComponent(pathOf(route).split('/').at(-1) ?? '');
		if (token === ENDED_TOKEN) return fulfill(route, capturedLearn('invite-archived'));
		if (token !== TOKEN) return fulfill(route, capturedLearn('invite-invalid'));
		return fulfill(route, capturedLearn(invite));
	});
	await page.route(/\/api\/v1\/app\/classroom-invites\/[^/]+\/accept$/, (route) => {
		if (!signedIn) return fulfill(route, { status: 401, body: { message: 'Unauthenticated.' } });
		if (options.refuse) return fulfill(route, capturedLearn(options.refuse));
		if (joined) return fulfill(route, capturedLearn('accept-already-joined'));
		const body = route.request().postDataJSON() as { student_number?: string | null };
		// The API asks for a NIM only when neither the CSV nor the request brings one.
		if ((invite === 'invite' || invite === 'invite-invitation-no-nim') && !body.student_number) {
			return fulfill(route, capturedLearn('accept-nim-missing'));
		}
		joined = true;
		return fulfill(route, capturedLearn('accept'));
	});

	// After joining, the class page: the class itself is for staff, the participant reads their own
	// assignments (none yet in the slice A2 captures).
	await page.route(/\/api\/v1\/app\/classrooms\/[^/]+(\/.*)?$/, (route) =>
		pathOf(route).endsWith('/me/assignments')
			? fulfill(route, { status: 200, body: { data: [] } })
			: fulfill(route, { status: 403, body: { message: 'This action is unauthorized.' } })
	);

	await recordCalls(page, calls);
	return {
		calls,
		get joined() {
			return joined;
		}
	};
}
