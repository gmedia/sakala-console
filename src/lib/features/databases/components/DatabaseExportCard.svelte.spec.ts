import { QueryClient } from '@tanstack/svelte-query';
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiRequest } from '$lib/api/client';
import { parseDatabaseList } from '$lib/api/resources/databases';
import { errorFromExportFixture, getExportFixture } from '$lib/testing/database-export-fixtures';
import { getDatabaseFixture } from '$lib/testing/database-fixtures';
import { answerFromFixture } from '$lib/testing/two-factor-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { EXPORT_COPY as COPY } from '../exports';
import { downloadDatabaseExport } from '../export-download';
import DatabaseExportCard from './DatabaseExportCard.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const { opened } = vi.hoisted(() => ({ opened: vi.fn() }));
// The real module, sent to a spy instead of `window.location`, which would leave the test page.
vi.mock('../export-download', async (original) => {
	const actual = await original<typeof import('../export-download')>();
	return {
		...actual,
		downloadDatabaseExport: vi.fn((target: Parameters<typeof downloadDatabaseExport>[0]) =>
			actual.downloadDatabaseExport(target, opened)
		)
	};
});

const database = parseDatabaseList(getDatabaseFixture('databases').body)[0];
const LINK = (getExportFixture('link').body as { data: { url: string } }).data.url;
const SIGNATURE = 'tanda-tangan-uji';

const request = vi.mocked(apiRequest);
/** What each kind of request answers, in turn; the last one stays. */
let answers: Record<'GET' | 'POST' | 'LINK' | 'DELETE', string[]>;
let client: QueryClient;

function answer(name: string) {
	const { status, body } = getExportFixture(name);
	if (status >= 400) throw errorFromExportFixture(name);
	return body;
}

