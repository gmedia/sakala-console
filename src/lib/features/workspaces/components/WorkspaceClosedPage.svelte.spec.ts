import { QueryClient } from '@tanstack/svelte-query';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { queryKeys } from '$lib/api/query-keys';
import { leaveWorkspace, parseWorkspaceList } from '$lib/api/resources/workspaces';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { workspaceSelection } from '../selection.svelte';
import { TEAM_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';
import WorkspaceClosedPage from './WorkspaceClosedPage.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/projects/p1/logs?q=error') }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn(() => new Promise(() => {})) }));
vi.mock('$lib/api/resources/workspaces', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/workspaces')>()),
	leaveWorkspace: vi.fn()
}));

const list = parseWorkspaceList(getTwoFactorFixture('team-workspaces-closed').body);
const [personal, team] = list;
const USER_ID = 2;
let client: QueryClient;
const onCheck = vi.fn<() => Promise<boolean>>();

beforeEach(() => {
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	client.setQueryData(queryKeys.workspaces.list, list);
	client.setQueryData(queryKeys.auth.currentUser, { id: USER_ID });
	workspaceSelection.select(USER_ID, team.id);
	vi.mocked(goto).mockReset();
	vi.mocked(leaveWorkspace).mockReset();
	onCheck.mockReset();
});

const open = (membership: typeof team | null = team) =>
	render(QueryTestHost, {
		props: {
			component: WorkspaceClosedPage,
			props: { workspace: { id: team.id, name: team.name, membership }, onCheck },
			client
		}
	});
const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('WorkspaceClosedPage', () => {
	it('says which team asks, takes focus, and leads to turning it on and back here', async () => {
		await open();
		await expect.element(page.getByRole('heading', { name: COPY.closedTitle })).toHaveFocus();
		await expect.element(page.getByText(COPY.closedLead('Tim Facility'))).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: COPY.closedAction }))
			.toHaveAttribute(
				'href',
				'/settings?tab=account&returnTo=%2Fprojects%2Fp1%2Flogs%3Fq%3Derror'
			);
	});

	it('opens the personal workspace instead', async () => {
		await open();
		await button(COPY.openPersonal).click();
		expect(workspaceSelection.get(USER_ID)).toBe(personal.id);
		expect(goto).toHaveBeenCalledWith('/projects');
	});

	it('checks again, says what came of it, and keeps focus', async () => {
		await open();
		onCheck.mockResolvedValue(true);
		await button(COPY.closedCheck).click();
		await expect.element(page.getByRole('status')).toHaveTextContent(COPY.closedStill);
		await expect.element(button(COPY.closedCheck)).toHaveFocus();
		onCheck.mockResolvedValue(false);
		await button(COPY.closedCheck).click();
		await expect.element(page.getByRole('status')).toHaveTextContent(COPY.closedCheckFailed);
	});

	it('lets the member leave the team', async () => {
		vi.mocked(leaveWorkspace).mockResolvedValue(undefined);
		await open();
		await button(COPY.leave).click();
		await button('Keluar').click();
		await vi.waitFor(() => expect(leaveWorkspace).toHaveBeenCalledWith(team.id));
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/projects', { replaceState: true }));
		expect(workspaceSelection.get(USER_ID)).toBe(personal.id);
	});

	it('tells the only owner what to do first', async () => {
		vi.mocked(leaveWorkspace).mockImplementation(async () => {
			await answerFromFixture('team-leave-last-owner');
		});
		await open({ ...team, role: 'owner' });
		await button(COPY.leave).click();
		await button('Keluar').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.leaveLastOwner);
	});

	it('offers no leaving where the API refuses it: a class seat, or an unknown membership', async () => {
		const seat = { ...team, type: 'class_seat' as const, role: 'viewer' as const };
		const { unmount } = await open(seat);
		await expect.element(page.getByText(COPY.closedSeatLead)).toBeVisible();
		await expect.element(button(COPY.leave)).not.toBeInTheDocument();
		await unmount();
		await open(null);
		await expect.element(page.getByText(COPY.closedLead('Tim Facility'))).toBeVisible();
		await expect.element(button(COPY.leave)).not.toBeInTheDocument();
	});
});
