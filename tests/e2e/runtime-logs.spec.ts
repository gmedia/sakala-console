import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import { mockProjectApi, PROJECT_ID } from './fixtures/project-detail';

/** Bodies captured from sakala-api #246 and #247 merged on main e3be200 (tests/fixtures/log-uptime). */
function captured(name: string): { status: number; body: unknown } {
	const file = new URL(`../fixtures/log-uptime/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8'));
}

const LOGS_URL = `/projects/${PROJECT_ID}/logs`;
/** Five minutes after the captured lines, so they read as "Hari ini". */
const NOW = new Date('2026-12-05T08:05:00Z');

test.use({ timezoneId: 'Asia/Jakarta', locale: 'id-ID' });

type Reply = { status: number; body: unknown };

async function mockLogs(
	page: Page,
	{
		limits = 'pilot-limits-on',
		answer = () => captured('runtime-logs-default')
	}: { limits?: string; answer?: (url: URL) => Reply } = {}
) {
	await page.clock.setFixedTime(NOW);
	await mockProjectApi(page, { metrics: () => ({ status: 404, body: {} }) });
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) =>
		route.fulfill({ json: captured(limits).body })
	);
	const requests: URLSearchParams[] = [];
	await page.route(/\/api\/v1\/app\/projects\/[^/]+\/runtime-logs(\?.*)?$/, (route) => {
		const url = new URL(route.request().url());
		requests.push(url.searchParams);
		const { status, body } = answer(url);
		return route.fulfill({ status, json: body });
	});
	return requests;
}

async function shoot(page: Page, testInfo: TestInfo, name: string) {
	await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
	await writeFile(testInfo.outputPath(`${name}.html`), await page.content());
}

async function expectFloor(page: Page, width: number) {
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
	expect.soft(audit.contrast, 'text contrast').toEqual([]);
	expect.soft(audit.controls, 'edge of inputs').toEqual([]);
	expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
	expect.soft(audit.primaryTargets, 'primary actions on touch layouts').toEqual([]);
	expect.soft(audit.h1, 'exactly one h1').toBe(1);
}

test.describe('runtime log search', () => {
	test('the Log tab searches runtime lines, keeps the search in the address, and links each line', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		const requests = await mockLogs(page, {
			answer: (url) =>
				captured(url.searchParams.get('q') ? 'runtime-logs-query' : 'runtime-logs-default')
		});
		await page.goto(`/projects/${PROJECT_ID}`);
		await page.getByRole('link', { name: 'Log', exact: true }).click();
		await expect(page).toHaveURL(new RegExp(`${LOGS_URL}$`));

		const lines = page.getByTestId('runtime-log-line');
		await expect(lines).toHaveCount(6);
		await expect(lines.first()).toContainText('GET /health 200 2ms');
		await expect(page.getByText('[runtime]')).toHaveCount(0);
		await expect(page.getByRole('heading', { name: 'Hari ini' })).toBeVisible();
		await expect(
			page.getByRole('link', { name: /buka baris 4410 di log deployment #12/i })
		).toHaveAttribute('href', new RegExp(`/projects/${PROJECT_ID}/deployments/[^/]+#L4410$`));
		await expectFloor(page, 1440);
		await shoot(page, testInfo, 'runtime-logs-1440');

		// By keyboard: type into the search and press Enter.
		await page.getByLabel('Cari di log runtime').fill('econnrefused');
		await page.getByLabel('Cari di log runtime').press('Enter');
		await expect(page).toHaveURL(new RegExp(`${LOGS_URL}\\?q=econnrefused$`));
		await expect(lines).toHaveCount(1);
		expect(requests.at(-1)?.get('q')).toBe('econnrefused');

		await page.getByLabel('Stream').selectOption('stderr');
		await expect(page).toHaveURL(/stream=stderr/);
		expect(requests.at(-1)?.get('stream')).toBe('stderr');
		await page.goBack();
		await expect(page).toHaveURL(new RegExp(`${LOGS_URL}\\?q=econnrefused$`));
		await expect(page.getByLabel('Cari di log runtime')).toHaveValue('econnrefused');
	});

	test('fits a phone, with older lines a button away', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await mockLogs(page, {
			answer: (url) =>
				captured(url.searchParams.get('cursor') ? 'runtime-logs-page-2' : 'runtime-logs-page-1')
		});
		await page.goto(LOGS_URL);

		const lines = page.getByTestId('runtime-log-line');
		await expect(lines).toHaveCount(4);
		// Log appears once the limits arrive; the strip still keeps the current tab in view.
		await expect(page.getByRole('link', { name: 'Log', exact: true })).toBeInViewport({
			ratio: 1
		});
		await expectFloor(page, 320);
		await shoot(page, testInfo, 'runtime-logs-320');

		// By keyboard: the button goes away with the last page, and focus lands on the line count.
		await page.getByRole('button', { name: 'Muat lebih lama' }).focus();
		await page.keyboard.press('Enter');
		await expect(lines).toHaveCount(6);
		await expect(page.getByRole('button', { name: 'Muat lebih lama' })).toHaveCount(0);
		await expect(page.getByTestId('runtime-log-count')).toBeFocused();
	});

	test('the uptime email’s link opens the search from that moment', async ({ page }) => {
		const requests = await mockLogs(page);
		await page.goto(`${LOGS_URL}?since=2026-12-05T07:46:00Z`);

		await expect(page.getByLabel('Rentang')).toHaveText(/Sejak 5 Des/);
		await expect(page.getByTestId('runtime-log-line').first()).toBeVisible();
		expect(requests[0].get('since')).toBe('2026-12-05T07:46:00.000Z');
	});

	test('a full day says lines are dropped and until when', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockLogs(page, { answer: () => captured('runtime-logs-budget-reached') });
		await page.goto(LOGS_URL);

		const notice = page.getByTestId('runtime-log-budget');
		await expect(notice).toContainText('Batas log hari ini (4 MB) tercapai');
		await expect(notice).toContainText('sampai pukul 07.00');
		await shoot(page, testInfo, 'runtime-logs-budget-1440');
	});

	test('a search that is too broad offers a narrower window', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 320, height: 800 });
		const requests = await mockLogs(page, {
			answer: (url) =>
				url.searchParams.get('since') &&
				Date.parse(NOW.toISOString()) - Date.parse(url.searchParams.get('since') ?? '') >
					25 * 3_600_000
					? captured('runtime-logs-too-broad')
					: captured('runtime-logs-query')
		});
		await page.goto(`${LOGS_URL}?window=7d&q=error`);

		await expect(page.getByRole('alert')).toContainText('Pencarian terlalu luas');
		await expectFloor(page, 320);
		await shoot(page, testInfo, 'runtime-logs-too-broad-320');
		await page.getByRole('button', { name: 'Persempit ke 24 jam' }).click();
		await expect(page).toHaveURL(new RegExp(`${LOGS_URL}\\?q=error$`));
		await expect(page.getByTestId('runtime-log-line')).toHaveCount(1);
		expect(requests).toHaveLength(2);
	});

	test('nothing found says so, and offers a wider window', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockLogs(page, { answer: () => captured('runtime-logs-empty') });
		await page.goto(`${LOGS_URL}?q=tidak-ada`);

		await expect(page.getByRole('heading', { name: 'Tidak ada baris yang cocok' })).toBeVisible();
		await shoot(page, testInfo, 'runtime-logs-empty-1440');
		await page.getByRole('button', { name: 'Cari 7 hari' }).click();
		await expect(page).toHaveURL(new RegExp(`${LOGS_URL}\\?q=tidak-ada&window=7d$`));
	});

	test('without the feature there is no Log tab, and the page says it is off', async ({ page }) => {
		const requests = await mockLogs(page, { limits: 'pilot-limits-off' });
		await page.goto(`/projects/${PROJECT_ID}/deployments`);

		await expect(page.getByRole('link', { name: 'Metrik', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Log', exact: true })).toHaveCount(0);

		await page.goto(LOGS_URL);
		await expect(page.getByRole('heading', { name: 'Pencarian log belum tersedia' })).toBeVisible();
		expect(requests).toHaveLength(0);
	});
});
