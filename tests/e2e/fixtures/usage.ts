import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { mockWorkspaceApi, type WorkspaceOptions } from './workspaces';

/** Bodies captured from sakala-api main 536af89 (tests/fixtures/usage). */
export function capturedUsage(name: string): { status: number; body: unknown } {
	return JSON.parse(
		readFileSync(new URL(`../../fixtures/usage/${name}.json`, import.meta.url), 'utf8')
	);
}

/** 3 February 2027, 10.00 WIB: when the bodies were captured, so "today" is the last day in them. */
export const USAGE_NOW = new Date('2027-02-03T03:00:00Z');

/** Which captured body answers which first day; without one the API answers its own 30 days. */
const BY_START: Record<string, string> = {
	'': 'usage',
	'2027-01-28': 'usage-7-days',
	'2026-11-06': 'usage-90-days'
};

/** The workspace API plus usage, quotas, and limits with metering on or off. */
export async function mockUsageApi(
	page: Page,
	{ metering = true, ...options }: WorkspaceOptions & { metering?: boolean }
) {
	await page.clock.setFixedTime(USAGE_NOW);
	const api = await mockWorkspaceApi(page, options);
	const starts: string[] = [];
	const answer = (name: string) => {
		const { status, body } = capturedUsage(name);
		return { status, contentType: 'application/json', body: JSON.stringify(body) };
	};
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) =>
		route.fulfill(answer(metering ? 'pilot-limits-on' : 'pilot-limits-off'))
	);
	await page.route(/\/api\/v1\/app\/workspaces\/[^/]+\/quotas$/, (route) =>
		route.fulfill(answer('quotas'))
	);
	await page.route(/\/api\/v1\/app\/workspaces\/[^/]+\/usage(\?.*)?$/, (route) => {
		const from = new URL(route.request().url()).searchParams.get('from') ?? '';
		starts.push(from);
		return route.fulfill(answer(metering ? (BY_START[from] ?? 'usage-too-long') : 'usage-off'));
	});
	return { ...api, starts };
}
