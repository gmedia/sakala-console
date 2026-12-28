import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiErrorFromResponse } from '$lib/api/errors';
import {
	acceptLegalDocuments,
	getAuthOptions,
	getLegalDocumentStates,
	parseLegalDocumentStates
} from '$lib/api/resources/auth';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { getLegalFixture } from '$lib/testing/legal-fixtures';
import LegalAcceptanceScreen from './LegalAcceptanceScreen.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn().mockResolvedValue(undefined) }));
vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/resources/auth', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/auth')>()),
	getLegalDocumentStates: vi.fn(),
	acceptLegalDocuments: vi.fn(),
	changePassword: vi.fn(),
	deleteAccount: vi.fn(),
	exportAccountData: vi.fn(),
	forgotPassword: vi.fn(),
	getAuthOptions: vi.fn(),
	getCurrentUser: vi.fn(),
	login: vi.fn(),
	logout: vi.fn(),
	register: vi.fn(),
	requestEmailChange: vi.fn(),
	resendVerificationEmail: vi.fn(),
	resetPassword: vi.fn()
}));

const legal = {
	terms_version: 'syarat-v2',
	acceptable_use_version: 'penggunaan-wajar-v2',
	privacy_notice_version: 'privasi-v1'
};
const submit = () => page.getByRole('button', { name: 'Setuju dan lanjutkan' });

beforeEach(() => {
	vi.mocked(acceptLegalDocuments).mockReset();
	// An API before gmedia/sakala-api#299.
	vi.mocked(getLegalDocumentStates).mockReset().mockRejectedValue(apiErrorFromResponse(405));
	vi.mocked(getAuthOptions)
		.mockReset()
		.mockResolvedValue({
			email_delivery_enabled: true,
			providers: { github: true, google: false },
			legal
		});
});

describe('LegalAcceptanceScreen', () => {
	it('records nothing until the box is ticked', async () => {
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
		await submit().click();

		await expect.element(page.getByText(/Centang pernyataan ini dulu/)).toBeVisible();
		expect(acceptLegalDocuments).not.toHaveBeenCalled();
	});

	it('accepts the versions on screen, whichever those are', async () => {
		vi.mocked(acceptLegalDocuments).mockResolvedValue({} as never);
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
		await page.getByRole('checkbox').click();
		await submit().click();

		expect(acceptLegalDocuments).toHaveBeenCalledWith({
			accept_terms: true,
			terms_version: 'syarat-v2',
			acceptable_use_version: 'penggunaan-wajar-v2'
		});
	});

	it('asks again when a document changed in the meantime', async () => {
		vi.mocked(acceptLegalDocuments).mockRejectedValue(
			apiErrorFromResponse(422, { errors: { terms_version: ['Versi lama.'] } })
		);
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
		await page.getByRole('checkbox').click();
		await submit().click();

		await expect.element(page.getByText(/baru saja diperbarui/)).toBeVisible();
		await expect.element(page.getByRole('checkbox')).not.toBeChecked();
	});

	it('leaves a way out for someone who does not agree', async () => {
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });

		await expect
			.element(page.getByRole('link', { name: 'Unduh data atau hapus akun' }))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
	});
});