beforeEach(() => {
	opened.mockReset();
	answers = {
		GET: ['status-none'],
		POST: ['request'],
		LINK: ['link'],
		DELETE: ['delete']
	};
	request.mockReset().mockImplementation(async (path, options) => {
		if (path === 'api/v1/auth/confirm') return answerFromFixture('reauth-confirmed');
		const kind = path.endsWith('/link') ? 'LINK' : ((options?.method ?? 'GET') as 'GET');
		const queue = answers[kind];
		return answer(queue.length > 1 ? queue.shift()! : queue[0]);
	});
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => vi.useRealTimers());

const calls = (method: string, suffix = '') =>
	request.mock.calls.filter(
		([path, options]) => (options?.method ?? 'GET') === method && path.endsWith(`exports${suffix}`)
	);

async function show(status: string) {
	answers.GET = [status];
	await render(QueryTestHost, {
		props: { component: DatabaseExportCard, props: { database, workspaceId: 'ws-1' }, client }
	});
	await expect.element(card()).toBeVisible();
}
const card = () => page.getByTestId('database-export');
const sentence = () => page.getByTestId('database-export-status');
const askButton = () => page.getByTestId('request-export');
const downloadButton = () => page.getByTestId('download-export');
const deleteButton = () => page.getByTestId('delete-export');

async function confirmPassword() {
	const dialog = page.getByRole('dialog', { name: 'Pastikan ini kamu' });
	await dialog.getByRole('textbox', { name: 'Kata sandi saat ini' }).fill('kata-sandi');
	await userEvent.keyboard('{Enter}');
}

describe('each state', () => {
	it('none: says so and offers one action', async () => {
		await show('status-none');
		await expect.element(sentence()).toHaveTextContent(COPY.noneForOwner);
		await expect.element(askButton()).toHaveTextContent(COPY.request);
		await expect.element(downloadButton()).not.toBeInTheDocument();
		await expect.element(deleteButton()).not.toBeInTheDocument();
	});

	it.each([
		['status-queued', 'Mengantre', COPY.queued],
		['status-running', 'Sedang dibuat', COPY.running]
	])('%s: can only be stopped', async (name, badge, text) => {
		await show(name);
		await expect.element(sentence()).toHaveTextContent(text);
		await expect.element(card()).toHaveTextContent(badge);
		await expect.element(deleteButton()).toHaveTextContent(COPY.stop);
		await expect.element(askButton()).not.toBeInTheDocument();
		await expect.element(page.getByTestId('database-export-refusal')).not.toBeInTheDocument();
	});

	it('ready: size, who asked, no link yet, and the checksum with a pg_restore line', async () => {
		await show('status-ready');
		await expect.element(sentence()).toHaveTextContent(/Siap diunduh sampai/);
		const facts = page.getByTestId('database-export-facts');
		await expect.element(facts).toHaveTextContent(/175,6 MB/);
		await expect.element(facts).toHaveTextContent(/Rani Puspita/);
		await expect.element(facts).toHaveTextContent(COPY.noLink);
		const restore = page.getByTestId('database-export-restore');
		await expect.element(restore).toHaveTextContent('ab'.repeat(32));
		await expect.element(restore).toHaveTextContent(/pg_restore --no-owner --no-acl/);
	});

	it('ready with a taken link: says who took it', async () => {
		await show('status-link-taken');
		await expect
			.element(page.getByTestId('database-export-facts'))
			.toHaveTextContent(/Tautan terakhir diambil Rani Puspita/);
	});

	it.each([
		['status-failed', 'Gagal', /tabel yang sedang diubah/],
		['status-deleted', 'Dihapus', /sudah dihapus/],
		['status-expired', 'Dihapus', /lebih dari 24 jam/]
	])('%s: the reason of the API, and a new export', async (name, badge, text) => {
		await show(name);
		await expect.element(sentence()).toHaveTextContent(text);
		await expect.element(card()).toHaveTextContent(badge);
		await expect.element(askButton()).toBeEnabled();
		await expect.element(deleteButton()).not.toBeInTheDocument();
	});

	it('a used up limit keeps the download and explains the disabled button', async () => {
		await show('status-ready-limit');
		await expect.element(downloadButton()).toBeEnabled();
		await expect.element(askButton()).toBeDisabled();
		await expect
			.element(askButton())
			.toHaveAccessibleDescription(/mencoba lagi mulai 30 Desember 2026/);
	});

	it('a suspension closes the download too', async () => {
		await show('status-suspended');
		await expect.element(downloadButton()).toBeDisabled();
		await expect.element(askButton()).toBeDisabled();
		await expect.element(deleteButton()).toBeEnabled();
		await expect.element(downloadButton()).toHaveAccessibleDescription(/ditangguhkan/);
	});

	it('disappears when exports went off', async () => {
		answers.GET = ['status-off'];
		await render(QueryTestHost, {
			props: { component: DatabaseExportCard, props: { database, workspaceId: 'ws-1' }, client }
		});
		await expect.element(card()).not.toBeInTheDocument();
	});
});

describe('what the answer allows', () => {
	it('a member reads the status without any action', async () => {
		await show('status-member');
		await expect.element(sentence()).toHaveTextContent(/Siap diunduh/);
		await expect.element(page.getByTestId('export-owner-only')).toHaveTextContent(COPY.ownerOnly);
		await expect.element(downloadButton()).not.toBeInTheDocument();
		await expect.element(askButton()).not.toBeInTheDocument();
		await expect.element(deleteButton()).not.toBeInTheDocument();
	});

	it('an admin who is no owner can only delete', async () => {
		await show('status-admin');
		await expect.element(deleteButton()).toHaveTextContent(COPY.remove);
		await expect.element(downloadButton()).not.toBeInTheDocument();
		await expect.element(askButton()).not.toBeInTheDocument();
	});
});

describe('asking for an export', () => {
	it('warns about personal data, confirms who it is, then asks again and shows the queue', async () => {
		answers.POST = ['request-reauth', 'request'];
		await show('status-none');
		await askButton().click();
		const dialog = page.getByRole('dialog', { name: COPY.requestDialogTitle });
		await expect
			.element(dialog)
			.toHaveTextContent(
				'Berkas ini bisa berisi data pribadi pengguna aplikasimu. Simpan di tempat aman dan hapus kalau sudah tidak dipakai.'
			);
		await expect.element(dialog).toHaveTextContent(COPY.replacesOther);

		answers.GET = ['status-queued'];
		await dialog.getByRole('button', { name: COPY.request }).click();
		await confirmPassword();

		await expect.element(sentence()).toHaveTextContent(COPY.queued);
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(calls('POST')).toHaveLength(2);
		// Its button is gone, so the focus lands on the section, not on the page.
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
	});

	it('says that the file on the page is replaced', async () => {
		await show('status-ready');
		await askButton().click();
		await expect.element(page.getByRole('dialog')).toHaveTextContent(COPY.replacesOwn);
	});

	it('keeps the dialog with the words of the API after a refusal', async () => {
		answers.POST = ['request-limit'];
		await show('status-none');
		await askButton().click();
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('button', { name: COPY.request }).click();
		await expect
			.element(dialog.getByRole('alert'))
			.toHaveTextContent(/sudah diekspor 3 kali dalam 24 jam terakhir/);
	});

	it('goes back to the dialog, then to the button, when the confirmation is closed', async () => {
		answers.POST = ['request-reauth'];
		await show('status-none');
		await askButton().click();
		await page.getByRole('dialog').getByRole('button', { name: COPY.request }).click();
		await expect.element(page.getByRole('dialog', { name: 'Pastikan ini kamu' })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		const dialog = page.getByRole('dialog', { name: COPY.requestDialogTitle });
		await expect.element(dialog.getByRole('button', { name: COPY.request })).toBeEnabled();
		await userEvent.keyboard('{Escape}');
		await expect.element(askButton()).toHaveFocus();
		expect(calls('POST')).toHaveLength(1);
	});
});

describe('downloading', () => {
	/** Everything of TanStack Query that outlives the click. */
	const cached = () =>
		JSON.stringify([
			client
				.getQueryCache()
				.getAll()
				.map(({ queryKey, state }) => [queryKey, state]),
			client
				.getMutationCache()
				.getAll()
				.map(({ state }) => state)
		]);

	it('confirms, opens the file at once, and keeps the link nowhere', async () => {
		const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
			vi.spyOn(console, level)
		);
		answers.LINK = ['link-reauth', 'link'];
		await show('status-ready');
		answers.GET = ['status-link-taken'];
		let seen = '';
		const unsubscribe = [client.getQueryCache(), client.getMutationCache()].map((cache) =>
			cache.subscribe(() => (seen += cached()))
		);
		await downloadButton().click();
		await confirmPassword();

		await vi.waitFor(() => expect(opened).toHaveBeenCalledExactlyOnceWith(LINK));
		expect(calls('POST', '/01a2bf85-e841-7ffb-a18d-894bfce897df/link')).toHaveLength(2);
		await expect
			.element(page.getByTestId('database-export-facts'))
			.toHaveTextContent(/Tautan terakhir diambil Rani Puspita/);
		await expect.element(downloadButton()).toHaveFocus();

		expect(seen).not.toBe('');
		const places = [
			seen,
			cached(),
			document.documentElement.outerHTML,
			JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href]),
			JSON.stringify(logs.map((spy) => spy.mock.calls))
		];
		for (const place of places) expect(place).not.toContain(SIGNATURE);
		unsubscribe.forEach((stop) => stop());
		logs.forEach((spy) => spy.mockRestore());
	});

	it('leaves everything as it was when the confirmation is closed', async () => {
		answers.LINK = ['link-reauth'];
		await show('status-ready');
		await downloadButton().click();
		await expect.element(page.getByRole('dialog')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(downloadButton()).toHaveTextContent(COPY.download);
		await expect.element(downloadButton()).toHaveFocus();
		expect(opened).not.toHaveBeenCalled();
	});

	it('explains a file that is gone once, in the status', async () => {
		answers.LINK = ['link-gone'];
		await show('status-ready');
		answers.GET = ['status-expired'];
		await downloadButton().click();
		await expect.element(sentence()).toHaveTextContent(/lebih dari 24 jam/);
		await expect.element(card().getByRole('alert')).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
		expect(opened).not.toHaveBeenCalled();
	});

	it('says that the storage does not answer, and lets the user try again', async () => {
		answers.LINK = ['link-storage-unavailable'];
		await show('status-ready');
		await downloadButton().click();
		await expect
			.element(card().getByRole('alert'))
			.toHaveTextContent(/Penyimpanan berkas ekspor sedang tidak bisa dihubungi/);
		await expect.element(downloadButton()).toBeEnabled();
		await expect.element(downloadButton()).toHaveFocus();
		expect(opened).not.toHaveBeenCalled();
	});

	it.each([
		['link-suspended', 'status-suspended', /ditangguhkan/],
		['link-credentials-new', 'status-credentials-new', /baru saja dibuat/],
		['link-owner-new', 'status-owner-new', /baru menjadi pemilik/]
	])('%s: says why once, and keeps the place of the closed button', async (link, status, why) => {
		answers.LINK = [link];
		await show('status-ready');
		answers.GET = [status];
		await downloadButton().click();
		await expect.element(page.getByTestId('database-export-refusal')).toHaveTextContent(why);
		await expect.element(downloadButton()).toBeDisabled();
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
		await expect.element(card().getByRole('alert')).not.toBeInTheDocument();
		expect(opened).not.toHaveBeenCalled();
	});
});

