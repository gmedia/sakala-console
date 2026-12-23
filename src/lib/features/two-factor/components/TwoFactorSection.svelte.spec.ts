import { QueryClient } from '@tanstack/svelte-query';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { apiRequest } from '$lib/api/client';
import { NetworkError, apiErrorFromResponse } from '$lib/api/errors';
import { consumeTwoFactorDisabledNotice } from '$lib/features/auth/session-notice';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { TWO_FACTOR_COPY as COPY } from '../copy';
import TwoFactorSection from './TwoFactorSection.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const STATUS = 'GET api/v1/auth/two-factor';
const START = 'POST api/v1/auth/two-factor';
const CONFIRM = 'POST api/v1/auth/two-factor/confirm';
const REGENERATE = 'POST api/v1/auth/two-factor/recovery-codes';
const DISABLE = 'DELETE api/v1/auth/two-factor';

type Data<T> = { data: T };
const SECRET = (getTwoFactorFixture('enrolment').body as Data<{ secret: string }>).data.secret;
const CODES = (getTwoFactorFixture('recovery-codes').body as Data<{ recovery_codes: string[] }>)
	.data.recovery_codes;

let answers: Record<string, () => Promise<unknown>>;
let client: QueryClient;
let writeText: ReturnType<typeof vi.fn>;
const request = vi.mocked(apiRequest);
const fixture = (name: string) => () => answerFromFixture(name);
const codesLeft = (left: number) => async () => {
	const { data } = getTwoFactorFixture('status-on').body as Data<object>;
	return { data: { ...data, recovery_codes_remaining: left } };
};

