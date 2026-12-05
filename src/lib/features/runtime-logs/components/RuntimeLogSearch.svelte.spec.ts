import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import { resetRateLimit } from '$lib/api/rate-limit';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import pageOne from '../../../../../tests/fixtures/log-uptime/runtime-logs-page-1.json';
import pageTwo from '../../../../../tests/fixtures/log-uptime/runtime-logs-page-2.json';
import budgetReached from '../../../../../tests/fixtures/log-uptime/runtime-logs-budget-reached.json';
import emptyAnswer from '../../../../../tests/fixtures/log-uptime/runtime-logs-empty.json';
import tooBroad from '../../../../../tests/fixtures/log-uptime/runtime-logs-too-broad.json';
import searchOff from '../../../../../tests/fixtures/log-uptime/runtime-logs-off.json';
import invalidProcess from '../../../../../tests/fixtures/log-uptime/runtime-logs-invalid-process.json';
import { CLEAR_FILTERS_PATCH, readRuntimeLogFilters, windowPatch } from '../search-params';
import RuntimeLogSearch from './RuntimeLogSearch.svelte';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

const PROJECT_ID = '01a0cd45-c5a6-7170-9f8d-8322191f231f';
const SEARCH_PATH = `/api/v1/app/projects/${PROJECT_ID}/runtime-logs`;
const DEPLOYMENT_ID = pageOne.body.data[0].deployment_id;

type Captured = { status: number; body: unknown };

let answers: Captured[];
let requests: URLSearchParams[];
let onUpdate: ReturnType<typeof vi.fn>;

function json({ status, body }: Captured) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

function renderSearch(search = '', workers: string[] = []) {
	return render(QueryTestHost, {
		props: {
			component: RuntimeLogSearch,
			props: {
				projectId: PROJECT_ID,
				filters: readRuntimeLogFilters(new URLSearchParams(search)),
				workers,
				onUpdate
			},
			client: new QueryClient({ defaultOptions: { queries: { retry: false } } })
		}
	});
}

beforeEach(() => {
	answers = [pageOne];
	requests = [];
	onUpdate = vi.fn();
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = new URL(new Request(input, init).url);
			if (url.pathname !== SEARCH_PATH) return json({ status: 404, body: {} });
			requests.push(url.searchParams);
			return json(answers.length > 1 ? (answers.shift() as Captured) : answers[0]);
		})
	);
});

