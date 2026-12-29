import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { listApiTokens, parseApiTokenList } from '$lib/api/resources/api-tokens';
import { getCurrentUser } from '$lib/api/resources/auth';
import { getPilotLimits, parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { listWorkspaces } from '$lib/api/resources/workspaces';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import listEmpty from '../../../../tests/fixtures/api-tokens/list-empty.json';
import limitsOff from '../../../../tests/fixtures/api-tokens/pilot-limits-off.json';
import limitsOn from '../../../../tests/fixtures/api-tokens/pilot-limits-on.json';
import SettingsPage from './+page.svelte';

const url = vi.hoisted(() => ({ current: new URL('http://localhost/settings') }));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return url.current;
		}
	}
}));
vi.mock('$app/navigation', () => ({
	goto: vi.fn().mockResolvedValue(undefined),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));
vi.mock('$app/paths', () => ({
	resolve: (path: string) => path,
	resolveRoute: (path: string) => path
}));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/api/resources/api-tokens', async (original) => ({
	...(await original<typeof import('$lib/api/resources/api-tokens')>()),
	listApiTokens: vi.fn()
}));
vi.mock('$lib/api/resources/pilot-limits', async (original) => ({
	...(await original<typeof import('$lib/api/resources/pilot-limits')>()),
	getPilotLimits: vi.fn()
}));
vi.mock('$lib/api/resources/workspaces', async (original) => ({
	...(await original<typeof import('$lib/api/resources/workspaces')>()),
	listWorkspaces: vi.fn()
}));
vi.mock('$lib/api/resources/auth', async (original) => ({
	...(await original<typeof import('$lib/api/resources/auth')>()),
	getAuthOptions: vi.fn(() => new Promise(() => {})),
	getCurrentUser: vi.fn()
}));

const sections = () => page.getByTestId('account-settings-sections');

function renderSettings(search: string) {
	url.current = new URL(`http://localhost/settings${search}`);
	return render(QueryTestHost, { props: { component: SettingsPage } });
}

beforeEach(() => {
	vi.mocked(listApiTokens).mockReset().mockResolvedValue(parseApiTokenList(listEmpty.body));
	vi.mocked(listWorkspaces).mockReset().mockResolvedValue([]);
	vi.mocked(getCurrentUser)
		.mockReset()
		.mockReturnValue(new Promise(() => {}) as ReturnType<typeof getCurrentUser>);
});

describe('the Token API tab of account settings', () => {
	it('is hidden while the server has tokens off, and the link from the email opens Profil', async () => {
		vi.mocked(getPilotLimits).mockResolvedValue(parsePilotLimitsResponse(limitsOff.body));
		await renderSettings('?tab=api-tokens');

		await expect
			.element(sections().getByRole('link', { name: 'Profil' }))
			.toHaveAttribute('aria-current', 'page');
		await expect
			.element(sections().getByRole('link', { name: 'Token API' }))
			.not.toBeInTheDocument();
		await expect.element(page.getByTestId('api-tokens-tab')).not.toBeInTheDocument();
		expect(listApiTokens).not.toHaveBeenCalled();
	});

	it('is the last tab where the server has tokens on, and opens from ?tab=api-tokens', async () => {
		vi.mocked(getPilotLimits).mockResolvedValue(parsePilotLimitsResponse(limitsOn.body));
		await renderSettings('?tab=api-tokens');

		await expect.element(sections().getByRole('link').last()).toHaveTextContent('Token API');
		await expect
			.element(sections().getByRole('link', { name: 'Token API' }))
			.toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByTestId('api-tokens-tab')).toBeVisible();
		expect(listApiTokens).toHaveBeenCalled();
	});
});
