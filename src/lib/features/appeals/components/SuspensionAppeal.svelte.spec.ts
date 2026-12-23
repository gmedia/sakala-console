import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { NetworkError } from '$lib/api/errors';
import {
	parseProjectAppeal,
	parseProjectAppeals,
	sendProjectAppeal
} from '$lib/api/resources/appeals';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import SuspensionAppeal from './SuspensionAppeal.svelte';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('$lib/api/resources/appeals', async (original) => ({
	...(await original<typeof import('$lib/api/resources/appeals')>()),
	sendProjectAppeal: vi.fn()
}));

const send = vi.mocked(sendProjectAppeal);
const appeals = (name: string) => parseProjectAppeals(getAbuseFixture(name).body);
const suspendedAt = '2026-12-23T14:05:00+00:00';

function show(props: Record<string, unknown> = {}) {
	return render(QueryTestHost, {
		props: {
			component: SuspensionAppeal,
			props: {
				projectId: 'p',
				suspendedAt,
				maxLength: 2000,
				appeals: [],
				loadFailed: false,
				onRetry: vi.fn(),
				...props
			}
		}
	});
}

const field = () => page.getByLabelText('Pesan ke admin');
async function write(text: string) {
	await page.getByRole('button', { name: /^Ajukan/ }).click();
	await expect.element(field()).toHaveFocus();
	await userEvent.fill(field(), text);
	await page.getByRole('button', { name: 'Kirim banding' }).click();
}

beforeEach(() => void send.mockReset());

describe('SuspensionAppeal', () => {
	it('sends the message and moves focus back to the card', async () => {
		send.mockResolvedValue(parseProjectAppeal(getAbuseFixture('appeal-created').body));
		show();
		await write('  Sudah kuperbaiki.  ');
		expect(send).toHaveBeenCalledExactlyOnceWith('p', 'Sudah kuperbaiki.');
		await expect.element(page.getByRole('heading', { name: 'Banding' })).toHaveFocus();
		await expect.element(field()).not.toBeInTheDocument();
	});

	it('asks for words before it sends, and holds to the limit of the server', async () => {
		show({ maxLength: 10 });
		await write('  ');
		await expect.element(field()).toHaveAccessibleDescription(/Tulis dulu/);
		await userEvent.fill(field(), 'terlalu panjang');
		await expect.element(field()).toHaveAccessibleDescription(/paling panjang 10 karakter/);
		await page.getByRole('button', { name: 'Kirim banding' }).click();
		expect(send).not.toHaveBeenCalled();
	});

	it('shows an appeal that waits, without a second form', async () => {
		show({ appeals: appeals('appeals-open') });
		await expect.element(page.getByText('Menunggu keputusan')).toBeVisible();
		await expect
			.element(page.getByTestId('current-appeal'))
			.toHaveTextContent('Ini tugas kuliah keamanan.');
		await expect.element(page.getByRole('button', { name: /Ajukan/ })).not.toBeInTheDocument();
	});

	it('shows the answer after an uphold and lets them appeal again', async () => {
		show({ appeals: appeals('appeals-upheld') });
		await expect.element(page.getByTestId('appeal-answer')).toHaveTextContent('Hapus dulu');
		await page.getByRole('button', { name: 'Ajukan lagi' }).click();
		await expect.element(field()).toBeVisible();
	});

	it('folds away an answer about an earlier suspension', async () => {
		show({ appeals: appeals('appeals-upheld'), suspendedAt: '2027-01-03T00:00:00+00:00' });
		await expect.element(page.getByRole('button', { name: 'Ajukan banding' })).toBeVisible();
		await expect.element(page.getByText('Banding sebelumnya (1)')).toBeVisible();
		await expect.element(page.getByTestId('current-appeal')).not.toBeInTheDocument();
	});

	it.each([
		['sent too late', true],
		['still being typed', false]
	])('keeps words that were %s when someone else was first', async (_when, sent) => {
		send.mockRejectedValue(errorFromAbuseFixture('appeal-already-open'));
		const host = await show();
		if (sent) {
			await write('Pesanku sendiri.');
		} else {
			await page.getByRole('button', { name: 'Ajukan banding' }).click();
			await userEvent.fill(field(), 'Pesanku sendiri.');
		}
		// The host has a prop named `props`, so the options form says which one is meant.
		await host.rerender({
			props: {
				component: SuspensionAppeal,
				props: {
					projectId: 'p',
					suspendedAt,
					maxLength: 2000,
					appeals: appeals('appeals-open'),
					loadFailed: false,
					onRetry: vi.fn()
				}
			}
		} as never);
		const unsent = page.getByTestId('unsent-appeal');
		await expect.element(unsent).toHaveTextContent('pesanmu belum terkirim');
		await expect.element(unsent).toHaveTextContent('Pesanku sendiri.');
	});

	it('does not call our own appeal unsent when it shows up after a lost answer', async () => {
		send.mockRejectedValue(new NetworkError());
		const waiting = appeals('appeals-open');
		const host = await show();
		await write(waiting[0].message ?? '');
		await expect.element(page.getByRole('alert')).toBeVisible();
		await host.rerender({
			props: {
				component: SuspensionAppeal,
				props: {
					projectId: 'p',
					suspendedAt,
					maxLength: 2000,
					appeals: waiting,
					loadFailed: false,
					onRetry: vi.fn()
				}
			}
		} as never);
		await expect.element(page.getByTestId('current-appeal')).toBeVisible();
		await expect.element(page.getByTestId('unsent-appeal')).not.toBeInTheDocument();
	});

	it('points to email when this suspension cannot be appealed', async () => {
		send.mockRejectedValue(errorFromAbuseFixture('appeal-not-available'));
		show();
		await write('Halo.');
		await expect.element(page.getByRole('alert')).toHaveTextContent('lewat email');
		await expect.element(page.getByRole('alert').getByRole('link')).toBeVisible();
		await expect.element(field()).toHaveValue('Halo.');
	});

	it('says how long to wait, and keeps the words after a lost answer', async () => {
		send.mockRejectedValueOnce(errorFromAbuseFixture('appeal-rate-limited'));
		send.mockRejectedValueOnce(new NetworkError());
		show();
		await write('Halo.');
		await expect.element(page.getByRole('alert')).toHaveTextContent(/30 menit/);
		await page.getByRole('button', { name: 'Kirim banding' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('tidak tercatat dua kali');
		await expect.element(field()).toHaveValue('Halo.');
	});

	it('sends once for a double press', async () => {
		send.mockReturnValue(new Promise(() => {}));
		show();
		await page.getByRole('button', { name: 'Ajukan banding' }).click();
		await userEvent.fill(field(), 'Halo.');
		const button = page.getByRole('button', { name: 'Kirim banding' }).element() as HTMLElement;
		button.click();
		button.click();
		await expect.element(page.getByRole('button', { name: 'Mengirim...' })).toBeDisabled();
		expect(send).toHaveBeenCalledOnce();
	});

	it('offers a retry and the email address when the status does not load', async () => {
		const onRetry = vi.fn();
		show({ appeals: undefined, loadFailed: true, onRetry });
		await expect.element(page.getByRole('alert')).toHaveTextContent('belum bisa dimuat');
		await page.getByRole('button', { name: 'Coba lagi' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
