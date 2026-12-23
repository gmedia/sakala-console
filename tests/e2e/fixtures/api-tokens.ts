import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';

/** Bodies captured from sakala-api main 19bb60e (tests/fixtures/api-tokens). */
export function capturedApiTokens<T = unknown>(name: string): { status: number; body: T } {
	const file = new URL(`../../fixtures/api-tokens/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as { status: number; body: T };
}

type Token = Record<string, unknown> & { id: number; name: string };
type Workspace = { id: string; name: string; slug?: string; role?: string };
type Reply = { status: number; body: unknown };

/** Not a real token, and not the secret-scanning pattern, like the captured fixtures. */
export const MOCK_PLAINTEXT = 'skl_pat_CONTOH_e2e_bukan_token_asli';

export type ApiTokenCall = { method: string; path: string; body: unknown };

function fulfill(route: Route, { status, body }: Reply) {
	return status === 204
		? route.fulfill({ status })
		: route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

/**
 * The account's tokens, kept in memory like the API: creating adds one (newest first) and answers
 * the plaintext once, revoking deletes it. `pilot-limits` (personal) turns the tab on. Register
 * after `mockEveryRoute`, so these win; `workspaces` are the ones that route answers.
 */
export async function mockApiTokensApi(page: Page, workspaces: Workspace[]) {
	const calls: ApiTokenCall[] = [];
	const limits = capturedApiTokens<{ data: Record<string, unknown> }>('pilot-limits-on');
	await page.route(/\/api\/v1\/app\/pilot-limits$/, (route) => fulfill(route, limits));

	const template = capturedApiTokens<{ data: { token: Token } }>('create').body.data.token;
	let tokens: Token[] = [];
	let nextId = 1;
	const limit = 10;

	await page.route(/\/api\/v1\/app\/api-tokens(\/\d+(\/regenerate)?)?$/, (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\/app\//, '');
		const body = request.postData() ? request.postDataJSON() : null;
		calls.push({ method: request.method(), path, body });
		const id = Number(path.split('/')[1]);

		if (request.method() === 'GET') {
			return fulfill(route, {
				status: 200,
				body: { data: tokens, meta: { limit, unexpired_count: tokens.length } }
			});
		}
		if (request.method() === 'DELETE') {
			tokens = path === 'api-tokens' ? [] : tokens.filter((token) => token.id !== id);
			return fulfill(route, { status: 204, body: null });
		}

		if (path.endsWith('/regenerate')) {
			const token = tokens.find((item) => item.id === id);
			return fulfill(route, {
				status: 200,
				body: { data: { plain_text_token: MOCK_PLAINTEXT, token } }
			});
		}

		const input = body as { name: string; workspace_id: string; scopes: string[] };
		const workspace = workspaces.find((item) => item.id === input.workspace_id);
		const token: Token = {
			...template,
			id: nextId++,
			name: input.name,
			workspace: workspace
				? { id: workspace.id, name: workspace.name, slug: workspace.slug ?? 'ws', role: 'owner' }
				: null,
			scopes: input.scopes,
			inactive_scopes: [],
			created_at: new Date().toISOString()
		};
		tokens = [token, ...tokens];
		return fulfill(route, {
			status: 201,
			body: { data: { plain_text_token: MOCK_PLAINTEXT, token } }
		});
	});

	return calls;
}
