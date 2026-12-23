import { expect, test, type Page } from '@playwright/test';
import { ids, mockAdminApi } from './fixtures/admin';
import { auditDom } from './fixtures/dom-audit';
import { capturedUsage, mockUsageApi, USAGE_NOW } from './fixtures/usage';
import { TEAM } from './fixtures/workspaces';

const USAGE_URL = `/workspaces/${TEAM.id}/usage`;

test.use({ timezoneId: 'Asia/Jakarta', locale: 'id-ID' });

/** The canvases are drawn once the tokens and the fonts are in. */
async function drawn(page: Page) {
	await expect(page.getByTestId('daily-chart').first()).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function expectFloor(page: Page, at: string, width: number) {
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, `${at}: nothing past the viewport`).toEqual([]);
	expect.soft(audit.contrast, `${at}: text contrast`).toEqual([]);
	expect.soft(audit.controls, `${at}: edge of inputs`).toEqual([]);
	expect.soft(audit.targets, `${at}: targets of at least 24 px`).toEqual([]);
	expect.soft(audit.primaryTargets, `${at}: primary actions on touch layouts`).toEqual([]);
	expect.soft(audit.h1, `${at}: exactly one h1`).toBe(1);
}

/** The page scrolls inside <main>, so the window grows to it for a picture of all of it. */
async function shoot(page: Page, path: string) {
	const { width } = page.viewportSize()!;
	const height = await page.evaluate(() => {
		const main = document.querySelector('main')!;
		return main.scrollHeight + main.getBoundingClientRect().top + 40;
	});
	await page.setViewportSize({ width, height: Math.ceil(height) });
	await page.waitForTimeout(300);
	await page.screenshot({ path });
}

for (const width of [320, 1280]) {
	test(`a viewer reads limits, days, and projects at ${width} px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 900 });
		await mockUsageApi(page, { persona: 'viewer' });
		await page.goto(USAGE_URL);
		await drawn(page);

		await expect(page.getByRole('heading', { level: 1, name: 'Pemakaian' })).toBeVisible();
		await expect(page.getByTestId('usage-quotas-summary')).toContainText('3 batas sudah penuh');
		await expect(page.getByTestId('usage-quotas-advice')).toContainText('Kamu pengamat di sini');
		await expect(page.getByTestId('usage-note-missed')).toContainText('17–18 Jan');
		await expect(page.getByTestId('usage-project')).toHaveCount(5);
		await expectFloor(page, 'closed tables', width);

		// Every chart's table open: the widest the page gets.
		for (const summary of await page.getByText('Lihat sebagai tabel').all()) await summary.click();
		await expect(page.getByTestId('usage-chart-containers').getByRole('row')).toHaveCount(27);
		await expectFloor(page, 'open tables', width);

		for (const summary of await page.getByText('Lihat sebagai tabel').all()) await summary.click();
		await shoot(page, testInfo.outputPath(`usage-${width}.png`));
	});
}

test('the keyboard walks a chart, and the period stays in the address', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const { starts } = await mockUsageApi(page, { persona: 'owner' });
	await page.goto(`/workspaces/${TEAM.id}`);

	await page.getByTestId('workspace-sections').getByRole('link', { name: 'Pemakaian' }).click();
	await expect(page).toHaveURL(USAGE_URL);
	await drawn(page);

	const chart = page.getByRole('slider', { name: 'Container menyala, pilih hari' });
	await chart.focus();
	await page.keyboard.press('ArrowRight');
	await expect(chart).toHaveAttribute('aria-valuetext', /2 Februari 2027: belum dihitung/);
	await expect(
		page.getByTestId('usage-chart-containers').getByTestId('daily-chart-readout')
	).toContainText('belum dihitung');

	await page.getByRole('radio', { name: '7 hari' }).click();
	await expect(page).toHaveURL(`${USAGE_URL}?periode=7`);
	await expect(page.getByTestId('usage-counted')).toContainText('dari 7 hari sejak 28 Jan');
	await page.getByRole('radio', { name: '90 hari' }).click();
	// Metering began on 9 January, so a longer period shows no more, and says since when.
	await expect(page.getByTestId('usage-counted')).toContainText('dari 26 hari sejak 9 Jan');
	expect(starts).toEqual(['', '2027-01-28', '2026-11-06']);

	await page.goBack();
	await expect(page.getByRole('radio', { name: '7 hari' })).toBeChecked();
});

test('while metering is off only the limits are shown', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const { starts } = await mockUsageApi(page, { persona: 'owner', metering: false });
	await page.goto(USAGE_URL);

	await expect(page.getByTestId('usage-quotas')).toBeVisible();
	await expect(page.getByTestId('usage-history')).toHaveCount(0);
	await expect(page.getByRole('alert')).toHaveCount(0);
	expect(starts).toEqual([]);
	await page.screenshot({ path: testInfo.outputPath('usage-metering-off.png') });
});

test('the link in a quota email opens the limits of a personal workspace', async ({ page }) => {
	const { workspaces } = await mockUsageApi(page, { persona: 'owner' });
	const personal = workspaces[0].id;
	await page.goto(`/workspaces/${personal}`);

	await expect(page).toHaveURL(`/workspaces/${personal}/usage`);
	await expect(page.getByTestId('usage-workspace')).toHaveText('Workspace pribadi');
	await expect(page.getByTestId('workspace-sections')).toHaveCount(0);
	await expect(
		page
			.getByRole('navigation', { name: 'Navigasi utama' })
			.getByRole('link', { name: 'Pemakaian' })
	).toHaveAttribute('aria-current', 'page');
});

for (const width of [320, 1280]) {
	test(`an admin reads any workspace at ${width} px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 900 });
		await page.clock.setFixedTime(USAGE_NOW);
		const calls = await mockAdminApi(page, {
			override: ({ path }) => {
				if (path.endsWith('/usage')) return capturedUsage('usage-admin');
				if (path.endsWith('/quotas')) return capturedUsage('quotas-admin');
			}
		});
		await page.route(/\/api\/v1\/app\/pilot-limits(\?.*)?$/, (route) =>
			route.fulfill({ json: capturedUsage('pilot-limits-on').body })
		);
		await page.goto(`/admin/workspaces/${ids.workspace}`);
		await page.getByRole('link', { name: 'Lihat pemakaian' }).click();
		await drawn(page);

		await expect(page).toHaveURL(`/admin/workspaces/${ids.workspace}/usage`);
		await expect(page.getByRole('link', { name: 'Toko Kue' })).toHaveAttribute(
			'href',
			/^\/admin\/projects\//
		);
		expect(calls.map((call) => call.path)).toEqual(
			expect.arrayContaining([
				`workspaces/${ids.workspace}/usage`,
				`workspaces/${ids.workspace}/quotas`
			])
		);
		await expectFloor(page, 'admin', width);
		await shoot(page, testInfo.outputPath(`usage-admin-${width}.png`));
	});
}

