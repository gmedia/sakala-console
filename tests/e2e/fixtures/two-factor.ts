import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { signedInUser } from './all-routes';

type Captured = { status: number; body: unknown; headers?: Record<string, string> };

/** Bodies captured from sakala-api (tests/fixtures/two-factor); docs/TESTING.md says from which commit. */
export function capturedTwoFactor(name: string): Captured {
	const file = new URL(`../../fixtures/two-factor/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as Captured;
}

/** The code the mock accepts at login and in a step-up, and another for the first code. */
export const MOCK_CODE = '246810';
export const MOCK_PASSWORD = 'kata-sandi-rani';
export const MOCK_SECRET = (capturedTwoFactor('enrolment').body as { data: { secret: string } })
	.data.secret;
export const MOCK_RECOVERY_CODES = (
	capturedTwoFactor('recovery-codes').body as { data: { recovery_codes: string[] } }
).data.recovery_codes;

type Session = 'guest' | 'pending' | 'signed_in';

export function reply(route: Route, { status, body, headers }: Captured) {
	return route.fulfill({
		status,
		headers: {
			...headers,
			'Access-Control-Allow-Origin': new URL(route.request().frame().url()).origin,
			'Access-Control-Allow-Credentials': 'true',
			'Access-Control-Expose-Headers': 'Retry-After'
		},
		...(status === 204 ? {} : { contentType: 'application/json', body: JSON.stringify(body) })
	});
}

/**
 * One account and one browser session, kept in memory like the API: a password login waits for a
 * code once two-factor authentication is on, each recovery code works once, and turning it off
 * ends the session. Register after `mockEveryRoute`, so these win.
 */
export async function mockTwoFactorApi(
	page: Page,
	options: {
		enabled?: boolean;
		available?: boolean;
		session?: Session;
		via?: string;
		expiresIn?: number;
		/** An admin must have it while the server offers it, and cannot turn it off. */
		role?: 'user' | 'admin';
		/** An owner of a team that requires it must have it too (`two-factor-team.ts`). */
		ownsRequiringTeam?: () => boolean;
	} = {}
) {
	const state = {
		enabled: options.enabled ?? false,
		available: options.available ?? true,
		session: options.session ?? ('signed_in' as Session),
		via: options.via ?? 'password',
		role: options.role ?? 'user',
		/** Like a login longer than 15 minutes ago: the next sensitive step asks for a proof. */
		stale: false,
		/** The next first code turns it on, but the answer, with the new session cookie, is lost. */
		loseConfirm: false,
		unused: options.enabled ? [...MOCK_RECOVERY_CODES] : [],
		sent: [] as { path: string; method: string; body: unknown }[]
	};

	const expiresIn = options.expiresIn ?? 300;
	const waiting = (status: number): Captured => {
		const { data } = capturedTwoFactor('challenge').body as { data: object };
		return { status, body: { data: { ...data, via: state.via, expires_in: expiresIn } } };
	};
	const user: Captured = {
		status: 200,
		body: { data: { ...signedInUser, role: state.role } }
	};
	const isAdmin = () => state.available && state.role === 'admin';
	const isTeamOwner = () => state.available && (options.ownsRequiringTeam?.() ?? false);
	const required = () => isAdmin() || isTeamOwner();
	const unauthenticated: Captured = { status: 401, body: { message: 'Unauthenticated.' } };

	function accepts(body: { code?: string; recovery_code?: string }): boolean {
		if (body.code !== undefined) return body.code === MOCK_CODE;
		const index = state.unused.indexOf(body.recovery_code ?? '');
		if (index < 0) return false;
		state.unused.splice(index, 1);
		return true;
	}

	function status(): Captured {
		const { data } = capturedTwoFactor(
			state.enabled ? 'status-on' : state.available ? 'status-off' : 'status-unavailable'
		).body as { data: object };
		return {
			status: 200,
			body: {
				data: {
					...data,
					available: state.available,
					required: required(),
					required_by: [
						...(isAdmin() ? ['admin_role'] : []),
						...(isTeamOwner() ? ['team_owner'] : [])
					],
					recovery_codes_remaining: state.unused.length
				}
			}
		};
	}

	function answer(endpoint: string, body: Record<string, string>): Captured {
		switch (endpoint) {
			case 'POST login':
				if (body.password !== MOCK_PASSWORD) return { status: 401, body: { message: 'Salah.' } };
				state.session = state.enabled ? 'pending' : 'signed_in';
				state.stale = false;
				return state.enabled ? waiting(202) : user;
			case 'GET two-factor-challenge':
				return state.session === 'pending' ? waiting(200) : capturedTwoFactor('challenge-expired');
			case 'POST two-factor-challenge':
				if (state.session !== 'pending') return capturedTwoFactor('challenge-expired');
				if (!accepts(body)) return capturedTwoFactor('code-invalid');
				state.session = 'signed_in';
				state.stale = false;
				return user;
			case 'POST logout':
				state.session = 'guest';
				return { status: 204, body: null };
		}
		if (state.session !== 'signed_in') return unauthenticated;
		if (endpoint === 'GET user') return user;
		if (endpoint === 'GET two-factor') return status();
		if (endpoint === 'POST two-factor/confirm') {
			if (body.code !== MOCK_CODE) return capturedTwoFactor('code-invalid');
			state.enabled = true;
			state.unused = [...MOCK_RECOVERY_CODES];
			return capturedTwoFactor('recovery-codes');
		}
		if (endpoint === 'POST confirm') {
			const proven = state.enabled ? accepts(body) : body.password === MOCK_PASSWORD;
			if (!proven)
				return capturedTwoFactor(state.enabled ? 'code-invalid' : 'reauth-password-wrong');
			state.stale = false;
			return capturedTwoFactor('reauth-confirmed');
		}
		if (state.stale) return capturedTwoFactor(state.enabled ? 'reauth-code' : 'reauth-password');
		if (endpoint === 'POST two-factor') return capturedTwoFactor('enrolment');
		if (endpoint === 'POST two-factor/recovery-codes') {
			state.unused = [...MOCK_RECOVERY_CODES];
			return capturedTwoFactor('recovery-codes');
		}
		if (endpoint === 'DELETE two-factor') {
			if (required()) {
				return capturedTwoFactor(isAdmin() ? 'disable-refused' : 'team-disable-refused-team-owner');
			}
			state.enabled = false;
			state.unused = [];
			state.session = 'guest';
			return capturedTwoFactor('disable');
		}
		throw new Error(`No mock for ${endpoint}`);
	}

	await page.route(
		/\/api\/v1\/auth\/(user|login|logout|confirm|two-factor(-challenge|\/confirm|\/recovery-codes)?)$/,
		(route) => {
			const request = route.request();
			const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\/auth\//, '');
			const body = request.postData() ? request.postDataJSON() : {};
			state.sent.push({ path, method: request.method(), body });
			const answered = answer(`${request.method()} ${path}`, body);
			if (state.loseConfirm && path === 'two-factor/confirm') {
				state.loseConfirm = false;
				state.session = 'guest';
				return route.abort('connectionreset');
			}
			return reply(route, answered);
		}
	);

	return state;
}
