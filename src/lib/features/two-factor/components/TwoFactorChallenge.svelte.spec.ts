import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { apiRequest } from '$lib/api/client';
import { NetworkError, apiErrorFromResponse } from '$lib/api/errors';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { TWO_FACTOR_COPY as COPY } from '../copy';
import TwoFactorChallenge from './TwoFactorChallenge.svelte';

const url = vi.hoisted(() => ({ current: new URL('http://localhost/login/verifikasi') }));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return url.current;
		}
	}
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn().mockResolvedValue(undefined) }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const CHALLENGE = 'api/v1/auth/two-factor-challenge';
const request = vi.mocked(apiRequest);

type Answer = () => Promise<unknown>;
/** The API as this page sees it; each test replaces the answers it is about. */
let answers: Record<string, Answer>;
const fixture =
	(name: string): Answer =>
	() =>
		answerFromFixture(name);
const waitingLogin =
	(over: Record<string, unknown>): Answer =>
	async () => {
		const { data } = getTwoFactorFixture('challenge').body as { data: object };
		return { data: { ...data, ...over } };
	};
const sent = () =>
	request.mock.calls
		.filter(([path, options]) => path === CHALLENGE && options?.method === 'POST')
		.map(([, options]) => options?.json);

const open = (search = '') => {
	url.current = new URL(`http://localhost/login/verifikasi${search}`);
	return render(QueryTestHost, { props: { component: TwoFactorChallenge } });
};
const codeField = () => page.getByLabelText(COPY.codeLabel);
const recoveryField = () => page.getByRole('textbox', { name: COPY.recoveryCodeLabel });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const answer = async (code: string) => {
	await codeField().fill(code);
	await button(COPY.challengeSubmit).click();
};

beforeEach(() => {
	localStorage.clear();
	vi.mocked(goto).mockClear();
	answers = {
		[`GET ${CHALLENGE}`]: fixture('challenge'),
		[`POST ${CHALLENGE}`]: fixture('challenge-signed-in'),
		'POST api/v1/auth/logout': async () => undefined
	};
	request.mockReset().mockImplementation((path, options) => {
		const known = answers[`${options?.method ?? 'GET'} ${path}`];
		return known ? known() : Promise.reject(new Error(`Unexpected ${path}`));
	});
});

afterEach(() => vi.useRealTimers());

describe('entering a code', () => {
	it('is ready to type in, for phones and password managers', async () => {
		await open();
		await expect.element(codeField()).toHaveFocus();
		await expect.element(codeField()).toHaveAttribute('autocomplete', 'one-time-code');
		await expect.element(codeField()).toHaveAttribute('inputmode', 'numeric');
		await expect.element(codeField()).not.toHaveAttribute('maxlength');
	});

	it('signs in with a pasted code that has a space, and opens the wanted page', async () => {
		await open('?returnTo=%2Fdatabases');
		await answer('123 456');

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/databases', { replaceState: true }));
		expect(sent()).toEqual([{ code: '123456' }]);
		expect(localStorage.getItem('last_login_provider')).toBe('email');
	});

	it.each([
		['github', '/auth/github/callback'],
		['google', '/dashboard']
	])('goes on to where a %s login lands', async (via, target) => {
		answers[`GET ${CHALLENGE}`] = waitingLogin({ via });
		await open(`?via=${via}`);
		await answer('123456');
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(target, { replaceState: true }));
	});

	it('explains a code of the wrong length without sending it', async () => {
		await open();
		await answer('12345');
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.codeMalformed);
		await expect.element(codeField()).toHaveFocus();
		expect(sent()).toEqual([]);
	});

	it('empties a refused code and reads the reason out', async () => {
		answers[`POST ${CHALLENGE}`] = fixture('code-invalid');
		await open();
		await answer('000000');
		await expect.element(page.getByRole('alert')).toHaveTextContent('Kode salah');
		await expect.element(codeField()).toHaveValue('');
		await expect.element(codeField()).toHaveFocus();
	});

	it('signs in with a recovery code typed in lower case', async () => {
		await open();
		await codeField().fill('12');
		await button(COPY.useRecoveryCode).click();
		await expect.element(recoveryField()).toHaveFocus();
		await expect.element(recoveryField()).toHaveValue('');
		await recoveryField().fill('7k2qm x9d4t');
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sent()).toEqual([{ recovery_code: '7K2QM-X9D4T' }]);
	});

	it('keeps a refused recovery code, which may need one letter fixed', async () => {
		answers[`POST ${CHALLENGE}`] = fixture('code-invalid');
		await open();
		await button(COPY.useRecoveryCode).click();
		await recoveryField().fill('7K2QM-X9D4T');
		await button(COPY.challengeSubmit).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Kode salah');
		await expect.element(recoveryField()).toHaveValue('7K2QM-X9D4T');
	});
});

