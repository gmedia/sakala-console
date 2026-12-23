import { QueryClient } from '@tanstack/svelte-query';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiRequest } from '$lib/api/client';
import { apiErrorFromResponse, NetworkError } from '$lib/api/errors';
import { parseWorkspaceList } from '$lib/api/resources/workspaces';
import { TWO_FACTOR_COPY } from '$lib/features/two-factor/copy';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { answerFromFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import currentUser from '../../../../../tests/fixtures/admin/current-user.json';
import { TEAM_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';
import TwoFactorRequirementSection from './TwoFactorRequirementSection.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const teamIn = (name: string) =>
	parseWorkspaceList(getTwoFactorFixture(name).body).find(({ type }) => type === 'team')!;
const optional = teamIn('team-workspaces-optional');
const required = teamIn('team-workspaces-required');
const URL_ = `/api/v1/app/workspaces/${optional.id}`;
const MEMBERS = `GET ${URL_}/members`;
const CHANGE = `PATCH ${URL_}`;

let answers: Record<string, () => Promise<unknown>>;
let client: QueryClient;
const request = vi.mocked(apiRequest);
const fixture = (name: string) => () => answerFromFixture(name);

beforeEach(() => {
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	answers = {
		[MEMBERS]: fixture('team-members-optional'),
		'GET api/v1/auth/user': async () => ({ data: { ...currentUser.body.data, id: 1 } }),
		'POST api/v1/auth/confirm': fixture('reauth-confirmed')
	};
	request.mockReset().mockImplementation((path, options) => {
		const known = answers[`${options?.method ?? 'GET'} ${path}`];
		return known ? known() : new Promise(() => {});
	});
});

const open = (workspace = optional) =>
	render(QueryTestHost, {
		props: { component: TwoFactorRequirementSection, props: { workspace }, client }
	});
const section = () => page.getByTestId('team-two-factor');
const dialog = () => page.getByRole('dialog');
const requireButton = () => section().getByRole('button', { name: /^Wajibkan/ });
const stopButton = () => section().getByRole('button', { name: COPY.stop });
const confirm = (name: string) => dialog().getByRole('button', { name, exact: true }).click();
const sent = () =>
	request.mock.calls.filter(([, options]) => options?.method === 'PATCH').map(([, o]) => o?.json);

describe('what the owner sees', () => {
	it('is nothing while two-factor authentication is unavailable and not required', async () => {
		answers[MEMBERS] = fixture('team-members-unavailable');
		await open();
		await vi.waitFor(() => expect(client.isFetching()).toBe(0));
		await expect.element(section()).not.toBeInTheDocument();
	});

	it('is how many members have it, and the way to require it', async () => {
		await open();
		await expect.element(section()).toHaveTextContent(COPY.optional);
		await expect.element(section()).toHaveTextContent(COPY.count(1, 3));
		await expect.element(requireButton()).toBeEnabled();
	});

	it('is the way to turn it on first for an owner without it', async () => {
		answers[MEMBERS] = fixture('team-members-none');
		await open();
		await expect.element(section()).toHaveTextContent(COPY.ownFirst);
		await expect
			.element(section().getByRole('link', { name: COPY.ownFirstAction }))
			.toHaveAttribute(
				'href',
				`/settings?tab=account&returnTo=${encodeURIComponent(`/workspaces/${optional.id}`)}`
			);
		await expect.element(requireButton()).not.toBeInTheDocument();
	});

	it('is that it does nothing now, when the server stopped offering it', async () => {
		answers[MEMBERS] = fixture('team-members-unavailable');
		await open(required);
		await expect.element(section()).toHaveTextContent(COPY.paused);
		await stopButton().click();
		await expect.element(dialog()).toHaveTextContent(COPY.stopNoReturn);
	});
});

describe('requiring it', () => {
	it('says who loses access and what keeps running, before anything is sent', async () => {
		await open();
		await requireButton().click();
		await expect.element(dialog()).toHaveTextContent(COPY.losesAccess(2));
		await expect.element(dialog()).toHaveTextContent('Bima Saputra, Citra Lestari.');
		await expect.element(dialog()).toHaveTextContent(COPY.tokensPause);
		await expect.element(dialog()).toHaveTextContent(COPY.keepsRunning);
		await confirm('Batal');
		expect(sent()).toEqual([]);

		answers[CHANGE] = fixture('team-require');
		await requireButton().click();
		await confirm(COPY.require);
		await vi.waitFor(() => expect(sent()).toEqual([{ require_two_factor: true }]));
		await expect.element(dialog()).not.toBeInTheDocument();
	});

	it('counts from a fresh list, and promises no loss when everyone has it', async () => {
		await open();
		await expect.element(requireButton()).toBeEnabled();
		answers[MEMBERS] = async () => {
			const body = getTwoFactorFixture('team-members-optional').body as {
				data: { user: object }[];
			};
			return {
				data: body.data.map((member) => ({
					...member,
					user: { ...member.user, two_factor_enabled: true }
				}))
			};
		};
		await requireButton().click();
		await expect.element(dialog()).toHaveTextContent(COPY.losesNothing);
		await expect.element(dialog()).not.toHaveTextContent(COPY.tokensPause);
	});

	it.each([
		['the owner lost their own', 'team-require-needs-own', 'team-members-none', COPY.ownFirst],
		[
			'the server stopped offering it',
			'team-require-unavailable',
			'team-members-unavailable',
			COPY.unavailable
		]
	])('explains the refusal when %s meanwhile', async (_, refusal, members, sentence) => {
		await open();
		await requireButton().click();
		answers[CHANGE] = fixture(refusal);
		answers[MEMBERS] = fixture(members);
		await confirm(COPY.require);
		await expect.element(section().getByRole('alert')).toHaveTextContent(sentence);
		await expect.element(requireButton()).not.toBeInTheDocument();
	});

	it.each([
		['the answer never came', () => Promise.reject(new NetworkError()), 'tidak dapat dijangkau'],
		['the role changed', () => Promise.reject(apiErrorFromResponse(403)), 'Hanya pemilik workspace']
	])('stays as it was when %s', async (_, answer, sentence) => {
		await open();
		await requireButton().click();
		answers[CHANGE] = answer;
		await confirm(COPY.require);
		await expect.element(section().getByRole('alert')).toHaveTextContent(sentence);
		await expect.element(requireButton()).toBeEnabled();
	});
});

describe('no longer requiring it', () => {
	it('asks for a confirmation first, and sends it again after that', async () => {
		await open(required);
		await stopButton().click();
		await expect.element(dialog()).toHaveTextContent(COPY.stopEffects[0]);
		answers[CHANGE] = fixture('team-unrequire-reauth');
		await confirm(COPY.stop);
		await page.getByLabelText(TWO_FACTOR_COPY.codeLabel).fill('123456');
		answers[CHANGE] = fixture('team-unrequire');
		await confirm(TWO_FACTOR_COPY.stepUpConfirm);
		await vi.waitFor(() =>
			expect(sent()).toEqual([{ require_two_factor: false }, { require_two_factor: false }])
		);
		await expect.element(section().getByRole('alert')).not.toBeInTheDocument();
	});

	it('changes nothing when the confirmation is given up', async () => {
		await open(required);
		await stopButton().click();
		answers[CHANGE] = fixture('team-unrequire-reauth');
		await confirm(COPY.stop);
		await expect.element(page.getByLabelText(TWO_FACTOR_COPY.codeLabel)).toBeVisible();
		await confirm('Batal');
		await expect.element(dialog()).not.toBeInTheDocument();
		await expect.element(section().getByRole('alert')).not.toBeInTheDocument();
		await expect.element(stopButton()).toBeEnabled();
	});
});
