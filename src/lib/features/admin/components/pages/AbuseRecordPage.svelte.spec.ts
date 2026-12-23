import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { NetworkError } from '$lib/api/errors';
import { parseAbuseReport, recordAbuseReport } from '$lib/api/resources/admin/abuse-reports';
import { getPilotLimits, parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import AbuseRecordPage from './AbuseRecordPage.svelte';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('$lib/api/resources/pilot-limits', async (original) => ({
	...(await original<typeof import('$lib/api/resources/pilot-limits')>()),
	getPilotLimits: vi.fn()
}));
vi.mock('$lib/api/resources/admin/abuse-reports', async (original) => ({
	...(await original<Record<string, unknown>>()),
	recordAbuseReport: vi.fn()
}));

const address = page.getByRole('textbox', { name: 'Alamat yang dilaporkan' });
const save = page.getByRole('button', { name: 'Simpan laporan' });
const sent = () => vi.mocked(recordAbuseReport).mock.calls;

async function fill() {
	await userEvent.fill(address, 'https://bank-masuk.sakala.app/login');
	await userEvent.selectOptions(page.getByLabelText('Kategori'), 'phishing');
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getPilotLimits).mockResolvedValue(
		parsePilotLimitsResponse(getAbuseFixture('pilot-limits-on').body)
	);
	render(QueryTestHost, { props: { component: AbuseRecordPage, props: {} } });
});

describe('AbuseRecordPage', () => {
	it('says what is missing and moves to it, without asking the API', async () => {
		await save.click();
		await expect.element(address).toHaveFocus();
		await expect.element(page.getByText(/Isi alamatnya, atau pilih proyeknya/)).toBeVisible();
		await expect.element(page.getByText('Pilih kategorinya.')).toBeVisible();
		await userEvent.fill(address, 'javascript:alert(1)');
		await expect.element(address).toHaveAttribute('aria-invalid', 'true');
		expect(recordAbuseReport).not.toHaveBeenCalled();
	});

	it('repeats the same key for the same report, and opens what was recorded', async () => {
		const report = parseAbuseReport(getAbuseFixture('report-recorded').body);
		vi.mocked(recordAbuseReport).mockRejectedValueOnce(new NetworkError());
		vi.mocked(recordAbuseReport).mockResolvedValue(report);
		await fill();
		await save.click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		await save.click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/admin/abuse/${report.report.id}`));
		expect(sent()).toHaveLength(2);
		expect(sent()[1]).toEqual(sent()[0]);
	});

	it('puts what the API refuses under its field, and keeps what was typed', async () => {
		vi.mocked(recordAbuseReport).mockRejectedValue(errorFromAbuseFixture('refused-record'));
		await fill();
		const email = page.getByRole('textbox', { name: /Email pelapor/ });
		await userEvent.fill(email, 'rani');
		await save.click();
		await expect.element(page.getByText(/harus berupa alamat email/)).toBeVisible();
		await expect.element(email).toHaveValue('rani');
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('sends no reporter with something an admin found', async () => {
		vi.mocked(recordAbuseReport).mockRejectedValue(new NetworkError());
		await fill();
		await userEvent.fill(page.getByRole('textbox', { name: /Email pelapor/ }), 'rani@example.test');
		await page.getByRole('radio', { name: 'Temuan sendiri' }).click();
		await expect.element(page.getByTestId('reporter-fields')).not.toBeInTheDocument();
		await save.click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(JSON.stringify(sent()[0])).not.toContain('rani');
	});
});
