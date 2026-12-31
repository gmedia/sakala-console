import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { toast } from 'svelte-sonner';
import { PROJECT_WAKE_LIMIT_EXCEEDED } from '$lib/api/errors';
import { resetRateLimit } from '$lib/api/rate-limit';
import { realtimeState } from '$lib/realtime/connection-state.svelte';
import { FILE_STORAGE_GUIDE_URL } from '$lib/config/project';
import { FILE_STORAGE_COPY } from '$lib/features/projects/file-storage';
import { STATIC_FILES_COPY } from '$lib/features/projects/serving';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import {
	baseProject,
	personalWorkspace,
	PROJECT_ID
} from '../../../../../../tests/e2e/fixtures/project-detail';
import { getAbuseFixture } from '$lib/testing/abuse-fixtures';
import ProjectHeaderBannerTestHost from './ProjectHeaderBannerTestHost.svelte';

type Handler = (payload: unknown) => void;
const channels = vi.hoisted(() => new Map<string, Set<(payload: unknown) => void>>());

vi.mock('$lib/features/realtime/use-channel.svelte', () => ({
	usePrivateChannel: (_name: unknown, events: Record<string, Handler>) => {
		for (const [name, handler] of Object.entries(events)) {
			if (!channels.has(name)) channels.set(name, new Set());
			channels.get(name)?.add(handler);
		}
	}
}));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const sleepingProject = { ...baseProject, runtime_status: 'sleeping' };
const counts = { projects_count: 1, active_deployments_count: 0 };
const ownWorkspace = { ...personalWorkspace, ...counts };
const teamWorkspace = {
	id: '01a1cb4a-de55-72db-b810-80611beec465',
	name: 'Kelas Web',
	slug: 'kelas-web',
	type: 'team',
	role: 'viewer',
	limit_profile: null,
	...counts,
	created_at: '2026-01-01T00:00:00+00:00'
};

const pilotLimits = {
	quotas: {
		max_projects_per_user: 5,
		max_active_deployments_per_user: 2,
		max_active_deployments_per_project: 1,
		current_projects_count: 1,
		current_active_deployments_count: 0,
		max_active_containers: 3,
		current_active_containers_count: 3
	},
	runtime_defaults: { memory_mb: 256, cpu_millis: 500, pids_limit: 128 },
	timeouts: { build_timeout_seconds: 600, start_timeout_seconds: 60, command_timeout_seconds: 60 },
	deleted_project_retention_days: 30,
	project_idle_sleep_minutes: 30
};

type Reply = { status: number; body?: unknown };

let project: Record<string, unknown>;
let workspaces: unknown[];
let wakeReply: () => Reply;
let wakeCalls: number;
let extraLimits: Record<string, unknown> = {};
let appealsReply: Reply = { status: 200, body: { data: [] } };
let appealReads = 0;
let cancelReply: () => Reply;
let cancelledPushes: string[];
let deploymentReads = 0;

function json({ status, body }: Reply) {
	return new Response(body === undefined ? null : JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

function answer(request: Request): Response {
	const { pathname } = new URL(request.url);
	if (pathname === '/sanctum/csrf-cookie') return new Response(null, { status: 204 });
	if (pathname === '/api/v1/app/workspaces')
		return json({ status: 200, body: { data: workspaces } });
	if (pathname === '/api/v1/app/pilot-limits')
		return json({ status: 200, body: { data: { ...pilotLimits, ...extraLimits } } });
	if (pathname.endsWith('/appeals')) {
		appealReads += 1;
		return json(appealsReply);
	}
	if (pathname.endsWith('/deployments')) {
		deploymentReads += 1;
		return json({
			status: 200,
			body: {
				data: [],
				meta: { current_page: 1, from: null, last_page: 1, per_page: 6, to: null, total: 0 }
			}
		});
	}
	if (pathname.includes('/waiting-pushes/') && request.method === 'DELETE') {
		cancelledPushes.push(pathname.split('/').at(-1) ?? '');
		return json(cancelReply());
	}
	if (pathname.endsWith('/wake') && request.method === 'POST') {
		wakeCalls += 1;
		return json(wakeReply());
	}
	return json({ status: 200, body: { data: project } });
}

function emit(name: string, payload: unknown) {
	for (const handler of channels.get(name) ?? []) handler(payload);
}

const renderBanner = () =>
	render(QueryTestHost, {
		props: { component: ProjectHeaderBannerTestHost, props: { projectId: PROJECT_ID } }
	});

beforeEach(() => {
	channels.clear();
	realtimeState.status = 'connected';
	project = { ...sleepingProject };
	workspaces = [ownWorkspace];
	wakeCalls = 0;
	cancelledPushes = [];
	cancelReply = () => ({ status: 204 });
	wakeReply = () => ({ status: 202, body: { data: sleepingProject } });
	vi.mocked(toast.success).mockClear();
	vi.mocked(toast.info).mockClear();
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => answer(new Request(input, init)))
	);
});

