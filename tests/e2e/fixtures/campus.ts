import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { mockAdminApi, type RecordedCall } from './admin';

/**
 * Bodies captured from sakala-api main bda5a5f, #222 (tests/fixtures/campus); `request-not-eligible*`
 * and `status-grace-admin-profile` from branch fix/campus-staging-findings.
 */
export function capturedCampus<T = unknown>(name: string): { status: number; body: T } {
	const file = new URL(`../../fixtures/campus/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as { status: number; body: T };
}

type Status = Record<string, unknown> & { pending: Record<string, unknown> | null };
type Reply = { status: number; body: unknown };

/** The status the API answers, read from a captured success. */
export function campusStatus(name: string): Status {
	return structuredClone(capturedCampus<{ data: Status }>(name).body.data);
}

/** The code the mock accepts; any other six digits get the captured refusal. */
export const MOCK_CODE = '482913';

export type CampusMockOptions = {
	/** `campus_verification.enabled` on the personal pilot-limits (the server's flag). */
	enabled?: boolean;
	/** The status `GET` answers first (a fixture name), default `status-none`. */
	initial?: string;
	/** Answers `POST` with a reply instead of the store, for refusals. */
	request?: (email: string) => Reply | undefined;
	/** The browser's clock when a test fixes it, so a new code is not already past its 30 minutes. */
	now?: Date;
	/** Answers `POST confirm` instead of the store. */
	confirm?: (code: string) => Reply | undefined;
};

export type CampusCalls = { method: string; path: string; body: unknown }[];

function fulfill(route: Route, { status, body }: Reply) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

/**
 * The account's campus verification, kept in memory like the API: asking for a code adds a
 * pending one, the right code verifies it (keeping the address that was asked for), and releasing
 * moves a verified claim to grace. With the flag off every endpoint is 404, as in sakala-api.
 * Register after `mockEveryRoute`, so these win.
 */
export async function mockCampusApi(page: Page, options: CampusMockOptions = {}) {
	const { enabled = true, initial = 'status-none' } = options;
	const calls: CampusCalls = [];
	let current = campusStatus(initial);

	await page.route('**/api/v1/auth/options', (route) =>
		fulfill(route, {
			status: 200,
			body: {
				data: {
					email_delivery_enabled: true,
					providers: { github: true, google: true },
					legal: {
						terms_version: 'syarat-v1',
						acceptable_use_version: 'penggunaan-wajar-v1',
						privacy_notice_version: 'privasi-v1'
					}
				}
			}
		})
	);
	const limits = capturedCampus(enabled ? 'pilot-limits-none' : 'pilot-limits-off');
	await page.route(/\/api\/v1\/app\/pilot-limits$/, (route) => fulfill(route, limits));

	await page.route(/\/api\/v1\/auth\/institution-verification(\/confirm)?$/, (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\/auth\//, '');
		const body = request.postData() ? request.postDataJSON() : null;
		calls.push({ method: request.method(), path, body });
		if (!enabled) return fulfill(route, capturedCampus('status-off'));

		if (request.method() === 'GET') return fulfill(route, { status: 200, body: { data: current } });

		if (request.method() === 'DELETE') {
			// An admin's profile stays through the grace, as sakala-api answers it.
			const released = campusStatus(
				current.profile_source === 'admin' ? 'status-grace-admin-profile' : 'release-grace'
			);
			current = { ...released, email: current.email, institution: current.institution };
			return fulfill(route, { status: 200, body: { data: current } });
		}

		if (path.endsWith('confirm')) {
			const code = String((body as { code?: string })?.code ?? '');
			const custom = options.confirm?.(code);
			if (custom) return fulfill(route, custom);
			if (code !== MOCK_CODE || !current.pending) {
				return fulfill(route, capturedCampus('confirm-invalid'));
			}
			const verified = campusStatus('confirm-verified');
			current = {
				...verified,
				email: current.pending.email,
				institution: current.pending.institution
			};
			return fulfill(route, { status: 200, body: { data: current } });
		}

		const email = String((body as { email?: string })?.email ?? '')
			.trim()
			.toLowerCase();
		const custom = options.request?.(email);
		if (custom) return fulfill(route, custom);
		const accepted = campusStatus('request-accepted');
		const sentAt = options.now ?? new Date();
		current = {
			...current,
			pending: {
				...accepted.pending,
				email,
				code_sent_at: sentAt.toISOString(),
				code_expires_at: new Date(sentAt.getTime() + 30 * 60_000).toISOString()
			}
		};
		return fulfill(route, { status: 202, body: { data: current } });
	});

	return calls;
}

/** The campus profile's id in the captured admin responses. */
export const CAMPUS_PROFILE_ID = capturedCampus<{ data: { id: string } }>(
	'admin-limit-profile-campus'
).body.data.id;

/** The account of the captured user detail with a verified claim. */
export const CAMPUS_USER_ID = String(
	capturedCampus<{ data: { user: { id: number } } }>('admin-user-detail-campus').body.data.user.id
);

type AdminCampusOptions = {
	/** `campus_verification.enabled` on the admin's pilot-limits, which the admin menu reads. */
	enabled?: boolean;
	/** Answers an admin call before the campus defaults do. */
	override?: (call: RecordedCall) => Reply | undefined;
};

/** The campus answers of the admin API, from the captured responses. */
function adminCampusResponse(call: RecordedCall): Reply | undefined {
	const [resource, id, sub] = call.path.split('/');
	if (resource === 'institution-verifications') {
		if (sub === 'revoke') return capturedCampus('admin-verification-revoke');
		if (sub === 'allow-reclaim') return capturedCampus('admin-verification-allow-reclaim');
		return capturedCampus(
			call.search.get('search') === 'tidak-ada'
				? 'admin-verifications-empty'
				: 'admin-verifications'
		);
	}
	if (resource === 'institution-domains') {
		if (call.method === 'GET') return capturedCampus('admin-domains');
		if (call.method === 'POST') return capturedCampus('admin-domain-create');
		const blocked = (call.body as { blocked?: boolean } | null)?.blocked;
		return capturedCampus(blocked === false ? 'admin-domain-unblock' : 'admin-domain-block');
	}
	if (resource === 'users' && id === CAMPUS_USER_ID && !sub) {
		return capturedCampus('admin-user-detail-campus');
	}
	if (resource === 'limit-profiles') {
		if (!id && call.method === 'GET') return capturedCampus('admin-limit-profiles-campus');
		if (id === CAMPUS_PROFILE_ID) {
			if (call.method === 'GET') return capturedCampus('admin-limit-profile-campus');
			if (call.method === 'PATCH') return capturedCampus('admin-limit-profile-update-campus');
			if (call.method === 'DELETE') return capturedCampus('admin-limit-profile-delete-automatic');
		}
	}
	return undefined;
}

/**
 * `mockAdminApi` with campus verification on: claims, institution domains, the user with a claim,
 * and the campus profile among the limit profiles. Off answers 404 like the API.
 */
export async function mockAdminCampusApi(page: Page, options: AdminCampusOptions = {}) {
	const { enabled = true } = options;
	const calls = await mockAdminApi(page, {
		override: (call) => {
			const custom = options.override?.(call);
			if (custom) return custom;
			if (!enabled && call.path.startsWith('institution-')) {
				return capturedCampus('admin-verifications-off');
			}
			return adminCampusResponse(call);
		}
	});
	const limits = capturedCampus(enabled ? 'pilot-limits-none' : 'pilot-limits-off');
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) => fulfill(route, limits));
	return calls;
}
