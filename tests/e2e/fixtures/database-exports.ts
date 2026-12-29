import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { DATABASE_ID, mockDatabaseApi, type DatabaseMockOptions } from './databases';
import { capturedTwoFactor } from './two-factor';

type Reply = { status: number; body: { data?: Record<string, unknown> } & Record<string, unknown> };

/** Captured from sakala-api, with every moment moved so the export was asked for three minutes ago. */
export function capturedExport(name: string): Reply {
	const file = new URL(`../../fixtures/database-exports/${name}.json`, import.meta.url);
	const askedAt = Date.parse('2026-12-29T02:00:00Z');
	const shift = Date.now() - 3 * 60_000 - askedAt;
	return JSON.parse(readFileSync(file, 'utf8'), (key, value) =>
		(key === 'at' || key.endsWith('_at')) && typeof value === 'string'
			? new Date(Date.parse(value) + shift).toISOString()
			: value
	) as Reply;
}

/** Where the mocked link points, and a part of it that must not turn up anywhere. */
export const LINK_URL = (capturedExport('link').body.data as { url: string }).url;
export const LINK_SIGNATURE = 'tanda-tangan-uji';
export const DUMP_NAME = 'toko-kopi-db-2026-12-29.dump';
export const EXPORT_PASSWORD = 'kata-sandi-rani';

/**
 * The export of `DATABASE_ID`, starting as the captured `status`. Like the API it asks for a password
 * before an export, and again before its link, because that confirmation has to be newer.
 */
export async function mockDatabaseExports(
	page: Page,
	{
		status = 'status-none',
		refuse,
		confirmed = false,
		...options
	}: DatabaseMockOptions & {
		status?: string;
		/** A captured refusal of `POST exports`, after the confirmation. */
		refuse?: string;
		/** The session was confirmed a moment ago, also after an export that is already there. */
		confirmed?: boolean;
	} = {}
) {
	const { calls: databaseCalls } = await mockDatabaseApi(page, {
		exportsEnabled: true,
		role: 'owner',
		...options
	});
	const state = { status, confirmed, calls: [] as string[], databaseCalls };

	await page.route('**/api/v1/auth/confirm', (route) => {
		const { password } = route.request().postDataJSON() as { password?: string };
		state.confirmed = password === EXPORT_PASSWORD;
		const { status, body } = capturedTwoFactor(
			state.confirmed ? 'reauth-confirmed' : 'reauth-password-wrong'
		);
		return route.fulfill(
			status === 204 ? { status } : { status, contentType: 'application/json', json: body }
		);
	});

	await page.route(/\/databases\/[^/]+\/exports(\/.*)?$/, (route) => {
		const method = route.request().method();
		const link = route.request().url().endsWith('/link');
		state.calls.push(link ? 'LINK' : method);
		const answer = (name: string) => {
			const { status, body } = capturedExport(name);
			return route.fulfill({ status, json: body });
		};
		if (method === 'GET') return answer(state.status);
		if (method === 'DELETE') {
			state.status = 'status-deleted';
			return answer('delete');
		}
		if (!state.confirmed) return answer(link ? 'link-reauth' : 'request-reauth');
		if (link) {
			state.status = 'status-link-taken';
			return answer('link');
		}
		if (refuse) return answer(refuse);
		state.status = 'status-queued';
		state.confirmed = false;
		return answer('request');
	});

	await page.route('https://s3.export.test/**', (route) =>
		route.fulfill({
			status: 200,
			headers: {
				'Content-Type': 'application/octet-stream',
				'Content-Disposition': `attachment; filename="${DUMP_NAME}"`
			},
			body: 'PGDMP'
		})
	);
	return state;
}

export { DATABASE_ID };