afterEach(() => {
	resetRateLimit();
	vi.unstubAllGlobals();
});

describe('ProjectHeaderBanner, a sleeping project', () => {
	it('says Tidur, explains it calmly with the workspace window, and keeps the URL', async () => {
		await renderBanner();

		await expect.element(page.getByText('Tidur', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(
				'Proyek ini sedang tidur karena tidak ada pengunjung selama 30 menit. Ini normal: proyek menyala lagi saat URL-nya dibuka, biasanya dalam kurang dari satu menit.'
			);
		await expect
			.element(page.getByTestId('project-public-url'))
			.toHaveAttribute('href', baseProject.public_url);
		await expect.element(page.getByRole('button', { name: 'Bangunkan' })).toBeEnabled();
	});

	it('adds that files inside the container do not survive the sleep, with the guide', async () => {
		project = {
			...sleepingProject,
			stack: { builder: 'dockerfile', provider: 'php', framework: 'laravel', package_manager: null }
		};
		await renderBanner();

		const clause = page.getByTestId('sleeping-file-note');
		await expect.element(clause).toHaveTextContent(FILE_STORAGE_COPY.sleeping);
		await expect
			.element(clause.getByRole('link', { name: /Panduan penyimpanan file/ }))
			.toHaveAttribute('href', `${FILE_STORAGE_GUIDE_URL}#laravel`);
	});

	it('a static site served as files never shows the sleeping notice or Bangunkan', async () => {
		// A stale `sleeping` from before the node's report: the node says files, which never sleep.
		project = { ...sleepingProject, serving_mode: 'files' };
		await renderBanner();

		await expect.element(page.getByText('Live', { exact: true })).toBeVisible();
		await expect
			.element(page.getByTestId('project-header-serving'))
			.toHaveTextContent(STATIC_FILES_COPY.headerFact);
		await expect.element(page.getByText('Tidur', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByTestId('sleeping-file-note')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Bangunkan' })).not.toBeInTheDocument();
	});

	it('the inspection guess alone no longer decides: a container that sleeps says so', async () => {
		project = {
			...sleepingProject,
			serving_mode: 'container',
			variable_changes: {
				requires_build: true,
				reason: 'static_site',
				build_time_prefixes: [],
				build_time_keys: []
			}
		};
		await renderBanner();

		await expect.element(page.getByText('Tidur', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Bangunkan' })).toBeVisible();
	});

	it('Bangunkan asks the API once, says so, and shows Live when the node reports', async () => {
		await renderBanner();
		const button = page.getByRole('button', { name: 'Bangunkan' });

		await button.click();

		await expect.poll(() => wakeCalls).toBe(1);
		await expect.poll(() => vi.mocked(toast.success).mock.calls.length).toBe(1);
		expect(vi.mocked(toast.success).mock.calls[0][0]).toContain('sedang dibangunkan');
		await expect.element(page.getByRole('button', { name: 'Membangunkan...' })).toBeDisabled();

		project = { ...baseProject, runtime_status: 'running' };
		emit('.deployment.updated', {
			sequence: 1,
			project_runtime_status: 'running',
			deployment_id: baseProject.active_deployment_id,
			status: 'succeeded'
		});

		await expect.element(page.getByText('Live', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Bangunkan|Membangunkan/ }))
			.not.toBeInTheDocument();
		expect(wakeCalls).toBe(1);
	});

	it('a full workspace says which limit and how full it is', async () => {
		wakeReply = () => ({
			status: 409,
			body: {
				message: 'Proyek ini belum bisa dibangunkan.',
				code: PROJECT_WAKE_LIMIT_EXCEEDED,
				limit: 3,
				current: 3
			}
		});
		await renderBanner();

		await page.getByRole('button', { name: 'Bangunkan' }).click();

		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent(
				'Batas aplikasi aktif workspace sudah penuh, 3 dari 3. Coba lagi setelah ada proyek lain yang tidur atau dihapus.'
			);
		await expect.element(page.getByRole('button', { name: 'Bangunkan' })).toBeEnabled();
		expect(toast.success).not.toHaveBeenCalled();
	});

	it('a viewer sees the notice and the URL, but no Bangunkan', async () => {
		workspaces = [ownWorkspace, teamWorkspace];
		project = {
			...sleepingProject,
			workspace: {
				id: teamWorkspace.id,
				name: teamWorkspace.name,
				slug: teamWorkspace.slug,
				type: 'team'
			}
		};
		await renderBanner();

		await expect.element(page.getByTestId('read-only-notice')).toBeVisible();
		await expect.element(page.getByText('Tidur', { exact: true })).toBeVisible();
		await expect.element(page.getByTestId('project-public-url')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Bangunkan' })).not.toBeInTheDocument();
	});
});

describe('ProjectHeaderBanner, replica health', () => {
	const live = { ...baseProject, runtime_status: 'running' };
	const badgeOf = () =>
		page.getByTestId('project-replica-health').element().parentElement?.className ?? '';

	it('says nothing about replicas for a single container', async () => {
		project = { ...live, replicas: 1, serving_replicas: 1, replicas_ready: 1 };
		await renderBanner();

		await expect.element(page.getByText('Live', { exact: true })).toBeVisible();
		await expect.element(page.getByTestId('project-replica-health')).not.toBeInTheDocument();
	});

	it('shows 3/3 healthy replicas calmly next to the status', async () => {
		project = { ...live, replicas: 3, serving_replicas: 3, replicas_ready: 3 };
		await renderBanner();

		await expect
			.element(page.getByTestId('project-replica-health'))
			.toHaveTextContent('3/3 replika sehat');
		expect(badgeOf()).not.toContain('text-warning');
	});

	it('warns when fewer replicas are ready than the deployment runs', async () => {
		project = { ...live, replicas: 3, serving_replicas: 3, replicas_ready: 2 };
		await renderBanner();

		await expect
			.element(page.getByTestId('project-replica-health'))
			.toHaveTextContent('2/3 replika sehat');
		expect(badgeOf()).toContain('text-warning');
	});
});

describe('ProjectHeaderBanner, the facts row', () => {
	const live = { ...baseProject, runtime_status: 'running' };

	it('shows the port of an app that listens on one', async () => {
		project = { ...live };
		await renderBanner();

		await expect.element(page.getByTestId('project-header-port')).toBeVisible();
	});

	it('says a static site served as files never sleeps, in place of a port it does not have', async () => {
		project = { ...live, serving_mode: 'files' };
		await renderBanner();

		await expect.element(page.getByText('Deploy terakhir')).toBeVisible();
		await expect.element(page.getByTestId('project-header-port')).not.toBeInTheDocument();
		await expect
			.element(page.getByTestId('project-header-serving'))
			.toHaveTextContent(STATIC_FILES_COPY.headerFact);
	});

	it('keeps Restart in the menu for a static site, switched off with the reason', async () => {
		project = { ...live, serving_mode: 'files' };
		await renderBanner();

		await page.getByTestId('redeploy-menu-trigger').click();
		const item = page.getByTestId('restart-menu-item');
		await expect.element(item).toHaveAttribute('aria-disabled', 'true');
		await expect.element(item).toHaveTextContent(STATIC_FILES_COPY.restartUnavailable);
	});

	it('offers Restart for a container that runs', async () => {
		project = { ...live, serving_mode: 'container' };
		await renderBanner();

		await page.getByTestId('redeploy-menu-trigger').click();
		const item = page.getByTestId('restart-menu-item');
		await expect.element(item).toHaveAttribute('aria-disabled', 'false');
		await expect.element(item).not.toHaveTextContent(STATIC_FILES_COPY.restartUnavailable);
	});

	it('names the last deploy with the time the project list shows', async () => {
		const lastDeployed = new Date(Date.now() - 2 * 60 * 1000).toISOString();
		project = { ...live, last_deployed_at: lastDeployed };
		await renderBanner();

		await expect
			.element(page.getByText('2 menit yang lalu', { exact: true }))
			.toHaveAttribute('datetime', lastDeployed);
	});
});

describe('ProjectHeaderBanner, a suspension', () => {
	const on = { abuse_reports: { enabled: true, max_appeal_length: 2000 } };
	const team = (role: string) => {
		workspaces = [ownWorkspace, { ...teamWorkspace, role }];
		const { id, name, slug, type } = teamWorkspace;
		return { id, name, slug, type };
	};
	const captured = (name: string, role = 'member') => {
		const { status, suspension, runtime_status } = (
			getAbuseFixture(name).body as {
				data: { status: string; suspension: unknown; runtime_status: string };
			}
		).data;
		project = { ...baseProject, status, suspension, runtime_status, workspace: team(role) };
	};
	const reply = (name: string): Reply => {
		const { status, body } = getAbuseFixture(name);
		return { status, body };
	};
	const email = page.getByText(/kirim email ke/);
	const card = page.getByTestId('suspension-appeal');

	beforeEach(() => {
		extraLimits = on;
		appealsReply = reply('appeals-none');
		appealReads = 0;
	});
	afterEach(() => {
		extraLimits = {};
	});

	it.each([
		['off', { abuse_reports: { enabled: false, max_appeal_length: 2000 } }],
		['unknown to the API', {}]
	])('reads as it always did while appeals are %s', async (_state, limits) => {
		extraLimits = limits;
		captured('project-suspended');
		renderBanner();
		await expect.element(page.getByTestId('suspension-reason')).toBeVisible();
		await expect.element(email).toBeVisible();
		await expect.element(card).not.toBeInTheDocument();
		expect(appealReads).toBe(0);
	});

	it('offers an appeal instead of the email address', async () => {
		captured('project-suspended');
		renderBanner();
		await expect.element(card).toBeVisible();
		await expect.element(email).not.toBeInTheDocument();
	});

	it('keeps the email address when the suspension has no record to appeal', async () => {
		captured('project-suspended');
		project = { ...project, suspension: { reason: 'Lama', suspended_at: null } };
		renderBanner();
		await expect.element(email).toBeVisible();
		await expect.element(card).not.toBeInTheDocument();
	});

	it('falls back to the email address when the API refuses to list appeals', async () => {
		captured('project-suspended');
		appealsReply = reply('appeals-forbidden');
		renderBanner();
		await expect.element(email).toBeVisible();
	});

	it('tells a viewer who can appeal, without asking the API for them', async () => {
		captured('project-suspended', 'viewer');
		renderBanner();
		await expect.element(page.getByText(/Owner atau anggota workspace/)).toBeVisible();
		await expect.element(card).not.toBeInTheDocument();
		expect(appealReads).toBe(0);
	});
});

describe('ProjectHeaderBanner, a push that waits for its turn', () => {
	const push = {
		delivery_id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
		commit_sha: 'a3f2c9d0112233445566778899aabbccddeeff00',
		commit_message: 'feat(menu): kategori minuman dingin',
		branch: 'main',
		pushed_by: 'bima',
		waiting_for: 'active_deployment_limit',
		waiting_since: '2026-12-28T08:00:00+00:00',
		expires_at: '2026-12-29T08:00:00+00:00'
	};
	const notice = () => page.getByTestId('waiting-push-notice');

	beforeEach(() => {
		project = { ...baseProject, waiting_push: push };
	});

	it('names the commit and what it waits for, and cancels exactly that push', async () => {
		cancelReply = () => {
			project = { ...baseProject, waiting_push: null };
			return { status: 204 };
		};
		await renderBanner();

		await expect.element(notice()).toHaveTextContent('a3f2c9d');
		await expect.element(notice()).toHaveTextContent('Push oleh bima');
		await expect.element(notice()).toHaveTextContent('batas deployment bersamaan');

		await notice().getByRole('button', { name: 'Jangan deploy push ini' }).click();

		await expect.element(notice()).not.toBeInTheDocument();
		expect(cancelledPushes).toEqual([push.delivery_id]);
		expect(toast.success).toHaveBeenCalledOnce();
	});

	it('shows the newer push when the one on screen was replaced meanwhile', async () => {
		cancelReply = () => {
			project = {
				...baseProject,
				waiting_push: { ...push, delivery_id: 'other', commit_sha: 'b'.repeat(40) }
			};
			return { status: 409, body: { message: 'x', code: 'WAITING_PUSH_GONE' } };
		};
		await renderBanner();
		await notice().getByRole('button', { name: 'Jangan deploy push ini' }).click();

		await expect.element(notice()).toHaveTextContent('bbbbbbb');
		expect(toast.info).toHaveBeenCalledOnce();
		expect(toast.success).not.toHaveBeenCalled();
	});

	it('keeps the notice and says so when cancelling failed', async () => {
		cancelReply = () => ({ status: 500, body: { message: 'Server Error' } });
		await renderBanner();
		await notice().getByRole('button', { name: 'Jangan deploy push ini' }).click();

		await expect.element(notice().getByRole('alert')).toBeInTheDocument();
		await expect
			.element(notice().getByRole('button', { name: 'Jangan deploy push ini' }))
			.toBeEnabled();
	});

	it('lets a viewer read it without the button', async () => {
		workspaces = [ownWorkspace, teamWorkspace];
		project = { ...project, workspace: teamWorkspace };
		await renderBanner();

		await expect.element(notice()).toBeInTheDocument();
		await expect.element(page.getByTestId('read-only-notice')).toBeInTheDocument();
		expect(notice().getByRole('button').elements()).toHaveLength(0);
	});

	it('appears and goes on an open page, with realtime connected and nothing announced', async () => {
		vi.useFakeTimers();
		try {
			const shown = () => document.querySelector('[data-testid="waiting-push-notice"]') !== null;
			project = { ...baseProject, waiting_push: null };
			await render(QueryTestHost, {
				props: {
					component: ProjectHeaderBannerTestHost,
					props: { projectId: PROJECT_ID }
				}
			});
			await vi.advanceTimersByTimeAsync(1_000);
			expect(shown()).toBe(false);

			project = { ...baseProject, waiting_push: push };
			await vi.advanceTimersByTimeAsync(61_000);
			expect(shown()).toBe(true);

			// It started: gone soon, and the list is read for the new deployment.
			const reads = deploymentReads;
			project = { ...baseProject, waiting_push: null };
			await vi.advanceTimersByTimeAsync(12_000);
			expect(shown()).toBe(false);
			expect(deploymentReads).toBeGreaterThan(reads);
		} finally {
			vi.useRealTimers();
		}
	});

	it('stays quiet when nothing waits, or the API does not know waiting pushes', async () => {
		project = { ...baseProject };
		await renderBanner();

		await expect.element(page.getByTestId('project-public-url')).toBeInTheDocument();
		expect(notice().elements()).toHaveLength(0);
	});
});
