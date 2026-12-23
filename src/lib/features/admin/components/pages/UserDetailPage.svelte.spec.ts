import { QueryClient } from '@tanstack/svelte-query';
import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { toast } from 'svelte-sonner';
import { apiRequest } from '$lib/api/client';
import { apiErrorFromResponse } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import adminFixture from '../../../../../../tests/fixtures/admin/current-user.json';
import detailOff from '../../../../../../tests/fixtures/admin/user-detail.json';
import detailOn from '../../../../../../tests/fixtures/admin/user-detail-two-factor.json';
import promoted from '../../../../../../tests/fixtures/admin/user-role.json';
import reset from '../../../../../../tests/fixtures/admin/user-two-factor-reset.json';
import resetAdmin from '../../../../../../tests/fixtures/admin/user-two-factor-reset-admin.json';
import resetNotEnabled from '../../../../../../tests/fixtures/admin/user-two-factor-reset-not-enabled.json';
import resetSelf from '../../../../../../tests/fixtures/admin/user-two-factor-reset-self.json';
import { ADMIN_TWO_FACTOR_COPY as COPY } from '../../two-factor-copy';
import UserDetailPage from './UserDetailPage.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/admin/users/3') } }));
vi.mock('$app/navigation', () => ({
	goto: vi.fn().mockResolvedValue(undefined),
	beforeNavigate: vi.fn()
}));
vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ID = String(detailOn.body.data.user.id);
const RESET = `POST api/v1/admin/users/${ID}/two-factor/reset`;
const ROLE = `PATCH api/v1/admin/users/${ID}/role`;
const REASON = 'Video call, tiket 412';

let answers: Record<string, () => Promise<unknown>>;
const request = vi.mocked(apiRequest);
const calls = (key: string) =>
	request.mock.calls.filter(([path, options]) => `${options?.method ?? 'GET'} ${path}` === key);
const refusal =
	({ status, body }: { status: number; body: { message: string; code: string } }) =>
	() =>
		Promise.reject(apiErrorFromResponse(status, { apiMessage: body.message, code: body.code }));

function detail(change: object = {}, from: { body: { data: { user: object } } } = detailOn) {
	return async () => ({ data: { ...from.body.data, user: { ...from.body.data.user, ...change } } });
}

beforeEach(() => {
	vi.mocked(toast.success).mockClear();
	answers = {
		[`GET api/v1/admin/users/${ID}`]: detail(),
		'GET api/v1/auth/user': async () => adminFixture.body,
		'POST api/v1/auth/confirm': () => answerFromFixture('reauth-confirmed'),
		[RESET]: async () => reset.body,
		[ROLE]: async () => promoted.body
	};
	request.mockReset().mockImplementation((path, options) => {
		const known = answers[`${options?.method ?? 'GET'} ${path}`];
		return known ? known() : new Promise(() => {});
	});
});

/** `AdminGuard` has read the admin's own status before this page renders. */
function open() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const { data } = getTwoFactorFixture('status-required-on').body as { data: object };
	client.setQueryData(queryKeys.auth.twoFactor, data);
	return render(QueryTestHost, {
		props: { component: UserDetailPage, props: { id: ID }, client }
	});
}
const resetButton = () =>
	page.getByTestId('admin-danger-zone').getByRole('button', { name: COPY.reset });
const dialog = () => page.getByRole('dialog', { name: COPY.resetTitle });
const reason = () => dialog().getByLabelText(/^Alasan/);
const stepUp = () => page.getByRole('dialog', { name: 'Pastikan ini kamu' });

async function askReset() {
	await open();
	await resetButton().click();
	await reason().fill(REASON);
	await dialog().getByRole('button', { name: COPY.reset }).click();
}

describe('the two-factor status of an account', () => {
	it('says since when it is on', async () => {
		await open();
		await expect.element(page.getByText('Aktif sejak 23 Des 2026')).toBeVisible();
	});

	it('says it is off, and then has nothing to reset', async () => {
		answers[`GET api/v1/admin/users/${ID}`] = detail({}, detailOff);
		await open();
		await expect.element(page.getByText(COPY.off, { exact: true })).toBeVisible();
		await expect.element(resetButton()).not.toBeInTheDocument();
	});

	it('leaves it out for an API that does not say', async () => {
		answers[`GET api/v1/admin/users/${ID}`] = detail({ two_factor_enabled: undefined });
		await open();
		await expect.element(page.getByText('Terdaftar')).toBeVisible();
		await expect.element(page.getByText(COPY.name)).not.toBeInTheDocument();
	});

	it('asks for the role of another admin to go first', async () => {
		answers[`GET api/v1/admin/users/${ID}`] = detail({ role: 'admin' });
		await open();
		await expect.element(page.getByText(COPY.resetAdminFirst)).toBeVisible();
		await expect.element(resetButton()).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Cabut peran admin' })).toBeVisible();
	});

	it('does not offer to reset the own account', async () => {
		answers[`GET api/v1/admin/users/${ID}`] = detail({
			id: adminFixture.body.data.id,
			role: 'admin'
		});
		await open();
		await expect.element(page.getByText(/Aktif sejak/)).toBeVisible();
		await expect.element(page.getByTestId('admin-danger-zone')).not.toBeInTheDocument();
	});
});