beforeEach(() => {
	sessionStorage.clear();
	vi.mocked(goto).mockReset();
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	answers = {
		[STATUS]: fixture('status-off'),
		[START]: fixture('enrolment'),
		[CONFIRM]: fixture('recovery-codes'),
		[REGENERATE]: fixture('recovery-codes'),
		[DISABLE]: fixture('disable'),
		'POST api/v1/auth/confirm': fixture('reauth-confirmed'),
		'GET api/v1/auth/user': fixture('challenge-signed-in')
	};
	request.mockReset().mockImplementation((path, options) => {
		const known = answers[`${options?.method ?? 'GET'} ${path}`];
		return known ? known() : new Promise(() => {});
	});
	writeText = vi.fn().mockResolvedValue(undefined);
	Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

const open = (props = {}) =>
	render(QueryTestHost, { props: { component: TwoFactorSection, props, client } });
const section = () => page.getByTestId('two-factor-section');
const button = (name: string | RegExp) => page.getByRole('button', { name });
const turnOn = () => button(/^Aktifkan/);
const firstCode = () => page.getByLabelText(COPY.codeLabel);
const inDialog = (name: string) =>
	page.getByRole('dialog').getByRole('button', { name, exact: true });

/** Everything TanStack Query still holds, which must never include what is shown once. */
const cached = () =>
	JSON.stringify([
		client
			.getQueryCache()
			.getAll()
			.map((query) => query.state),
		client
			.getMutationCache()
			.getAll()
			.map((mutation) => mutation.state)
	]);

describe('whether it is offered', () => {
	it.each([
		['the server does not offer it', fixture('status-unavailable')],
		['the API does not know it', () => Promise.reject(apiErrorFromResponse(404))]
	])('stays hidden when %s', async (_, status) => {
		answers[STATUS] = status;
		await open();
		await vi.waitFor(() => expect(request).toHaveBeenCalled());
		await expect.element(section()).not.toBeInTheDocument();
	});

	it('stays manageable for an enrolled account after the server stopped offering it', async () => {
		answers[STATUS] = fixture('status-on-unavailable');
		await open();
		await expect.element(section()).toHaveTextContent('10 dari 10 kode cadangan tersisa');
		await button(/^Matikan/).click();
		await expect.element(page.getByText(COPY.turnOffNoReturn)).toBeVisible();
	});

	it('says so when the status cannot be read, and tries again', async () => {
		answers[STATUS] = () => Promise.reject(new NetworkError());
		await open();
		await expect.element(section()).toHaveTextContent(COPY.loadFailed);
		answers[STATUS] = fixture('status-off');
		await button(COPY.retry).click();
		await expect.element(turnOn()).toBeVisible();
	});
});

describe('turning it on', () => {
	it('shows a QR code and the same secret as text', async () => {
		await open();
		await turnOn().click();
		await expect.element(page.getByRole('img', { name: COPY.qrLabel })).toBeVisible();
		const shown = page.getByTestId('two-factor-secret').element().textContent;
		expect(shown?.replaceAll(' ', '')).toBe(SECRET);
		await button(COPY.copySecret).click();
		expect(writeText).toHaveBeenCalledWith(SECRET);
		await expect
			.element(page.getByText(COPY.openApp))
			.toHaveAttribute('href', expect.stringMatching(/^otpauth:\/\/totp\/Sakala/));
	});

	it('asks for the codes to be saved before it is done, and keeps none of it', async () => {
		await open();
		await turnOn().click();
		await firstCode().fill('123 456');
		answers[STATUS] = fixture('status-on');
		await button(COPY.confirm).click();

		await expect.element(page.getByRole('heading', { name: COPY.codesTitle })).toHaveFocus();
		await expect.element(page.getByText(COPY.codesTurnedOn)).toBeVisible();
		await expect.element(page.getByTestId('two-factor-secret')).not.toBeInTheDocument();
		for (const code of CODES) await expect.element(page.getByText(code)).toBeVisible();
		expect(cached()).not.toContain(SECRET);
		expect(cached()).not.toContain(CODES[0]);
		expect(cached()).not.toContain('123456');

		await button(COPY.done).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.savedRequired);
		await button(COPY.copyCodes).click();
		expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
		await page.getByRole('checkbox', { name: COPY.saved }).click();
		await button(COPY.done).click();

		await expect.element(page.getByText(CODES[0])).not.toBeInTheDocument();
		await expect.element(section()).toHaveTextContent(/Aktif sejak/);
		expect(document.body.innerHTML).not.toContain(CODES[0]);
	});

	it('downloads the codes as a text file made in the browser', async () => {
		const blobs: Blob[] = [];
		const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
			blobs.push(blob as Blob);
			return 'blob:test';
		});
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
		await open();
		await turnOn().click();
		await firstCode().fill('123456');
		await button(COPY.confirm).click();
		await button(COPY.download).click();
		const text = await blobs[0].text();
		expect(text).toContain('Akun: rani@example.test');
		expect(text).toContain(CODES.join('\n'));
		create.mockRestore();
		click.mockRestore();
	});

	it('keeps the enrolment after a wrong code', async () => {
		answers[CONFIRM] = fixture('code-invalid');
		await open();
		await turnOn().click();
		await firstCode().fill('000000');
		await button(COPY.confirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Kode salah');
		await expect.element(firstCode()).toHaveFocus();
		await expect.element(page.getByTestId('two-factor-secret')).toBeVisible();
	});

	it.each([
		['again', COPY.confirm, COPY.codesNeverSeen],
		['cancel', COPY.cancel, COPY.confirmUnanswered]
	])('never leaves lost recovery codes unmentioned: %s', async (_, next, message) => {
		const lost = [new NetworkError()];
		answers[CONFIRM] = async () => {
			answers[STATUS] = fixture('status-on');
			const error = lost.shift();
			if (error) throw error;
			return answerFromFixture('enrol-already-enabled');
		};
		await open();
		await turnOn().click();
		await firstCode().fill('123456');
		await button(COPY.confirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('tidak dapat dijangkau');
		await expect.element(firstCode()).toHaveFocus();
		await button(next).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(message);
		await expect.element(button(COPY.regenerate)).toBeVisible();
	});

	it('starts over when the secret expired', async () => {
		answers[CONFIRM] = fixture('confirm-expired');
		await open();
		await turnOn().click();
		await firstCode().fill('123456');
		await button(COPY.confirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.enrolmentExpired);
		await expect.element(page.getByTestId('two-factor-secret')).not.toBeInTheDocument();
		await expect.element(turnOn()).toBeVisible();
	});

	it('drops the secret on cancel', async () => {
		await open();
		await turnOn().click();
		await button(COPY.cancel).click();
		await expect.element(turnOn()).toBeVisible();
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
		expect(document.body.innerHTML).not.toContain(SECRET);
	});

	it('goes through the step-up when the login is too long ago', async () => {
		const refusals = ['reauth-password'];
		answers[START] = async () => answerFromFixture(refusals.shift() ?? 'enrolment');
		await open();
		await turnOn().click();
		await page.getByRole('textbox', { name: COPY.stepUpPassword }).fill('kata-sandi');
		await inDialog(COPY.stepUpConfirm).click();
		await expect.element(page.getByTestId('two-factor-enrolment')).toBeVisible();
	});

	it.each([
		['enrol-already-enabled', COPY.alreadyOn],
		['enrol-unavailable', COPY.notAvailable]
	])('explains %s', async (name, message) => {
		answers[START] = fixture(name);
		await open();
		await turnOn().click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(message);
	});
});

describe('while it is on', () => {
	beforeEach(() => {
		answers[STATUS] = fixture('status-on');
	});

	it.each([
		[3, COPY.codesLow],
		[0, COPY.codesGone]
	])('warns with %i recovery codes left', async (left, message) => {
		answers[STATUS] = codesLeft(left);
		await open();
		await expect.element(page.getByTestId('recovery-codes-low')).toHaveTextContent(message);
	});

	it('does not warn with enough of them', async () => {
		answers[STATUS] = codesLeft(4);
		await open();
		await expect.element(section()).toHaveTextContent('4 dari 10');
		await expect.element(page.getByTestId('recovery-codes-low')).not.toBeInTheDocument();
	});

	it('replaces the recovery codes after a confirmation', async () => {
		await open();
		await button(COPY.regenerate).click();
		expect(request).not.toHaveBeenCalledWith(
			'api/v1/auth/two-factor/recovery-codes',
			expect.anything()
		);
		await inDialog(COPY.regenerateConfirm).click();
		await expect.element(page.getByText(COPY.codesReplaced)).toBeVisible();
		await expect.element(page.getByText(CODES[9])).toBeVisible();
		expect(cached()).not.toContain(CODES[0]);
	});

	it('names what turning it off ends, then hands over to the login page', async () => {
		await open();
		await button(/^Matikan/).click();
		const dialog = page.getByRole('dialog');
		await expect.element(dialog).toHaveTextContent('Semua token API dicabut');
		await expect.element(dialog).toHaveTextContent('Semua perangkat dikeluarkan');
		await inDialog(COPY.turnOffConfirm).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
		expect(consumeTwoFactorDisabledNotice()).toBe(true);
	});

	it('leaves it on when the step-up is cancelled', async () => {
		answers[DISABLE] = fixture('reauth-code');
		await open();
		await button(/^Matikan/).click();
		await inDialog(COPY.turnOffConfirm).click();
		await expect.element(page.getByRole('dialog')).toHaveTextContent(COPY.stepUpTitle);
		await inDialog(COPY.cancel).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await expect.element(button(/^Matikan/)).toBeEnabled();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});

	it('says the old codes may be gone when the answer with new ones is lost', async () => {
		answers[REGENERATE] = () => Promise.reject(new NetworkError());
		await open();
		await button(COPY.regenerate).click();
		await inDialog(COPY.regenerateConfirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.regenerateUnanswered);
	});

	it('shows a refusal next to the buttons', async () => {
		answers[REGENERATE] = () =>
			Promise.reject(apiErrorFromResponse(429, { retryAfterSeconds: 40 }));
		await open();
		await button(COPY.regenerate).click();
		await inDialog(COPY.regenerateConfirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('40 detik');
	});
});

describe('recovery codes whose answer was lost', () => {
	const unseen = () => page.getByTestId('recovery-codes-unseen');
	const newSet = async () => {
		const { data } = getTwoFactorFixture('status-on').body as Data<object>;
		return { data: { ...data, recovery_codes_generated_at: '2026-12-24T01:00:00+00:00' } };
	};

	beforeEach(() => {
		answers[STATUS] = fixture('status-on');
		answers[REGENERATE] = () => Promise.reject(new NetworkError());
	});

	async function regenerate() {
		await button(COPY.regenerate).click();
		await inDialog(COPY.regenerateConfirm).click();
	}

	it('keeps saying so when the retry is cancelled', async () => {
		await open();
		await regenerate();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.regenerateUnanswered);
		answers[REGENERATE] = fixture('reauth-code');
		await regenerate();
		await expect.element(page.getByRole('dialog')).toHaveTextContent(COPY.stepUpTitle);
		await inDialog(COPY.cancel).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.regenerateUnanswered);
	});

	it('mentions codes never shown after signing in again, but only when there are any', async () => {
		const first = await open();
		await regenerate();
		await expect.element(page.getByRole('alert')).toBeVisible();
		// The retry finds the session ended.
		answers[REGENERATE] = () => Promise.reject(apiErrorFromResponse(401));
		await regenerate();
		await vi.waitFor(() =>
			expect(request.mock.calls.filter(([path]) => path.endsWith('/recovery-codes'))).toHaveLength(
				2
			)
		);
		await first.unmount();

		// The lost request never arrived: the codes are still the ones from before.
		client.clear();
		const second = await open();
		await expect.element(section()).toHaveTextContent('10 dari 10');
		await expect.element(unseen()).not.toBeInTheDocument();
		await second.unmount();

		// It did arrive: there is a new set nobody saw.
		client.clear();
		answers[STATUS] = newSet;
		await open();
		await expect.element(unseen()).toHaveTextContent(COPY.codesNeverSeen);
	});
});