afterEach(() => {
	resetRateLimit();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('RuntimeLogSearch', () => {
	it('lists runtime lines newest first, without the wire prefix, each linked to its deployment log', async () => {
		await renderSearch();

		const lines = page.getByTestId('runtime-log-line');
		await expect.element(lines.first()).toHaveTextContent('GET /health 200 2ms');
		expect(lines.elements()).toHaveLength(4);
		expect(document.body.textContent).not.toContain('[runtime]');
		// The colour codes of the API's line are gone.
		expect(document.body.textContent).not.toContain('\u001b');

		const link = page.getByRole('link', { name: /buka baris 4410 di log deployment #12/i });
		await expect
			.element(link)
			.toHaveAttribute('href', `/projects/${PROJECT_ID}/deployments/${DEPLOYMENT_ID}#L4410`);
		// The worker's lines say which worker wrote them.
		await expect.element(page.getByTestId('log-line-process')).toHaveTextContent('[queue]');
		// A warning line is marked in words, not only in colour.
		await expect.element(lines.nth(3)).toHaveAttribute('data-level', 'warning');
		await expect.element(page.getByTestId('runtime-log-count')).toHaveTextContent('4 baris');

		// The first page asks for the last 24 hours, without a cursor, and leaves probe lines out.
		expect(requests[0].get('cursor')).toBeNull();
		expect(requests[0].get('include_probes')).toBeNull();
		expect(requests[0].get('per_page')).toBe('100');
		const since = Date.parse(requests[0].get('since') ?? '');
		expect(Date.now() - since).toBeGreaterThan(23.9 * 3_600_000);
		expect(Date.now() - since).toBeLessThan(24.1 * 3_600_000);
	});

	it('loads older lines with the cursor and the window the first page searched', async () => {
		answers = [pageOne, pageTwo];
		await renderSearch();

		await page.getByRole('button', { name: 'Muat lebih lama' }).click();

		await expect.poll(() => page.getByTestId('runtime-log-line').elements().length).toBe(6);
		expect(requests[1].get('cursor')).toBe(pageOne.body.meta.next_cursor);
		expect(requests[1].get('since')).toBe(pageOne.body.meta.window.since);
		expect(requests[1].get('until')).toBe(pageOne.body.meta.window.until);
		// The last page has no cursor, so the button goes.
		await expect
			.element(page.getByRole('button', { name: 'Muat lebih lama' }))
			.not.toBeInTheDocument();
		// Focus does not fall to the page with the button: it lands on the line count.
		await expect.element(page.getByTestId('runtime-log-count')).toHaveFocus();
		await expect.element(page.getByTestId('runtime-log-count')).toHaveTextContent('6 baris');
	});

	it('says when today’s log budget ran out, and how many lines were dropped', async () => {
		answers = [budgetReached];
		await renderSearch();

		const notice = page.getByTestId('runtime-log-budget');
		await expect.element(notice).toHaveTextContent('Batas log hari ini (4 MB) tercapai');
		await expect.element(notice).toHaveTextContent('1.520 baris baru tidak disimpan');
	});

	it('offers 24 hours when a 7-day search is too broad', async () => {
		answers = [tooBroad];
		await renderSearch('window=7d&q=error');

		await expect.element(page.getByRole('alert')).toHaveTextContent('Pencarian terlalu luas');
		await page.getByRole('button', { name: 'Persempit ke 24 jam' }).click();

		expect(onUpdate).toHaveBeenCalledWith(windowPatch('24h'));
	});

	it('offers the next narrower window when 24 hours is already too broad', async () => {
		answers = [tooBroad];
		await renderSearch('q=error');

		await page.getByRole('button', { name: 'Persempit ke 1 jam' }).click();
		expect(onUpdate).toHaveBeenCalledWith(windowPatch('1h'));
	});

	it('offers no narrower window when the search is already the narrowest', async () => {
		answers = [tooBroad];
		await renderSearch('window=1h&q=error');

		await expect.element(page.getByRole('alert')).toHaveTextContent('kata kunci yang lebih khas');
		await expect
			.element(page.getByRole('button', { name: /Persempit ke/ }))
			.not.toBeInTheDocument();
	});

	it('says nothing matched, and clears the filters', async () => {
		answers = [emptyAnswer];
		await renderSearch('q=tidak-ada-di-log');

		await expect
			.element(page.getByRole('heading', { name: 'Tidak ada baris yang cocok' }))
			.toBeVisible();
		await page.getByRole('button', { name: 'Hapus filter' }).click();
		expect(onUpdate).toHaveBeenCalledWith(CLEAR_FILTERS_PATCH);
	});

	it('names the window when there is no log yet', async () => {
		answers = [emptyAnswer];
		await renderSearch();

		await expect
			.element(page.getByRole('heading', { name: 'Belum ada log runtime dalam 24 jam terakhir' }))
			.toBeVisible();
		await page.getByRole('button', { name: 'Cari 7 hari' }).click();
		expect(onUpdate).toHaveBeenCalledWith(windowPatch('7d'));
	});

	it('puts a submitted word in the address', async () => {
		await renderSearch();

		await userEvent.fill(page.getByLabelText('Cari di log runtime'), '  ECONNREFUSED ');
		await page.getByRole('button', { name: 'Cari', exact: true }).click();

		expect(onUpdate).toHaveBeenCalledWith({ q: 'ECONNREFUSED' });
	});

	it('changes the stream and the window through the address', async () => {
		await renderSearch();

		await userEvent.selectOptions(page.getByLabelText('Stream'), 'stderr');
		expect(onUpdate).toHaveBeenCalledWith({ stream: 'stderr' });
		await userEvent.selectOptions(page.getByLabelText('Rentang'), '1h');
		expect(onUpdate).toHaveBeenCalledWith(windowPatch('1h'));
	});

	it('offers the process filter only when the project has workers', async () => {
		await renderSearch();
		await expect.element(page.getByTestId('runtime-log-line').first()).toBeVisible();
		await expect.element(page.getByLabelText('Proses')).not.toBeInTheDocument();
	});

	it('lists web and the workers in the process filter', async () => {
		await renderSearch('', ['queue']);

		await userEvent.selectOptions(page.getByLabelText('Proses'), 'queue');
		expect(onUpdate).toHaveBeenCalledWith({ process: 'queue' });
	});

	it('keeps a start from the uptime email, and searches from it', async () => {
		await renderSearch('since=2026-12-05T07:46:00Z');

		await expect.element(page.getByLabelText('Rentang')).toHaveDisplayValue(/^Sejak /);
		expect(requests[0].get('since')).toBe('2026-12-05T07:46:00.000Z');
		expect(requests[0].get('until')).toBeNull();
	});

	it('says search is off on this installation', async () => {
		answers = [searchOff];
		await renderSearch();

		await expect
			.element(page.getByRole('heading', { name: 'Pencarian log belum tersedia' }))
			.toBeVisible();
	});

	it('shows the API’s reason for a refused filter, and starts again', async () => {
		answers = [invalidProcess];
		await renderSearch('process=queue');

		await expect.element(page.getByRole('alert')).toHaveTextContent('Format process tidak sesuai');
		await page.getByRole('button', { name: 'Mulai dari awal' }).click();
		expect(onUpdate).toHaveBeenCalledWith(CLEAR_FILTERS_PATCH);
	});
});
