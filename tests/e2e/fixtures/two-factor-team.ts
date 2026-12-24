import type { Page } from '@playwright/test';
import { mockEveryRoute, signedInUser } from './all-routes';
import { capturedApiTokens } from './api-tokens';
import { PROJECT_ID } from './create-project';
import { capturedTwoFactor, mockTwoFactorApi, reply } from './two-factor';

type Workspace = {
	id: string;
	name: string;
	type: string;
	role: string;
	requires_two_factor: boolean;
	you_comply: boolean;
};
type Member = { id: string; role: string; user: { id: number; two_factor_enabled?: boolean } };

const data = <T>(name: string) => (capturedTwoFactor(name).body as { data: T }).data;
const [PERSONAL, CLOSED_TEAM] = data<Workspace[]>('team-workspaces-closed');
export const TEAM = { id: CLOSED_TEAM.id, name: CLOSED_TEAM.name };
export const TEAM_PAGE = `/workspaces/${TEAM.id}`;
export const TEAM_PROJECT = `/projects/${PROJECT_ID}`;
export const INVITATION_PAGE = `/workspace-invitations/${data<{ id: string }>('team-invitation-details').id}`;
/** User IDs in the captured member list. */
const CAPTURED_ID = { owner: 1, member: 2 };

/**
 * A team that can require two-factor authentication, over `mockTwoFactorApi`: like the API, every
 * request about the team or its project is refused while it requires it and the account has none,
 * except the workspace itself and leaving.
 */
export async function mockTeamTwoFactorApi(
	page: Page,
	options: {
		role: 'owner' | 'member';
		required?: boolean;
		enabled?: boolean;
		/** False for someone who still has to accept the invitation. */
		joined?: boolean;
	}
) {
	await mockEveryRoute(page);
	const state = {
		required: options.required ?? true,
		joined: options.joined ?? true,
		/** Every request that was refused, in order. */
		refused: [] as string[],
		changes: [] as unknown[]
	};
	const api = await mockTwoFactorApi(page, {
		enabled: options.enabled ?? false,
		ownsRequiringTeam: () => state.joined && state.required && options.role === 'owner'
	});
	const complies = () => !state.required || !api.available || api.enabled;

	const team = () => ({
		...CLOSED_TEAM,
		role: options.role,
		requires_two_factor: state.required,
		you_comply: complies()
	});
	const workspaces = () => [
		{ ...PERSONAL, name: signedInUser.name, slug: signedInUser.username },
		...(state.joined ? [team()] : [])
	];
	const members = () =>
		data<Member[]>('team-members-optional').map((member) => {
			const me = member.user.id === CAPTURED_ID[options.role];
			const { two_factor_enabled, ...user } = member.user;
			return {
				...member,
				user: {
					...user,
					id: me ? signedInUser.id : member.user.id + 100,
					...(api.available
						? { two_factor_enabled: me ? api.enabled : two_factor_enabled }
						: undefined)
				}
			};
		});

	// Everything about the team or its project, before any other mock answers it.
	await page.route(
		(url) =>
			url.pathname.includes('/api/v1/app/') &&
			(url.href.includes(TEAM.id) || url.pathname.includes(`/projects/${PROJECT_ID}`)),
		(route) => {
			const request = route.request();
			const url = new URL(request.url());
			const path = url.pathname.replace(/^.*\/api\/v1\/app\//, '');
			const method = request.method();
			const base = `workspaces/${TEAM.id}`;
			if (path === `${base}/leave`) {
				state.joined = false;
				return reply(route, capturedTwoFactor('team-leave'));
			}
			if (path === base && method === 'GET') {
				return reply(route, { status: 200, body: { data: team() } });
			}
			// Someone who is not a member learns nothing about the requirement.
			if (!state.joined) {
				return reply(route, { status: 403, body: { message: 'This action is unauthorized.' } });
			}
			if (!complies()) {
				state.refused.push(`${method} ${path}`);
				return reply(route, capturedTwoFactor('team-closed'));
			}
			if (path === base && method === 'PATCH') {
				const body = request.postDataJSON() as { require_two_factor: boolean };
				state.changes.push(body);
				if (body.require_two_factor && !api.available) {
					return reply(route, capturedTwoFactor('team-require-unavailable'));
				}
				if (body.require_two_factor && !api.enabled) {
					return reply(route, capturedTwoFactor('team-require-needs-own'));
				}
				if (!body.require_two_factor && api.stale) {
					return reply(route, capturedTwoFactor('team-unrequire-reauth'));
				}
				state.required = body.require_two_factor;
				return reply(route, { status: 200, body: { data: team() } });
			}
			if (path === `${base}/members`) {
				return reply(route, { status: 200, body: { data: members() } });
			}
			return route.fallback();
		}
	);
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		reply(route, { status: 200, body: { data: workspaces() } })
	);
	await page.route(/\/api\/v1\/app\/workspace-invitations\/[^/?]+(\/accept)?(\?.*)?$/, (route) => {
		if (route.request().method() === 'GET') {
			return reply(route, capturedTwoFactor('team-invitation-details'));
		}
		state.joined = true;
		return reply(route, { status: 200, body: { data: team() } });
	});
	await page.route(/\/api\/v1\/app\/workspace-invitations(\?.*)?$/, (route) =>
		reply(route, capturedTwoFactor('team-invitations-mine'))
	);
	await page.route(/\/api\/v1\/app\/pilot-limits$/, (route) =>
		reply(route, capturedApiTokens('pilot-limits-on'))
	);
	await page.route(/\/api\/v1\/app\/api-tokens$/, (route) => {
		const body = capturedTwoFactor('team-api-tokens-awaiting').body as {
			data: { awaiting_two_factor: boolean }[];
		};
		return reply(route, {
			status: 200,
			body: {
				...body,
				data: body.data.map((token) => ({
					...token,
					awaiting_two_factor: token.awaiting_two_factor && !complies()
				}))
			}
		});
	});

	return { api, state };
}