describe('stopping and deleting', () => {
	it.each([
		['status-running', COPY.stopDialogTitle, COPY.stopConfirm],
		['status-ready', COPY.removeDialogTitle, COPY.remove]
	])('%s: asks first', async (status, title, confirm) => {
		await show(status);
		await deleteButton().click();
		const dialog = page.getByRole('dialog', { name: title });
		expect(calls('DELETE', '/01a2bf85-e841-7ffb-a18d-894bfce897df')).toHaveLength(0);
		answers.GET = ['status-deleted'];
		await dialog.getByRole('button', { name: confirm }).click();
		await expect.element(sentence()).toHaveTextContent(/Berkas ini sudah dihapus/);
		expect(calls('DELETE', '/01a2bf85-e841-7ffb-a18d-894bfce897df')).toHaveLength(1);
		await expect.element(page.getByRole('heading', { name: COPY.title })).toHaveFocus();
	});
});

it('never deletes a file with a dialog that asked to stop an export', async () => {
	await show('status-running');
	await deleteButton().click();
	const dialog = page.getByRole('dialog', { name: COPY.stopDialogTitle });
	await expect.element(dialog).toBeVisible();
	answers.GET = ['status-ready'];
	await client.invalidateQueries();
	await expect.element(sentence()).toHaveTextContent(/Siap diunduh/);
	await dialog.getByRole('button', { name: COPY.stopConfirm }).click();
	await expect.element(dialog.getByRole('alert')).toHaveTextContent(COPY.changed);
	expect(request.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
});

it('polls while the export runs and stops once it is ready', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
	answers.GET = ['status-running'];
	render(QueryTestHost, {
		props: { component: DatabaseExportCard, props: { database, workspaceId: 'ws-1' }, client }
	});
	await vi.advanceTimersByTimeAsync(100);
	expect(calls('GET')).toHaveLength(1);
	await vi.advanceTimersByTimeAsync(5_000);
	expect(calls('GET')).toHaveLength(2);
	answers.GET = ['status-ready'];
	await vi.advanceTimersByTimeAsync(5_000);
	expect(calls('GET')).toHaveLength(3);
	await vi.advanceTimersByTimeAsync(60_000);
	expect(calls('GET')).toHaveLength(3);
});