describe('when it cannot go on', () => {
	it('holds the button for as long as the API says', async () => {
		answers[`POST ${CHALLENGE}`] = fixture('challenge-rate-limited');
		await open();
		await answer('123456');
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.rateLimited('1 menit'));
		await expect.element(page.getByRole('button', { name: /^Coba lagi dalam/ })).toBeDisabled();
		await codeField().click();
		await userEvent.keyboard('{Enter}');
		expect(sent()).toHaveLength(1);
	});

	it('drops the message once the wait is over, with focus still on the code', async () => {
		answers[`POST ${CHALLENGE}`] = () =>
			Promise.reject(apiErrorFromResponse(429, { retryAfterSeconds: 2 }));
		await open();
		await answer('123456');
		await expect.element(page.getByRole('alert')).toBeVisible();
		await expect.element(codeField()).toHaveFocus();
		await expect.element(button(COPY.challengeSubmit)).toBeEnabled();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('links to where the admin can be reached', async () => {
		await open();
		await page.getByText(COPY.troubleLabel).first().click();
		await expect
			.element(page.getByRole('listitem').getByRole('link', { name: COPY.troubleTerms }))
			.toHaveAttribute('href', 'https://sakala.dev/syarat');
	});

	it('says to start over when the wait is longer than the login lives', async () => {
		answers[`POST ${CHALLENGE}`] = () =>
			Promise.reject(apiErrorFromResponse(429, { retryAfterSeconds: 2_400 }));
		await open();
		await answer('123456');
		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent(COPY.rateLimitedPastExpiry('40 menit'));
	});

	it.each(['GET', 'POST'])('starts over when %s says the login ended', async (method) => {
		answers[`${method} ${CHALLENGE}`] = fixture('challenge-expired');
		await open('?returnTo=%2Fdatabases');
		if (method === 'POST') await answer('123456');

		await expect.element(page.getByRole('heading', { name: COPY.expiredTitle })).toBeVisible();
		await expect.element(page.getByText(COPY.expiredBody)).toHaveFocus();
		await expect.element(codeField()).not.toBeInTheDocument();
		await button(COPY.loginAgain).click();
		expect(goto).toHaveBeenCalledWith('/login?returnTo=%2Fdatabases', { replaceState: true });
	});

	it('ends by itself when the time is up', async () => {
		answers[`GET ${CHALLENGE}`] = waitingLogin({ expires_in: 2 });
		await open();
		await expect.element(codeField()).toBeVisible();
		await expect.element(page.getByText(COPY.expiredBody)).toBeVisible();
	});

	it('keeps the page a provider login wanted when starting over', async () => {
		localStorage.setItem('return_url', '/valkeys');
		answers[`GET ${CHALLENGE}`] = fixture('challenge-expired');
		await open('?via=github');
		await button(COPY.loginAgain).click();
		expect(goto).toHaveBeenCalledWith('/login?returnTo=%2Fvalkeys', { replaceState: true });
		expect(localStorage.getItem('return_url')).toBeNull();
	});

	it('offers another try when the page cannot be loaded, and when a code cannot be sent', async () => {
		answers[`GET ${CHALLENGE}`] = () =>
			Promise.reject(apiErrorFromResponse(429, { retryAfterSeconds: 5 }));
		await open();
		await expect.element(page.getByRole('alert')).toBeVisible();
		answers[`GET ${CHALLENGE}`] = fixture('challenge');
		answers[`POST ${CHALLENGE}`] = () => Promise.reject(new NetworkError());
		await button(COPY.retry).click();
		await answer('123456');
		await expect.element(page.getByRole('alert')).toHaveTextContent('tidak dapat dijangkau');
		await expect.element(codeField()).toHaveValue('123456');
	});

	it.each([
		['the API drops the login', async () => undefined],
		['even the logout fails', () => Promise.reject(new NetworkError())]
	])('goes back to login when %s', async (_, logout) => {
		answers['POST api/v1/auth/logout'] = logout;
		await open();
		await button(COPY.cancelLogin).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login', { replaceState: true }));
		expect(request).toHaveBeenCalledWith('api/v1/auth/logout', { method: 'POST' });
	});
});
