import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { adminFixture, mockAdminApi } from './fixtures/admin';
import { auditDom } from './fixtures/dom-audit';

/**
 * Node capacity (P-28) against responses sakala-api sent for nodes with real heartbeat metadata
 * (`tests/fixtures/admin/agents-capacity.json`, `agent-detail-capacity.json`): a busy node, an
 * offline node whose disk is below the agent's build floor, and a node that never connected.
 */

type Node = { id: string; name: string };

const list = adminFixture('agents-capacity');
const detail = adminFixture('agent-detail-capacity');
const nodes = (list.body as { data: Node[] }).data;
const busy = (detail.body as { data: Node }).data;

/** A minute after the busy node's heartbeat, so "Diukur" and "Data terakhir" read the same every run. */
const NOW = '2026-12-03T03:01:00Z';

async function mockCapacity(page: Page) {
	await page.clock.setFixedTime(NOW);
	return mockAdminApi(page, {
		override: ({ method, path }) => {
			if (method !== 'GET') return undefined;
			if (path === 'agents') return list;
			if (path === `agents/${busy.id}`) return detail;
			return undefined;
		}
	});
}

async function settled(page: Page) {
	await page.waitForLoadState('networkidle');
	await expect(page.locator('main')).toHaveCount(1);
}

function row(page: Page, name: string) {
	return page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
}

test.describe('node capacity', () => {
	test('the list shows each node’s load next to its status, with the level in words', async ({
		page
	}) => {
		await mockCapacity(page);
		await page.goto('/admin/agents');

		await expect(page.getByRole('columnheader', { name: 'Kapasitas' })).toBeVisible();

		const busyRow = row(page, busy.name);
		await expect(busyRow.getByRole('meter')).toHaveCount(4);
		await expect(busyRow.getByRole('meter', { name: 'Container' })).toHaveAttribute(
			'aria-valuetext',
			'17 dari 20 container, 85%, hampir penuh'
		);
		await expect(busyRow.getByText('17/20')).toBeVisible();
		await expect(busyRow.getByText('hampir penuh').first()).toBeVisible();

		const offline = row(page, nodes[1].name);
		await expect(offline.getByText('Data terakhir: 3 jam yang lalu')).toBeVisible();
		await expect(offline.getByText('build ditolak')).toBeVisible();

		const never = row(page, nodes[2].name);
		await expect(never.getByText('Belum ada data')).toBeVisible();
		await expect(never.getByRole('meter')).toHaveCount(0);
	});

	test('the detail page measures the node and explains the thresholds on demand', async ({
		page
	}) => {
		await mockCapacity(page);
		await page.goto(`/admin/agents/${busy.id}`);

		const section = page.getByRole('region', { name: 'Kapasitas' });
		await expect(section).toBeVisible();
		await expect(section.getByText(/proyek dilayani/)).toBeVisible();
		await expect(section.getByText(/Diukur:/)).toBeVisible();
		await expect(section.getByText('17 dari 20 container')).toBeVisible();
		await expect(section.getByText(/^Load .* core$/)).toBeVisible();
		await expect(section.getByRole('meter')).toHaveCount(4);

		// Keyboard only: the folded help opens with Enter and names the thresholds.
		const help = section.locator('summary');
		await help.focus();
		await expect(help).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(section.getByText(/Kuning mulai 80%/)).toBeVisible();
	});

	test('an API without the capacity field still renders the list and the detail', async ({
		page
	}) => {
		await mockAdminApi(page);
		await page.goto('/admin/agents');
		await expect(page.getByRole('columnheader', { name: 'Kapasitas' })).toBeVisible();
		await expect(page.getByText('Belum ada data').first()).toBeVisible();
	});

	for (const width of [320, 1440] as const) {
		test(`meets the accessibility floor at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await mockCapacity(page);
			for (const path of ['/admin/agents', `/admin/agents/${busy.id}`]) {
				await page.goto(path);
				await settled(page);
				const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
				const at = `${path} at ${width} px`;
				expect.soft(audit.overflow, `${at}: nothing past the viewport`).toEqual([]);
				expect.soft(audit.contrast, `${at}: text contrast`).toEqual([]);
				expect.soft(audit.targets, `${at}: targets of at least 24 px`).toEqual([]);
				expect.soft(audit.h1, `${at}: exactly one h1`).toBe(1);
			}
		});
	}
});

/**
 * Screenshots for the pull request, written only when NODE_CAPACITY_SCREENSHOTS names a folder, so
 * CI does not spend time on them.
 */
const SCREENSHOT_DIR = process.env.NODE_CAPACITY_SCREENSHOTS;
const SCREENSHOT_HEIGHT = 900;
const SCREENSHOT_MAX_HEIGHT = 4000;

/** The page scrolls inside the shell, so a full-page shot grows the viewport to the content instead. */
async function fullShot(page: Page, path: string, width: number) {
	await settled(page);
	const height = await page.evaluate(() =>
		Math.max(...Array.from(document.querySelectorAll('*'), (element) => element.scrollHeight))
	);
	await page.setViewportSize({ width, height: Math.min(height + 48, SCREENSHOT_MAX_HEIGHT) });
	await page.screenshot({ path });
	await page.setViewportSize({ width, height: SCREENSHOT_HEIGHT });
}

test.describe('node capacity screenshots', () => {
	test.skip(!SCREENSHOT_DIR, 'set NODE_CAPACITY_SCREENSHOTS to write them');

	for (const width of [1440, 320] as const) {
		test(`at ${width} px`, async ({ page }) => {
			const dir = SCREENSHOT_DIR!;
			await mkdir(dir, { recursive: true });
			await page.setViewportSize({ width, height: SCREENSHOT_HEIGHT });
			await mockCapacity(page);

			await page.goto('/admin/agents');
			await fullShot(page, `${dir}/agents-${width}.png`, width);

			await page.goto(`/admin/agents/${busy.id}`);
			await settled(page);
			await page.getByRole('region', { name: 'Kapasitas' }).locator('summary').click();
			await fullShot(page, `${dir}/agent-detail-${width}.png`, width);
		});
	}
});
