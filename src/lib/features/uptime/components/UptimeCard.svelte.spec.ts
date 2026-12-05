import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import { resetRateLimit } from '$lib/api/rate-limit';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import down from '../../../../../tests/fixtures/log-uptime/uptime-down.json';
import up from '../../../../../tests/fixtures/log-uptime/uptime-up.json';
import unknown from '../../../../../tests/fixtures/log-uptime/uptime-unknown.json';
import sleeping from '../../../../../tests/fixtures/log-uptime/uptime-sleeping.json';
import nodeUnsupported from '../../../../../tests/fixtures/log-uptime/uptime-node-unsupported.json';
import off from '../../../../../tests/fixtures/log-uptime/uptime-off.json';
import { formatShortDateTime } from '$lib/utils/date';
import UptimeCard from './UptimeCard.svelte';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

const PROJECT_ID = 'p-1';
type Captured = { status: number; body: unknown };
let answer: Captured;
let requests: number;

function renderCard() {
	return render(QueryTestHost, {
		props: {
			component: UptimeCard,
			props: { projectId: PROJECT_ID },
			client: new QueryClient({ defaultOptions: { queries: { retry: false } } })
		}
	});
}

beforeEach(() => {
	answer = up;
	requests = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => {
			requests++;
			return new Response(JSON.stringify(answer.body), {
				status: answer.status,
				headers: { 'Content-Type': 'application/json' }
			});
		})
	);
});

afterEach(() => {
	resetRateLimit();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const card = () => page.getByTestId('uptime-card');

describe('UptimeCard', () => {
	it('says a down app does not answer, why, since when, and links to its log', async () => {
		answer = down;
		await renderCard();

		await expect.element(card().getByText('Tidak menjawab', { exact: true })).toBeVisible();
		await expect
			.element(page.getByTestId('uptime-sentence'))
			.toHaveTextContent('14 pemeriksaan terakhir gagal: aplikasi menjawab dengan error 503.');
		await expect
			.element(page.getByRole('link', { name: 'Lihat log' }))
			.toHaveAttribute(
				'href',
				`/projects/${PROJECT_ID}/deployments/${down.body.data.incidents[0].deployment_id}#deployment-logs`
			);
		await expect.element(page.getByTestId('uptime-downtime')).toHaveTextContent('20 menit');
		// One start for one outage: "Sejak" is the first failed check, as on the incident row.
		const outageStart = formatShortDateTime(down.body.data.incidents[0].started_at);
		expect(outageStart).not.toContain(':');
		await expect.element(page.getByTestId('uptime-since')).toHaveTextContent(outageStart);
		await expect
			.element(page.getByTestId('uptime-incident').first())
			.toHaveTextContent(outageStart);

		const incidents = page.getByTestId('uptime-incident');
		await expect.element(incidents.first()).toHaveTextContent('Error 503');
		await expect.element(incidents.first()).toHaveTextContent('Masih berlangsung');
		await expect.element(incidents.first()).toHaveTextContent('Email terkirim');
		await expect.element(incidents.nth(1)).toHaveTextContent('Tidak menerima koneksi');
		await expect.element(incidents.nth(1)).toHaveTextContent('Pulih');
	});

	it('says an answering app answers, with its week', async () => {
		await renderCard();

		await expect.element(card().getByText('Menjawab', { exact: true })).toBeVisible();
		await expect.element(card().getByText('Sejak')).toBeVisible();
		await expect.element(card().getByText('Diperiksa')).toBeVisible();
		await expect.element(page.getByTestId('uptime-downtime')).toHaveTextContent('16 menit');
		await expect
			.element(page.getByTestId('uptime-incident').nth(1))
			.toHaveTextContent('Pemeriksaan berhenti');
		await expect.element(page.getByRole('link', { name: 'Lihat log' })).not.toBeInTheDocument();
	});

	it('waits for the first checks without inventing a status', async () => {
		answer = unknown;
		await renderCard();

		await expect.element(card().getByText('Menunggu pemeriksaan')).toBeVisible();
		await expect.element(page.getByText('Tidak ada gangguan dalam 7 hari terakhir.')).toBeVisible();
		await expect.element(card().getByText('Sejak')).not.toBeInTheDocument();
	});

	it('says in words why an app is not checked', async () => {
		answer = sleeping;
		const { unmount } = await renderCard();
		await expect.element(card().getByText('Tidak dipantau')).toBeVisible();
		await expect
			.element(page.getByTestId('uptime-sentence'))
			.toHaveTextContent('Aplikasi sedang tidur, jadi tidak diperiksa.');
		// The stored status belongs to before the sleep, so no "since".
		await expect.element(card().getByText('Sejak')).not.toBeInTheDocument();
		unmount();

		answer = nodeUnsupported;
		await renderCard();
		await expect
			.element(page.getByTestId('uptime-sentence'))
			.toHaveTextContent('Server yang menjalankan aplikasi ini belum bisa memeriksa uptime.');
	});

	it('explains the checks from the policy the API sends', async () => {
		await renderCard();

		await page.getByText('Pelajari').click();
		await expect
			.element(page.getByTestId('uptime-help'))
			.toHaveTextContent(/Setelah 3 pemeriksaan gagal berturut-turut/);
	});

	it('goes away when the installation turned uptime off', async () => {
		answer = off;
		await renderCard();

		await vi.waitFor(() => expect(requests).toBe(1));
		await expect.element(card()).not.toBeInTheDocument();
	});

	it('offers to try again after a failed read', async () => {
		answer = { status: 500, body: { message: 'Server Error' } };
		await renderCard();

		await expect
			.element(card().getByRole('alert'))
			.toHaveTextContent('Status uptime belum bisa dimuat.');
		answer = up;
		await card().getByRole('button', { name: 'Coba lagi' }).click();
		await expect.element(card().getByText('Menjawab', { exact: true })).toBeVisible();
	});
});
