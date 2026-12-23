import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { NetworkError } from '$lib/api/errors';
import { listAbuseReports, parseAbuseReports } from '$lib/api/resources/admin/abuse-reports';
import { getPilotLimits, parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import AbuseReportsPage from './AbuseReportsPage.svelte';

const location = vi.hoisted(() => ({ url: new URL('http://localhost/admin/abuse') }));

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$app/state', () => ({ page: location }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('$lib/api/resources/pilot-limits', async (original) => ({
	...(await original<typeof import('$lib/api/resources/pilot-limits')>()),
	getPilotLimits: vi.fn()
}));
vi.mock('$lib/api/resources/admin/abuse-reports', async (original) => ({
	...(await original<Record<string, unknown>>()),
	listAbuseReports: vi.fn()
}));

const list = (name: string) => parseAbuseReports(getAbuseFixture(name).body);
const limits = (name: string) => parsePilotLimitsResponse(getAbuseFixture(name).body);
const show = (search = '') => {
	location.url = new URL(`http://localhost/admin/abuse${search}`);
	render(QueryTestHost, { props: { component: AbuseReportsPage, props: {} } });
};

beforeEach(async () => {
	vi.clearAllMocks();
	await page.viewport(1280, 800);
	vi.mocked(getPilotLimits).mockResolvedValue(limits('pilot-limits-on'));
	vi.mocked(listAbuseReports).mockResolvedValue(list('list-open'));
});

describe('AbuseReportsPage', () => {
	it('links every report by its reference, with the reported host as plain text', async () => {
		vi.mocked(listAbuseReports).mockResolvedValue(list('list-all'));
		show('?status=all');
		await expect.element(page.getByRole('link', { name: 'Phishing LP-7KQ2M9XWTB' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Banding LP-/ })).toBeVisible();
		await expect.element(page.getByText('Belum terhubung ke proyek')).toBeVisible();
		for (const link of document.querySelectorAll('main a, ul a')) {
			expect(link.getAttribute('href')).toMatch(/^\/admin\/abuse\//);
		}
	});

	it.each([
		['', 'Tidak ada laporan terbuka'],
		['?category=spam', 'Tidak ada laporan yang cocok']
	])('says what an empty queue means (%s)', async (search, title) => {
		vi.mocked(listAbuseReports).mockResolvedValue(list('list-empty'));
		show(search);
		await expect.element(page.getByText(title)).toBeVisible();
	});

	it('refuses to search for an email address, typed or in the URL', async () => {
		show('?search=rani.pelapor%40example.test');
		await expect.element(page.getByTestId('abuse-report').first()).toBeVisible();
		expect(vi.mocked(listAbuseReports).mock.calls[0][0]).not.toHaveProperty('search');
		await userEvent.fill(
			page.getByLabelText('Cari nomor laporan atau host'),
			'pelapor@example.test'
		);
		await expect.element(page.getByText(/Nama dan email pelapor/)).toBeVisible();
		// The address leaves the URL too, instead of a new one going in.
		expect(vi.mocked(goto).mock.calls.map(([to]) => to)).toEqual(['/admin/abuse']);
	});

	it.each(['pilot-limits-off', 'unknown'])('asks for nothing while it is %s', async (name) => {
		const value = limits('pilot-limits-off');
		if (name === 'unknown') delete value.abuse_reports;
		vi.mocked(getPilotLimits).mockResolvedValue(value);
		show();
		await expect.element(page.getByText('Laporan penyalahgunaan tidak aktif')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Catat laporan' })).not.toBeInTheDocument();
		expect(listAbuseReports).not.toHaveBeenCalled();
	});

	it('does not call an unanswered question switched off', async () => {
		vi.mocked(getPilotLimits).mockRejectedValueOnce(new NetworkError());
		show();
		await page.getByRole('button', { name: /Coba lagi/ }).click();
		await expect.element(page.getByTestId('abuse-report').first()).toBeVisible();
	});

	it('offers closed reports when an open one was not found', async () => {
		vi.mocked(listAbuseReports).mockResolvedValue(list('list-empty'));
		show('?search=LP-7KQ2M9XWTB');
		await page.getByRole('button', { name: 'Cari juga yang sudah ditutup' }).click();
		expect(vi.mocked(goto).mock.calls[0][0]).toBe('/admin/abuse?search=LP-7KQ2M9XWTB&status=all');
	});

	it('reads a 404 as switched off since, not as a failure', async () => {
		vi.mocked(listAbuseReports).mockRejectedValue(errorFromAbuseFixture('list-off'));
		show();
		await expect.element(page.getByText('Laporan penyalahgunaan tidak aktif')).toBeVisible();
	});

	it('offers to try again when the list cannot be read', async () => {
		vi.mocked(listAbuseReports).mockRejectedValue(new NetworkError());
		show();
		const again = page.getByRole('button', { name: /Coba lagi/ });
		await expect.element(again).toBeVisible();
		vi.mocked(listAbuseReports).mockResolvedValue(list('list-open'));
		await again.click();
		await expect.element(page.getByTestId('abuse-report').first()).toBeVisible();
	});
});