describe('an account that must have it', () => {
	it('says why it cannot be turned off, and does not offer it', async () => {
		answers[STATUS] = fixture('status-required-on');
		await open();
		await expect
			.element(page.getByTestId('two-factor-required'))
			.toHaveTextContent(COPY.requiredOn);
		await expect.element(button(COPY.regenerate)).toBeVisible();
		await expect.element(button(/^Matikan/)).not.toBeInTheDocument();
		await expect.element(section()).toHaveTextContent(COPY.learnNewPhoneRequired);
		await expect.element(section()).not.toHaveTextContent(COPY.learnNewPhone);
	});

	it('says what waits for it while it is off', async () => {
		answers[STATUS] = fixture('status-required-off');
		await open();
		await expect
			.element(page.getByTestId('two-factor-required'))
			.toHaveTextContent(COPY.requiredOff);
		await expect.element(turnOn()).toBeVisible();
	});

	it('explains the refusal when the role came after the page was read', async () => {
		answers[STATUS] = fixture('status-on');
		answers[DISABLE] = async () => {
			answers[STATUS] = fixture('status-required-on');
			return answerFromFixture('disable-refused');
		};
		await open();
		await button(/^Matikan/).click();
		await inDialog(COPY.turnOffConfirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.disableRefused);
		await expect.element(button(/^Matikan/)).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});
});

