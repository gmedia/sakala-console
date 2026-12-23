import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiRequest } from '$lib/api/client';
import { apiErrorFromResponse } from '$lib/api/errors';
import { redirectToGithubAuth } from '$lib/features/auth/utils/oauth';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, errorFromTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { TWO_FACTOR_COPY as COPY } from '../copy';
import StepUpTestHost from './StepUpTestHost.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));
vi.mock('$lib/features/auth/utils/oauth', async (original) => ({
	...(await original<typeof import('$lib/features/auth/utils/oauth')>()),
	redirectToGithubAuth: vi.fn()
}));

const request = vi.mocked(apiRequest);
let confirmAnswers: string[];
const proofs = () =>
	request.mock.calls.filter(([path]) => path === 'api/v1/auth/confirm').map(([, o]) => o?.json);

beforeEach(() => {
	confirmAnswers = ['reauth-confirmed'];
	request.mockReset().mockImplementation(async (path) => {
		if (path === 'api/v1/auth/confirm') return answerFromFixture(confirmAnswers.shift()!);
		throw new Error(`Not needed here: ${path}`);
	});
});

/** An action the API refuses once per named answer, then accepts. */
async function start(...refusals: string[]) {
	const action = vi.fn(async () => {
		const refusal = refusals.shift();
		if (refusal) await answerFromFixture(refusal);
		return 'ok';
	});
	await render(QueryTestHost, {
		props: { component: StepUpTestHost, props: { action } }
	});
	await page.getByRole('button', { name: 'Jalankan' }).click();
	return action;
}
const dialog = () => page.getByRole('dialog');
const confirm = () => dialog().getByRole('button', { name: COPY.stepUpConfirm });
const outcome = () => page.getByTestId('outcome');

describe('StepUpDialog', () => {
	it('stays out of the way when no proof is needed', async () => {
		await start();
		await expect.element(outcome()).toHaveTextContent('selesai: ok');
		await expect.element(dialog()).not.toBeInTheDocument();
	});

	it('asks for the password, then runs the action again', async () => {
		const action = await start('reauth-password');
		const field = dialog().getByRole('textbox', { name: COPY.stepUpPassword });
		await expect.element(field).toHaveFocus();
		await field.fill('kata-sandi');
		await userEvent.keyboard('{Enter}');
		await expect.element(outcome()).toHaveTextContent('selesai: ok');
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(proofs()).toEqual([{ password: 'kata-sandi' }]);
		expect(action).toHaveBeenCalledTimes(2);
	});

	it('takes an app code or a recovery code from an account with a second factor', async () => {
		await start('reauth-code');
		await dialog().getByRole('button', { name: COPY.useRecoveryCode }).click();
		await dialog().getByRole('textbox', { name: COPY.recoveryCodeLabel }).fill('7k2qmx9d4t');
		await confirm().click();
		await expect.element(outcome()).toHaveTextContent('selesai: ok');
		expect(proofs()).toEqual([{ recovery_code: '7K2QM-X9D4T' }]);
	});

	it.each([
		['reauth-password', 'reauth-password-wrong', COPY.stepUpPassword, 'salah', 'Kata sandi salah'],
		['reauth-code', 'code-invalid', COPY.codeLabel, '000000', 'Kode salah']
	])('after %s, shows %s on the field', async (refusal, wrong, label, typed, message) => {
		confirmAnswers = [wrong];
		const action = await start(refusal);
		const field = dialog().getByRole('textbox', { name: label });
		await field.fill(typed);
		await confirm().click();
		await expect.element(dialog().getByRole('alert')).toHaveTextContent(message);
		await expect.element(field).toHaveFocus();
		await expect.element(field).toHaveValue('');
		expect(action).toHaveBeenCalledTimes(1);
	});

	it('checks an empty answer before sending it', async () => {
		await start('reauth-password');
		await confirm().click();
		await expect.element(dialog().getByRole('alert')).toHaveTextContent(COPY.stepUpPasswordMissing);
		expect(proofs()).toEqual([]);
	});

	it('follows an account that got a second factor meanwhile', async () => {
		confirmAnswers = ['reauth-code'];
		await start('reauth-password');
		await dialog().getByRole('textbox', { name: COPY.stepUpPassword }).fill('kata-sandi');
		await confirm().click();
		await expect.element(dialog().getByLabelText(COPY.codeLabel)).toHaveValue('');
	});

	it('sends an account without a password to its provider, and back to this page', async () => {
		await start('reauth-login');
		await expect.element(dialog()).toHaveTextContent(COPY.stepUpLoginBody);
		await expect.element(confirm()).not.toBeInTheDocument();
		await dialog().getByRole('button', { name: 'Masuk ulang lewat GitHub' }).click();
		expect(redirectToGithubAuth).toHaveBeenCalledWith('/settings?tab=api-tokens');
	});

	it.each([
		[['google'], ['Masuk ulang lewat Google']],
		[
			['github', 'google'],
			['Masuk ulang lewat GitHub', 'Masuk ulang lewat Google']
		],
		[[], []],
		[['gitlab'], []]
	])('offers only what is linked to the account: %j', async (providers, offered) => {
		const refusal = errorFromTwoFactorFixture('reauth-login');
		await render(QueryTestHost, {
			props: {
				component: StepUpTestHost,
				props: {
					action: () =>
						Promise.reject(
							apiErrorFromResponse(403, {
								code: refusal.code,
								details: { ...refusal.details, providers }
							})
						)
				}
			}
		});
		await page.getByRole('button', { name: 'Jalankan' }).click();
		await expect.element(dialog()).toBeVisible();
		const buttons = dialog().getByRole('button', { name: /^Masuk ulang/ });
		expect(buttons.elements().map((one) => one.textContent?.trim())).toEqual(offered);
		if (offered.length === 0) {
			await expect.element(dialog()).toHaveTextContent(COPY.stepUpUnsupported);
			await expect.element(dialog()).not.toHaveTextContent(COPY.stepUpLoginBody);
		}
	});

	it('cancels the action when closed, and forgets what was typed', async () => {
		const action = await start('reauth-password', 'reauth-password');
		await dialog().getByRole('textbox', { name: COPY.stepUpPassword }).fill('kata-sandi');
		await userEvent.keyboard('{Escape}');
		await expect.element(outcome()).toHaveTextContent('dibatalkan');
		expect(action).toHaveBeenCalledTimes(1);

		await page.getByRole('button', { name: 'Jalankan' }).click();
		await expect
			.element(dialog().getByRole('textbox', { name: COPY.stepUpPassword }))
			.toHaveValue('');
	});

	it('leaves any other error to the caller', async () => {
		await render(QueryTestHost, {
			props: {
				component: StepUpTestHost,
				props: { action: () => Promise.reject(apiErrorFromResponse(500)) }
			}
		});
		await page.getByRole('button', { name: 'Jalankan' }).click();
		await expect.element(outcome()).toHaveTextContent('gagal: ApiError');
	});
});
