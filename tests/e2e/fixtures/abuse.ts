import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { mockAdminApi, type RecordedCall } from './admin';
import { TEAM_WORKSPACE } from './databases';
import { baseProject, mockProjectApi, personalWorkspace, PROJECT_ID } from './project-detail';

type Captured<T = unknown> = { status: number; body: T };

/** Bodies captured from sakala-api 374c57d, #294 and #295 (tests/fixtures/abuse). */
export function capturedAbuse<T = unknown>(name: string): Captured<T> {
	const file = new URL(`../../fixtures/abuse/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as Captured<T>;
}

export const REPORTER = { name: 'Rani Pelapor', email: 'rani.pelapor@example.test' };

type Detail = { data: { report: { id: string } } };
export const reportId = (name: string) => capturedAbuse<Detail>(name).body.data.report.id;

/** `POST {report}/{action}` as the API answered it, and what the report reads like afterwards. */
const AFTER: Record<string, string> = {
	triage: 'report-triaged',
	notes: 'report-noted',
	'suspend-project': 'report-suspended',
	'disable-domain': 'report-domain-disabled',
	'lock-bucket': 'report-bucket-locked',
	'lock-valkey': 'report-valkey-locked',
	resolve: 'report-resolved',
	dismiss: 'report-dismissed',
	duplicate: 'report-duplicate',
	'lift-suspension': 'appeal-report-lifted',
	'uphold-suspension': 'appeal-report-upheld'
};

export type AbuseMockOptions = {
	/** The fixture `GET {report}` answers with until an action changes it. */
	report?: string;
	list?: string;
	enabled?: boolean;
	/** Answers an action instead of the default. */
	action?: (action: string, call: RecordedCall) => Captured | undefined;
};

const json = (route: Route, { status, body }: Captured) =>
	route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body ?? {}) });

/** The admin mocks with abuse reports on. Returns the calls, admin ones only. */
export async function mockAbuseAdminApi(
	page: Page,
	{ report = 'report', list = 'list-open', enabled = true, action }: AbuseMockOptions = {}
): Promise<RecordedCall[]> {
	let current = report;
	const calls = await mockAdminApi(page, {
		override: (call) => {
			const [resource, id, name] = call.path.split('/');
			if (resource !== 'abuse-reports') return undefined;
			if (!enabled) return capturedAbuse('list-off');
			if (!id) return capturedAbuse(call.method === 'POST' ? 'report-recorded' : list);
			if (!name) {
				return capturedAbuse(id === reportId('report-recorded') ? 'report-recorded' : current);
			}
			const custom = action?.(name, call);
			if (custom) return custom;
			if (name === 'suspend-owner-projects') return capturedAbuse('owner-suspended');
			current = AFTER[name];
			return capturedAbuse(current);
		}
	});
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) =>
		json(route, capturedAbuse(enabled ? 'pilot-limits-on' : 'pilot-limits-off'))
	);
	return calls;
}

export type AppealMockOptions = {
	/** The project as captured: `project-suspended`, `project-upheld`, or `project-after-lift`. */
	project?: string;
	appeals?: string;
	role?: 'owner' | 'member' | 'viewer';
	/** `unknown`: an API from before abuse reports, which does not send the field. */
	feature?: 'on' | 'off' | 'unknown';
	/** Answers `POST appeals` instead of `appeal-created`. */
	send?: () => Captured;
};

/** The project page of a suspended team project. Returns the calls to the appeal endpoints. */
export async function mockAppealApi(
	page: Page,
	{
		project = 'project-suspended',
		appeals = 'appeals-none',
		role = 'member',
		feature = 'on',
		send
	}: AppealMockOptions = {}
): Promise<{ method: string; body: unknown }[]> {
	const calls: { method: string; body: unknown }[] = [];
	const workspace = { ...TEAM_WORKSPACE, role };
	const { status, suspension, runtime_status } = capturedAbuse<{
		data: { status: string; suspension: unknown; runtime_status: string };
	}>(project).body.data;
	await mockProjectApi(page, {
		project: () => ({
			...baseProject,
			status,
			suspension,
			runtime_status,
			workspace: {
				id: workspace.id,
				name: workspace.name,
				slug: workspace.slug,
				type: workspace.type
			}
		})
	});
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		json(route, {
			status: 200,
			body: {
				data: [{ ...personalWorkspace, projects_count: 1, active_deployments_count: 0 }, workspace]
			}
		})
	);
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) => {
		const limits = capturedAbuse<{ data: Record<string, unknown> }>(
			feature === 'on' ? 'pilot-limits-on' : 'pilot-limits-off'
		);
		if (feature === 'unknown') delete limits.body.data.abuse_reports;
		return json(route, limits);
	});
	let list = appeals;
	await page.route(/\/api\/v1\/app\/projects\/[^/]+\/appeals$/, (route) => {
		const request = route.request();
		calls.push({
			method: request.method(),
			body: request.postData() ? request.postDataJSON() : null
		});
		if (feature !== 'on') return json(route, capturedAbuse('appeals-off'));
		if (role === 'viewer') return json(route, capturedAbuse('appeals-forbidden'));
		if (request.method() === 'GET') return json(route, capturedAbuse(list));
		if (send) return json(route, send());
		list = 'appeals-open';
		return json(route, capturedAbuse('appeal-created'));
	});
	return calls;
}

export const APPEAL_PROJECT_URL = `/projects/${PROJECT_ID}`;