describe('for an admin sent here from the admin area', () => {
	const props = { returnTo: '/admin/users?role=admin' };

	it('starts at this section and goes back once the codes are saved', async () => {
		answers[STATUS] = fixture('status-required-off');
		await open(props);
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
		await turnOn().click();
		await firstCode().fill('123456');
		answers[STATUS] = fixture('status-required-on');
		await button(COPY.confirm).click();
		await page.getByRole('checkbox', { name: COPY.saved }).click();
		expect(goto).not.toHaveBeenCalled();
		await button(COPY.done).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/admin/users?role=admin'));
	});

	it('knows it is on even when the status cannot be read again', async () => {
		answers[STATUS] = fixture('status-required-off');
		await open(props);
		await turnOn().click();
		await firstCode().fill('123456');
		answers[STATUS] = () => Promise.reject(new NetworkError());
		await button(COPY.confirm).click();
		await expect.element(page.getByRole('heading', { name: COPY.codesTitle })).toBeVisible();
		await vi.waitFor(() =>
			expect(client.getQueryData(['auth', 'two-factor'])).toMatchObject({ enabled: true })
		);
	});

	it('offers the way back when it is on already', async () => {
		answers[STATUS] = fixture('status-required-on');
		await open(props);
		await expect
			.element(page.getByRole('link', { name: COPY.backToAdmin }))
			.toHaveAttribute('href', '/admin/users?role=admin');
	});
});

