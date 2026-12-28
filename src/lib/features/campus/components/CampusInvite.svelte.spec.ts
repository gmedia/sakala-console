import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getCurrentUser } from '$lib/api/resources/auth';
import {
	getCampusVerification,
	parseCampusVerificationResponse,
	requestCampusCode
} from '$lib/api/resources/institution-verification';
import { parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { errorFromCampusFixture, getCampusFixture } from '$lib/testing/campus-fixtures';
import { CAMPUS_INVITE_COPY as COPY, campusInviteDismissedKey } from '../invite';
import CampusInvite from './CampusInvite.svelte';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/api/resources/auth', () => ({
	getAuthOptions: vi.fn(),
	getCurrentUser: vi.fn(),
	getLegalDocumentStates: vi.fn()
}));
vi.mock('$lib/api/resources/institution-verification', async (original) => ({
	...(await original<typeof import('$lib/api/resources/institution-verification')>()),
	getCampusVerification: vi.fn(),
	requestCampusCode: vi.fn()
}));

const EMAIL = 'rani@mhs.uinsaizu.ac.id';
const user = (id: number, email = EMAIL) => ({ id, email, name: 'Rani Putri' });
const status = (name: string) => parseCampusVerificationResponse(getCampusFixture(name).body);
const limits = (name = 'pilot-limits-none') =>
	parsePilotLimitsResponse(getCampusFixture(name).body);

const renderInvite = (props: Record<string, unknown> = {}) =>
	render(QueryTestHost, {
		props: {
			component: CampusInvite,
			props: { workspace: { type: 'personal' }, limits: limits(), ...props }
		}
	});
const invite = () => page.getByTestId('campus-invite');
/** Long enough for every mocked answer to arrive and render. */
const settle = () => new Promise((done) => setTimeout(done, 50));

beforeEach(() => {
	localStorage.clear();
	vi.mocked(getCurrentUser)
		.mockReset()
		.mockResolvedValue(user(7) as never);
	vi.mocked(getCampusVerification).mockReset().mockResolvedValue(status('status-offer'));
	vi.mocked(requestCampusCode).mockReset();
});

describe('the campus invitation', () => {
	it('leads to the Kampus tab and sends nothing itself', async () => {
		await renderInvite();

		await expect.element(invite()).toBeVisible();
		await expect.element(invite()).toHaveAccessibleName('Dapatkan 1 database 256\u00a0MB');
		await expect
			.element(page.getByRole('link', { name: COPY.open }))
			.toHaveAttribute('href', '/settings?tab=campus');
		expect(requestCampusCode).not.toHaveBeenCalled();
	});

	it.each([
		'status-none',
		'status-offer-null',
		'status-offer-pending',
		'status-offer-expired',
		'status-verified',
		'status-revoked'
	])('stays away with %s', async (name) => {
		vi.mocked(getCampusVerification).mockResolvedValue(status(name));
		await renderInvite();
		await vi.waitFor(() => expect(getCampusVerification).toHaveBeenCalled());
		await settle();
		expect(invite().elements()).toHaveLength(0);
	});

	it('stays away while the claim loads, and when it cannot be read', async () => {
		let fail!: (error: Error) => void;
		vi.mocked(getCampusVerification).mockReturnValue(
			new Promise((_, reject) => (fail = reject)) as never
		);
		await renderInvite();
		await vi.waitFor(() => expect(getCampusVerification).toHaveBeenCalled());
		await settle();
		expect(invite().elements()).toHaveLength(0);

		fail(errorFromCampusFixture('status-off'));
		await settle();
		expect(invite().elements()).toHaveLength(0);
	});

	it.each([
		['a team workspace', { workspace: { type: 'team' } }],
		['a class seat', { workspace: { type: 'class_seat' } }],
		['limits not read', { limits: undefined }],
		['the feature off', { limits: limits('pilot-limits-off') }]
	])('asks the API nothing with %s', async (_, props) => {
		await renderInvite(props);
		await vi.waitFor(() => expect(getCurrentUser).toHaveBeenCalled());
		await settle();
		expect(invite().elements()).toHaveLength(0);
		expect(getCampusVerification).not.toHaveBeenCalled();
	});

	it('is dismissed for good on this browser, for this user', async () => {
		const screen = await renderInvite();
		await page.getByRole('button', { name: COPY.dismiss }).click();
		await expect.element(invite()).not.toBeInTheDocument();
		expect(localStorage.getItem(campusInviteDismissedKey(7))).toBe('1');
		await screen.unmount();

		vi.mocked(getCampusVerification).mockClear();
		const again = await renderInvite();
		await settle();
		expect(invite().elements()).toHaveLength(0);
		expect(getCampusVerification).not.toHaveBeenCalled();
		await again.unmount();

		vi.mocked(getCurrentUser).mockResolvedValue(user(8) as never);
		await renderInvite();
		await expect.element(invite()).toBeVisible();
	});

	it('stays dismissed for the visit when storage refuses', async () => {
		vi.mocked(getCurrentUser).mockResolvedValue(user(10) as never);
		const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		const screen = await renderInvite();
		await page.getByRole('button', { name: COPY.dismiss }).click();
		await expect.element(invite()).not.toBeInTheDocument();
		expect(setItem).toHaveBeenCalled();
		setItem.mockRestore();
		await screen.unmount();

		await renderInvite();
		await vi.waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(2));
		await settle();
		expect(invite().elements()).toHaveLength(0);
	});
});