describe('what changed since the last agreement', () => {
	const show = (name: string) => {
		vi.mocked(getLegalDocumentStates).mockResolvedValue(
			parseLegalDocumentStates(getLegalFixture(name).body)
		);
		return render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
	};
	const changes = () => page.getByTestId('legal-changes');
	const informed = () => page.getByTestId('legal-informed');

	it('lists the documents that wait, and names the one that asks for nothing apart', async () => {
		await show('states-changed');

		const waiting = page.getByRole('region', { name: 'Yang berubah' });
		await expect.element(waiting.getByRole('listitem')).toHaveLength(3);
		await expect.element(waiting).toHaveTextContent(/Syarat tujuh.*Syarat delapan.*wajar delapan/);
		await expect.element(waiting).not.toHaveTextContent('Privasi');
		await expect
			.element(informed())
			.toHaveTextContent('Pemberitahuan Privasi juga berubah, tapi tidak perlu kamu setujui.');
		await informed().getByText('Lihat perubahannya').click();
		await expect.element(page.getByText('Privasi sembilan.')).toBeVisible();
		await expect.element(page.getByRole('checkbox')).toHaveLength(1);
	});

	it('records the versions the list describes, also when the options are gone', async () => {
		vi.mocked(getAuthOptions).mockRejectedValue(apiErrorFromResponse(500));
		vi.mocked(acceptLegalDocuments).mockResolvedValue({} as never);
		await show('states-changed');
		await page.getByRole('checkbox').click();
		await submit().click();

		expect(acceptLegalDocuments).toHaveBeenCalledWith({
			accept_terms: true,
			terms_version: 'syarat-v8',
			acceptable_use_version: 'penggunaan-wajar-v8'
		});
	});

	it('leaves out a document that is up to date', async () => {
		await show('states-one');

		await expect.element(changes()).toHaveTextContent('Syarat delapan.');
		await expect.element(changes()).not.toHaveTextContent('Penggunaan Wajar');
		await expect.element(informed()).not.toBeInTheDocument();
	});

	it('says so when there is no complete summary', async () => {
		await show('states-no-summary');

		await expect.element(changes()).toHaveTextContent('Ringkasannya tidak tersedia.');
		await expect.element(changes().getByRole('link', { name: 'Syarat Layanan' })).toBeVisible();
	});

	it('calls nothing changed for an account that never agreed before', async () => {
		await show('states-new-account');

		await expect.element(submit()).toBeEnabled();
		await expect.element(changes()).not.toBeInTheDocument();
	});

	it.each([
		['fails', () => Promise.reject(apiErrorFromResponse(500))],
		['answers something else', async () => parseLegalDocumentStates({ data: [{ document: 1 }] })]
	])('is the screen without it when the read %s', async (_case, read) => {
		vi.mocked(getLegalDocumentStates).mockImplementation(read);
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });

		await expect.element(submit()).toBeEnabled();
		await expect.element(changes()).not.toBeInTheDocument();
	});

	it('stops waiting for a read that hangs, and accepts the versions of the options', async () => {
		vi.mocked(acceptLegalDocuments).mockResolvedValue({} as never);
		vi.mocked(getLegalDocumentStates).mockImplementation(
			(signal) =>
				new Promise((_resolve, reject) =>
					signal?.addEventListener('abort', () => reject(signal.reason))
				)
		);
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
		await expect.element(submit(), { timeout: 6_000 }).toBeEnabled();
		await page.getByRole('checkbox').click();
		await submit().click();

		expect(acceptLegalDocuments).toHaveBeenCalledWith(
			expect.objectContaining({ terms_version: 'syarat-v2' })
		);
	});

	it('asks for the tick again when other versions take the place of the list', async () => {
		await show('states-changed');
		let answer: (states: ReturnType<typeof parseLegalDocumentStates>) => void = () => {};
		vi.mocked(getLegalDocumentStates).mockReturnValue(new Promise((resolve) => (answer = resolve)));
		vi.mocked(acceptLegalDocuments).mockRejectedValue(
			apiErrorFromResponse(422, { errors: { terms_version: ['Versi lama.'] } })
		);
		await page.getByRole('checkbox').click();
		await submit().click();
		await expect.element(page.getByText(/baru saja diperbarui/)).toBeVisible();
		// Ticked again while the old list is still there.
		await page.getByRole('checkbox').click();
		await expect.element(page.getByRole('checkbox')).toBeChecked();
		answer(parseLegalDocumentStates(getLegalFixture('states-long').body));

		await expect.element(changes()).toHaveTextContent('relay Tor');
		await expect.element(page.getByRole('checkbox')).not.toBeChecked();
	});

	it('keeps the form in place after a refused version when there never was a summary', async () => {
		vi.mocked(acceptLegalDocuments).mockRejectedValue(
			apiErrorFromResponse(422, { errors: { terms_version: ['Versi lama.'] } })
		);
		await render(QueryTestHost, { props: { component: LegalAcceptanceScreen } });
		await page.getByRole('checkbox').click();
		await submit().click();

		await expect.element(page.getByText(/baru saja diperbarui/)).toBeVisible();
		await vi.waitFor(() => expect(getAuthOptions).toHaveBeenCalledTimes(2));
		expect(getLegalDocumentStates).toHaveBeenCalledTimes(1);
		await expect.element(submit()).toBeEnabled();
	});

	it('goes back to the options when a refused version cannot be read again', async () => {
		await show('states-changed');
		await expect.element(changes()).toBeVisible();
		vi.mocked(getLegalDocumentStates).mockRejectedValue(apiErrorFromResponse(500));
		vi.mocked(acceptLegalDocuments)
			.mockRejectedValueOnce(
				apiErrorFromResponse(422, { errors: { terms_version: ['Versi lama.'] } })
			)
			.mockResolvedValue({} as never);
		await page.getByRole('checkbox').click();
		await submit().click();
		await expect.element(changes()).not.toBeInTheDocument();
		await page.getByRole('checkbox').click();
		await submit().click();

		await vi.waitFor(() =>
			expect(acceptLegalDocuments).toHaveBeenLastCalledWith(
				expect.objectContaining({ terms_version: 'syarat-v2' })
			)
		);
	});
});