describe('for members and owners of teams that require it', () => {
	const WORKSPACES = 'GET /api/v1/app/workspaces';
	const teams = () => page.getByTestId('two-factor-required-teams');
	const TEAM = 'Tim Facility';
	const teamLink = () => page.getByRole('link', { name: TEAM });

	it('keeps it on for the owner, names the team, and links to where that changes', async () => {
		answers[STATUS] = fixture('team-status-team-owner');
		answers[WORKSPACES] = fixture('team-workspaces-required');
		await open();
		await expect.element(teams()).toHaveTextContent(COPY.requiredByTeams);
		await expect
			.element(teamLink())
			.toHaveAttribute('href', expect.stringMatching(/^\/workspaces\/[0-9a-f-]{36}$/));
		await expect.element(button(/^Matikan/)).not.toBeInTheDocument();
		await expect.element(page.getByTestId('two-factor-required')).not.toBeInTheDocument();
	});

	it('says so without names while the workspaces cannot be read', async () => {
		answers[STATUS] = fixture('team-status-team-owner');
		answers[WORKSPACES] = () => Promise.reject(new NetworkError());
		await open();
		await expect.element(teams()).toHaveTextContent(COPY.requiredByUnknownTeams);
	});

	it('gives an admin who owns such a team both reasons', async () => {
		answers[STATUS] = fixture('team-status-admin-owner');
		answers[WORKSPACES] = fixture('team-workspaces-required');
		await open();
		await expect
			.element(page.getByTestId('two-factor-required'))
			.toHaveTextContent(COPY.requiredOn);
		await expect.element(teamLink()).toBeVisible();
	});

	it('names the teams of a refusal that is newer than the page', async () => {
		answers[STATUS] = fixture('status-on');
		answers[WORKSPACES] = fixture('team-workspaces-optional');
		answers[DISABLE] = async () => {
			answers[STATUS] = fixture('team-status-team-owner');
			return answerFromFixture('team-disable-refused-team-owner');
		};
		await open();
		await button(/^Matikan/).click();
		await inDialog(COPY.turnOffConfirm).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(COPY.disableRefusedByTeams);
		await expect.element(teamLink()).toBeVisible();
		await expect.element(button(/^Matikan/)).not.toBeInTheDocument();
	});

	const compliantMember = async () => {
		const { data } = getTwoFactorFixture('team-workspaces-closed').body as Data<object[]>;
		return { data: data.map((workspace) => ({ ...workspace, you_comply: true })) };
	};

	it.each([
		['warns a plain member which team turning it off closes', 'status-on', true],
		['closes no team while the server does not offer it', 'status-on-unavailable', false]
	])('%s', async (_, status, warns) => {
		answers[STATUS] = fixture(status);
		answers[WORKSPACES] = compliantMember;
		await open();
		await vi.waitFor(() => expect(client.getQueryData(['workspaces', 'list'])).toBeDefined());
		await button(/^Matikan/).click();
		const warning = expect.element(page.getByRole('dialog'));
		if (warns) await warning.toHaveTextContent(COPY.turnOffCloses(TEAM));
		else await warning.not.toHaveTextContent(COPY.turnOffCloses(TEAM));
	});

	it('says what it opens, and opens it as soon as the first code is accepted', async () => {
		answers[WORKSPACES] = fixture('team-workspaces-closed');
		await open({ returnTo: '/projects/p1?tab=x' });
		await expect
			.element(page.getByTestId('two-factor-closed-teams'))
			.toHaveTextContent(COPY.closedTeams(TEAM));
		await turnOn().click();
		await firstCode().fill('123456');
		// The next read is still on its way when the person goes back.
		answers[WORKSPACES] = () => new Promise(() => {});
		await button(COPY.confirm).click();
		await page.getByRole('checkbox', { name: COPY.saved }).click();
		const list = client.getQueryData<{ you_comply: boolean }[]>(['workspaces', 'list'])!;
		expect(list.every((workspace) => workspace.you_comply)).toBe(true);
		await button(COPY.done).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/projects/p1?tab=x'));
	});

	it('counts instead of naming forty class seats or many teams', async () => {
		const { data } = getTwoFactorFixture('team-workspaces-closed').body as Data<object[]>;
		const copies = (count: number, type: string) =>
			Array.from({ length: count }, (_, i) => ({
				...data[1],
				id: `${type}-${i}`,
				name: `N${i}`,
				type
			}));
		answers[WORKSPACES] = async () => ({ data: [data[0], ...copies(40, 'class_seat')] });
		await open();
		const line = () => page.getByTestId('two-factor-closed-teams');
		await expect.element(line()).toHaveTextContent(COPY.closedSeats);
		client.setQueryData(
			['workspaces', 'list'],
			[...copies(40, 'class_seat'), ...copies(6, 'team')].map((item) => ({
				...item,
				you_comply: false
			}))
		);
		await expect.element(line()).toHaveTextContent('N0, N1, N2, dan 3 lainnya');
	});
});
