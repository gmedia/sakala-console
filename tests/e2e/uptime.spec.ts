import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mockSignedOutRoutes } from './fixtures/all-routes';
import { auditDom } from './fixtures/dom-audit';
import { baseProject, mockProjectApi, PROJECT_ID } from './fixtures/project-detail';

/** Bodies captured from sakala-api #246 and #247 merged on main e3be200 (tests/fixtures/log-uptime). */
function captured(name: string): { status: number; body: unknown } {
	const file = new URL(`../fixtures/log-uptime/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8'));
}

const MONITORING_URL = `/projects/${PROJECT_ID}/monitoring`;
/** Half a minute after the captured responses were made. */
const NOW = new Date('2026-12-05T08:00:30Z');

test.use({ timezoneId: 'Asia/Jakarta', locale: 'id-ID' });

async function mockUptime(
	page: Page,
	{ limits = 'pilot-limits-on', uptime = 'uptime-down' }: { limits?: string; uptime?: string } = {}
) {
	await page.clock.setFixedTime(NOW);
	await mockProjectApi(page, {
		project: () => ({ ...baseProject, runtime_status: 'running' })
	});
	await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) =>
		route.fulfill({ json: captured(limits).body })
	);
	let requests = 0;
	await page.route(/\/api\/v1\/app\/projects\/[^/]+\/uptime$/, (route) => {
		requests++;
		const { status, body } = captured(uptime);
		return route.fulfill({ status, json: body });
	});
	return () => requests;
}

async function shoot(page: Page, testInfo: TestInfo, name: string, fullPage = true) {
	await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage });
	await writeFile(testInfo.outputPath(`${name}.html`), await page.content());
}

async function expectFloor(page: Page, width: number) {
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
	expect.soft(audit.contrast, 'text contrast').toEqual([]);
	expect.soft(audit.controls, 'edge of inputs and switches').toEqual([]);
	expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
	expect.soft(audit.primaryTargets, 'primary actions on touch layouts').toEqual([]);
	expect.soft(audit.h1, 'exactly one h1').toBe(1);
}

test.describe('uptime card', () => {
	test('a down app says so in words, why, and links to its log', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 1000 });
		await mockUptime(page);
		await page.goto(MONITORING_URL);

		const card = page.getByTestId('uptime-card');
		await expect(card.getByText('Tidak menjawab', { exact: true })).toBeVisible();
		await expect(card).toContainText(
			'14 pemeriksaan terakhir gagal: aplikasi menjawab dengan error 503.'
		);
		await expect(card).toContainText('Masih berlangsung');
		// Minutes, written the Indonesian way; the outage starts at its first failed check (14.46
		// WIB), in "Sejak" and on its incident row alike, and an older day carries its date.
		await expect(card.getByTestId('uptime-since')).toHaveText('14.46');
		await expect(page.getByTestId('uptime-incident').first()).toContainText('14.46');
		await expect(page.getByTestId('uptime-incident').nth(1)).toContainText('3 Des 2026, 15.00');
		await expect(card).not.toContainText(/\d{2}:\d{2}:\d{2}/);
		await expect(card.getByRole('link', { name: 'Lihat log' })).toHaveAttribute(
			'href',
			/\/deployments\/[^/]+#deployment-logs$/
		);
		await expectFloor(page, 1440);
		await shoot(page, testInfo, 'uptime-down-1440', false);
	});

	test('an answering app fits a phone, with its incidents', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 320, height: 900 });
		await mockUptime(page, { uptime: 'uptime-up' });
		await page.goto(MONITORING_URL);

		const card = page.getByTestId('uptime-card');
		await expect(card.getByText('Menjawab', { exact: true })).toBeVisible();
		await expect(page.getByTestId('uptime-incident')).toHaveCount(2);
		await card.getByText('Pelajari').click();
		await expect(page.getByTestId('uptime-help')).toContainText('di bawah 500');
		await expectFloor(page, 320);
		await shoot(page, testInfo, 'uptime-up-320', false);
	});

	test('a sleeping app is not monitored, and says why', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockUptime(page, { uptime: 'uptime-sleeping' });
		await page.goto(MONITORING_URL);

		const card = page.getByTestId('uptime-card');
		await expect(card.getByText('Tidak dipantau')).toBeVisible();
		await expect(card).toContainText('Aplikasi sedang tidur, jadi tidak diperiksa.');
		await shoot(page, testInfo, 'uptime-not-monitored-1440', false);
	});

	test('before the first checks it waits, at 320 px', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await mockUptime(page, { uptime: 'uptime-unknown' });
		await page.goto(MONITORING_URL);

		await expect(page.getByTestId('uptime-card').getByText('Menunggu pemeriksaan')).toBeVisible();
		await expectFloor(page, 320);
		await shoot(page, testInfo, 'uptime-unknown-320', false);
	});

	test('without the feature there is no card and no request', async ({ page }) => {
		const requests = await mockUptime(page, { limits: 'pilot-limits-off' });
		await page.goto(MONITORING_URL);

		await expect(page.getByRole('radio', { name: '24 jam' })).toBeVisible();
		await expect(page.getByTestId('uptime-card')).toHaveCount(0);
		expect(requests()).toBe(0);
	});
});

test.describe('uptime notifications', () => {
	async function mockSettings(page: Page, limits: string) {
		await mockUptime(page, { limits });
		const bodies: unknown[] = [];
		let saved = captured('notification-preferences').body as { data: Record<string, unknown> };
		await page.route('**/api/v1/app/notification-preferences', (route) => {
			if (route.request().method() === 'PATCH') {
				bodies.push(route.request().postDataJSON());
				saved = captured('notification-preferences-uptime-email-off').body as typeof saved;
			}
			return route.fulfill({ json: saved });
		});
		return bodies;
	}

	for (const width of [1440, 320]) {
		test(`the settings get an uptime row, at ${width} px`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 1000 });
			const bodies = await mockSettings(page, 'pilot-limits-on');
			await page.goto('/settings?tab=notifications');

			const row = page.getByTestId('notification-row-project_uptime');
			await expect(row).toContainText('Aplikasi tidak menjawab');
			await expectFloor(page, width);
			await shoot(page, testInfo, `uptime-settings-${width}`);

			await page.getByRole('switch', { name: 'Email: Aplikasi tidak menjawab' }).click();
			await expect(row).toContainText('Tersimpan');
			await expect(
				page.getByRole('switch', { name: 'Email: Aplikasi tidak menjawab' })
			).toHaveAttribute('aria-checked', 'false');
			expect(bodies).toEqual([{ email: { project_uptime: false } }]);
		});
	}

	test('the settings leave the row out without the feature', async ({ page }) => {
		await mockSettings(page, 'pilot-limits-off');
		await page.goto('/settings?tab=notifications');

		await expect(page.getByTestId('notification-row-project_issue')).toBeVisible();
		await expect(page.getByTestId('notification-row-project_uptime')).toHaveCount(0);
	});

	test('the email’s unsubscribe link names the uptime email', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await mockSignedOutRoutes(page);
		await page.route('**/api/v1/public/notifications/unsubscribe**', (route) =>
			route.fulfill({ json: captured('unsubscribe-project-uptime').body })
		);
		await page.goto('/notifications/unsubscribe?category=project_uptime&user=7&signature=ab');

		await expect(page.getByText(/email "Aplikasi tidak menjawab"/)).toBeVisible();
		await page.getByRole('button', { name: 'Ya, matikan email ini' }).click();
		await expect(page.getByRole('heading', { name: 'Email dimatikan' })).toBeVisible();
		await shoot(page, testInfo, 'uptime-unsubscribe-320');
	});
});