describe('resetting it', () => {
	it('says what happens and how to verify the person, and needs a reason', async () => {
		await open();
		await resetButton().click();
		// It starts at the top: what happens and how to verify come before the reason.
		await vi.waitFor(() =>
			expect(document.activeElement?.textContent).toContain('Rani Putri (@rani)')
		);
		await expect.element(dialog()).toHaveTextContent(COPY.resetConsequence);
		for (const effect of COPY.resetEffects) {
			await expect.element(dialog()).toHaveTextContent(effect);
		}
		const verify = dialog().getByTestId('reset-two-factor-verify');
		await expect.element(verify).toHaveTextContent('diverifikasi 11 Nov 2026');
		await dialog().getByRole('button', { name: COPY.reset }).click();
		await expect.element(dialog().getByRole('alert')).toHaveTextContent('Isi alasan dulu.');
		expect(calls(RESET)).toHaveLength(0);
	});

	it('sends the reason and says what the owner does next', async () => {
		await askReset();
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(calls(RESET)[0][1]?.json).toEqual({ reason: REASON });
		expect(toast.success).toHaveBeenCalledWith(COPY.resetDone('Rani Putri'));
	});

	it('confirms the admin first when the login is old, and keeps the reason', async () => {
		answers[RESET] = () => answerFromFixture('reauth-code');
		await askReset();
		await expect.element(stepUp().getByLabelText('Kode 6 angka')).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(stepUp()).not.toBeInTheDocument();
		await expect.element(reason()).toHaveValue(REASON);
		await expect.element(reason()).toHaveFocus();
		await expect.element(dialog().getByRole('alert')).not.toBeInTheDocument();

		const refusals = ['reauth-code'];
		answers[RESET] = async () => {
			const name = refusals.shift();
			return name ? answerFromFixture(name) : reset.body;
		};
		await dialog().getByRole('button', { name: COPY.reset }).click();
		await stepUp().getByLabelText('Kode 6 angka').fill('246810');
		await userEvent.keyboard('{Enter}');
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(calls(RESET).map(([, options]) => options?.json)).toEqual(
			Array(3).fill({ reason: REASON })
		);
	});

	it.each([
		['the own account', resetSelf],
		['an account that became admin', resetAdmin],
		['an account that turned it off meanwhile', resetNotEnabled]
	])('explains the refusal for %s and reads the account again', async (_, fixture) => {
		answers[RESET] = refusal(fixture);
		await askReset();
		await expect.element(dialog().getByRole('alert')).toHaveTextContent(fixture.body.message);
		await expect.element(reason()).toHaveValue(REASON);
		await vi.waitFor(() => expect(calls(`GET api/v1/admin/users/${ID}`).length).toBe(2));
	});
});

describe('changing the role', () => {
	const promote = () => page.getByRole('dialog', { name: 'Jadikan admin?' });

	it('goes through the same confirmation, without losing the reason', async () => {
		const refusals = ['reauth-code'];
		answers[ROLE] = async () => {
			const name = refusals.shift();
			return name ? answerFromFixture(name) : promoted.body;
		};
		await open();
		await page.getByRole('button', { name: 'Jadikan admin' }).click();
		await promote()
			.getByLabelText(/^Alasan/)
			.fill('Asisten pilot');
		await promote().getByRole('button', { name: 'Jadikan admin' }).click();
		await stepUp().getByLabelText('Kode 6 angka').fill('246810');
		await userEvent.keyboard('{Enter}');
		await expect.element(promote()).not.toBeInTheDocument();
		expect(calls(ROLE).map(([, options]) => options?.json)).toEqual(
			Array(2).fill({ role: 'admin', reason: 'Asisten pilot' })
		);
	});

	it.each([
		['mentions that the admin area waits for it', detailOff, true],
		['says nothing about it when it is on already', detailOn, false]
	])('%s', async (_, from, mentioned) => {
		answers[`GET api/v1/admin/users/${ID}`] = detail({}, from);
		await open();
		await page.getByRole('button', { name: 'Jadikan admin' }).click();
		await expect.element(promote()).toBeVisible();
		if (mentioned) await expect.element(promote()).toHaveTextContent(COPY.promoteWithout);
		else await expect.element(promote()).not.toHaveTextContent(COPY.promoteWithout);
	});
});
