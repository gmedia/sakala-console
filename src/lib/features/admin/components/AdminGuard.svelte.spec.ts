import { QueryClient } from '@tanstack/svelte-query';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiRequest } from '$lib/api/client';
import { NetworkError, apiErrorFromResponse } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import { ADMIN_WITHOUT_TWO_FACTOR } from '$lib/api/resources/two-factor';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture } from '$lib/testing/two-factor-fixtures';
import currentUser from '../../../../../tests/fixtures/admin/current-user.json';
import { ADMIN_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';
import AdminGuard from './AdminGuard.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/admin/users?role=admin') }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const STATUS_PATH = 'api/v1/auth/two-factor';
let status: () => Promise<unknown>;
let role: 'admin' | 'user';
let client: QueryClient;

beforeEach(() => {
	role = 'admin';
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	vi.mocked(apiRequest)
		.mockReset()
		.mockImplementation(async (path) =>
			path === STATUS_PATH ? status() : { data: { ...currentUser.body.data, role } }
		);
});

const children = createRawSnippet(() => ({ render: () => '<p>Isi area admin</p>' }));
const open = () =>
	render(QueryTestHost, { props: { component: AdminGuard, props: { children }, client } });
const area = () => page.getByText('Isi area admin');
const gate = () => page.getByTestId('admin-two-factor-gate');

describe('AdminGuard', () => {
	it('shows one page with the way to turn it on, and back, instead of the admin area', async () => {
		status = () => answerFromFixture('status-required-off');
		await open();
		await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent(COPY.gateTitle);
		await expect
			.element(page.getByRole('link', { name: COPY.gateAction }))
			.toHaveAttribute('href', '/settings?tab=account&returnTo=%2Fadmin%2Fusers%3Frole%3Dadmin');
		await expect.element(area()).not.toBeInTheDocument();
	});

	it('shows nothing of the admin area until it knows', async () => {
		let answer = () => {};
		status = () =>
			new Promise((resolve) => (answer = () => resolve(answerFromFixture('status-required-on'))));
		await open();
		await vi.waitFor(() => expect(apiRequest).toHaveBeenCalledWith(STATUS_PATH));
		await expect.element(area()).not.toBeInTheDocument();
		await expect.element(gate()).not.toBeInTheDocument();
		answer();
		await expect.element(area()).toBeVisible();
	});

	it.each([
		['it is not required', () => answerFromFixture('status-off')],
		['the API does not know it', () => Promise.reject(apiErrorFromResponse(404))],
		['the status cannot be read', () => Promise.reject(new NetworkError())]
	])('opens the admin area when %s', async (_, answer) => {
		status = answer;
		await open();
		await expect.element(area()).toBeVisible();
	});

	it('stays open when a page inside reads the status again and that fails too', async () => {
		status = () => Promise.reject(apiErrorFromResponse(404));
		await open();
		await expect.element(area()).toBeVisible();
		const shown = area().element();
		await client.refetchQueries({ queryKey: queryKeys.auth.twoFactor });
		expect(shown.isConnected).toBe(true);

		let fail = () => {};
		status = () => new Promise((_, reject) => (fail = () => reject(new NetworkError())));
		const again = client.refetchQueries({ queryKey: queryKeys.auth.twoFactor });
		await vi.waitFor(() =>
			expect(client.getQueryState(queryKeys.auth.twoFactor)?.fetchStatus).toBe('fetching')
		);
		await expect.element(area()).toBeVisible();
		expect(shown.isConnected).toBe(true);
		fail();
		await again;
	});

	it('takes the open admin area away when the API starts to refuse it', async () => {
		status = () => answerFromFixture('status-off');
		await open();
		await expect.element(area()).toBeVisible();
		client.setQueryData(queryKeys.auth.twoFactor, ADMIN_WITHOUT_TWO_FACTOR);
		await expect.element(gate()).toBeVisible();
		await expect.element(area()).not.toBeInTheDocument();
	});

	it('checks again for someone who turned it on elsewhere', async () => {
		status = () => answerFromFixture('status-required-off');
		await open();
		await page.getByRole('button', { name: COPY.gateCheck }).click();
		await expect.element(page.getByRole('status')).toHaveTextContent(COPY.gateStillOff);
		await expect.element(page.getByRole('button', { name: COPY.gateCheck })).toHaveFocus();
		status = () => Promise.reject(new NetworkError());
		await page.getByRole('button', { name: COPY.gateCheck }).click();
		await expect.element(page.getByRole('status')).toHaveTextContent(COPY.gateCheckFailed);
		status = () => answerFromFixture('status-required-on');
		await page.getByRole('button', { name: COPY.gateCheck }).click();
		await expect.element(area()).toBeVisible();
	});

	it('asks nothing about it for someone who is not an admin', async () => {
		role = 'user';
		await open();
		await expect.element(page.getByText('Kamu tidak memiliki akses')).toBeVisible();
		expect(apiRequest).not.toHaveBeenCalledWith(STATUS_PATH);
	});
});
