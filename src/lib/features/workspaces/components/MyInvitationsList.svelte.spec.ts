import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getTwoFactorStatus } from '$lib/api/resources/two-factor';
import { listMyInvitations, parseInvitationList } from '$lib/api/resources/workspaces';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { getWorkspaceFixture } from '$lib/testing/workspace-fixtures';
import { TEAM_TWO_FACTOR_COPY } from '../two-factor-copy';
import MyInvitationsList from './MyInvitationsList.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn().mockResolvedValue(undefined) }));
vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/api/resources/workspaces', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/workspaces')>()),
	listMyInvitations: vi.fn(),
	listWorkspaces: vi.fn().mockResolvedValue([])
}));
vi.mock('$lib/api/resources/two-factor', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/two-factor')>()),
	getTwoFactorStatus: vi.fn()
}));

type Status = Awaited<ReturnType<typeof getTwoFactorStatus>>;
const status = (name: string) => (getTwoFactorFixture(name).body as { data: Status }).data;
const show = (body: unknown = getTwoFactorFixture('team-invitations-mine').body) => {
	vi.mocked(listMyInvitations).mockResolvedValue(parseInvitationList(body));
	return render(QueryTestHost, { props: { component: MyInvitationsList } });
};
const card = (team: string) => page.getByTestId('invitation-card').filter({ hasText: team });
const warning = (team: string) => card(team).getByTestId('invitation-two-factor');

beforeEach(() => {
	vi.mocked(getTwoFactorStatus).mockReset().mockResolvedValue(status('status-off'));
});

describe('MyInvitationsList', () => {
	it('says which team requires two-factor authentication, and only that one', async () => {
		await show();

		await expect.element(warning('Tim Kampus')).toHaveTextContent(TEAM_TWO_FACTOR_COPY.invitation);
		await expect
			.element(card('Tim Kampus').getByRole('button', { name: 'Terima undangan' }))
			.toBeEnabled();
		await expect.element(card('Tim Facility')).toBeVisible();
		await expect.element(warning('Tim Facility')).not.toBeInTheDocument();
	});

	it('says it while the status of the account is still loading, when accepting already works', async () => {
		vi.mocked(getTwoFactorStatus).mockReturnValue(new Promise(() => {}));
		await show();

		await expect.element(warning('Tim Kampus')).toHaveTextContent(TEAM_TWO_FACTOR_COPY.invitation);
	});

	it('says that nothing is left to do to an account that has it', async () => {
		vi.mocked(getTwoFactorStatus).mockResolvedValue(status('status-on'));
		await show();

		await expect
			.element(warning('Tim Kampus'))
			.toHaveTextContent(TEAM_TWO_FACTOR_COPY.invitationReady);
	});

	it('shows the invitations of an API that does not send the requirement', async () => {
		await show(getWorkspaceFixture('invitations-mine').body);

		await expect
			.element(page.getByRole('button', { name: 'Terima undangan' }).first())
			.toBeEnabled();
		await expect.element(page.getByTestId('invitation-two-factor')).not.toBeInTheDocument();
		expect(getTwoFactorStatus).not.toHaveBeenCalled();
	});
});