test('a member turns the quota email off, in settings or from the email', async ({ page }) => {
	await mockUsageApi(page, { persona: 'owner' });
	const changes: unknown[] = [];
	await page.route('**/api/v1/app/notification-preferences', (route) => {
		if (route.request().method() !== 'PATCH') {
			return route.fulfill({ json: capturedUsage('notification-preferences').body });
		}
		changes.push(route.request().postDataJSON());
		return route.fulfill({ json: capturedUsage('notification-preferences-quota-email-off').body });
	});
	await page.goto('/settings?tab=notifications');
	const email = page.getByRole('switch', { name: 'Email: Kuota hampir habis' });
	await expect(email).toBeChecked();
	await expect(page.getByRole('switch', { name: 'Lonceng: Kuota hampir habis' })).toBeChecked();
	await email.click();
	await expect(email).not.toBeChecked();
	expect(changes).toEqual([{ email: { quota: false } }]);

	await page.route('**/api/v1/public/notifications/unsubscribe**', (route) =>
		route.fulfill({ json: capturedUsage('unsubscribe-quota').body })
	);
	await page.goto('/notifications/unsubscribe?category=quota&user=7&signature=ab');
	await expect(page.getByText(/email "Kuota hampir habis"/)).toBeVisible();
	await page.getByRole('button', { name: 'Ya, matikan email ini' }).click();
	await expect(page.getByRole('heading', { name: 'Email dimatikan' })).toBeVisible();
});

test('a quota notice in the bell opens the limits', async ({ page }) => {
	const { workspaces } = await mockUsageApi(page, { persona: 'owner' });
	const team = workspaces[1].id;
	const { body } = capturedUsage('notifications-quota') as { body: { data: object[] } };
	body.data = body.data.map((notice) => ({ ...notice, workspace_id: team }));
	await page.route(/\/api\/v1\/app\/notifications(\?.*)?$/, (route) =>
		route.fulfill({ json: body })
	);
	await page.route('**/api/v1/app/notifications/*/read', (route) => route.fulfill({ json: {} }));
	await page.goto('/notifications');
	await page.getByRole('button', { name: /Kuota workspace hampir habis/ }).click();
	await expect(page).toHaveURL(`/workspaces/${team}/usage`);
});
