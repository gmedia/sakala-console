import { mkdir } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import {
	baseProject,
	mockProjectApi,
	PROJECT_ID,
	succeededDeployment
} from './fixtures/project-detail';

/**
 * A static site the node serves as files, without a container (sakala-api #257: `serving_mode:
 * files`). The API also reports `sleeping` from before the node's report, which must not show.
 */
const filesProject = {
	...baseProject,
	serving_mode: 'files',
	max_replicas: 3,
	replicas_ready: null
};

/** Where the review screenshots go, besides the test's own output (`SAKALA_SHOTS_DIR`). */
const SHOTS_DIR = process.env.SAKALA_SHOTS_DIR;

const WIDTHS = [320, 1440] as const;

async function shoot(page: Page, testInfo: TestInfo, name: string) {
	await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
	if (SHOTS_DIR) {
		await mkdir(SHOTS_DIR, { recursive: true });
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, fullPage: true });
	}
}

async function expectFloor(page: Page, width: number) {
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
	expect.soft(audit.contrast, 'text contrast').toEqual([]);
	expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
	expect.soft(audit.h1, 'exactly one h1').toBe(1);
}

test.describe('a static site served as files', () => {
	for (const width of WIDTHS) {
		test(`the header says it never sleeps, with no Bangunkan, at ${width} px`, async ({
			page
		}, testInfo) => {
			await page.setViewportSize({ width, height: 900 });
			await mockProjectApi(page, {
				project: () => ({ ...filesProject, runtime_status: 'sleeping' }),
				deploymentList: () => [succeededDeployment]
			});
			await page.goto(`/projects/${PROJECT_ID}`);

			await expect(page.getByText('Live', { exact: true }).first()).toBeVisible();
			await expect(page.getByTestId('project-header-serving')).toContainText(
				'Disajikan sebagai file statis, tidak pernah tidur'
			);
			await expect(page.getByTestId('project-header-port')).toHaveCount(0);
			await expect(page.getByText('Tidur', { exact: true })).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Bangunkan' })).toHaveCount(0);
			await expect(page.getByTestId('topology-block-app')).toContainText('File statis');
			await expect(page.getByTestId('overview-metrics-static-files')).toBeVisible();
			await expectFloor(page, width);
			await shoot(page, testInfo, `overview-${width}`);
		});
	}

	test('Restart stays in the menu, switched off with the reason, and the keyboard reaches it', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockProjectApi(page, {
			project: () => filesProject,
			deploymentList: () => [succeededDeployment]
		});
		await page.goto(`/projects/${PROJECT_ID}/deployments`);

		const trigger = page.getByTestId('redeploy-menu-trigger');
		await trigger.focus();
		await page.keyboard.press('Enter');
		const item = page.getByTestId('restart-menu-item');
		await expect(item).toHaveAttribute('aria-disabled', 'true');
		await expect(item).toContainText('Situs statis tidak punya container untuk di-restart.');
		await page.keyboard.press('End');
		await expect(item).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(item).toBeVisible();
		await shoot(page, testInfo, 'restart-menu-1440');
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
	});

	for (const width of WIDTHS) {
		test(`Metrik and Log say why they are empty, at ${width} px`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 900 });
			let metricsRequests = 0;
			await mockProjectApi(page, {
				project: () => filesProject,
				deploymentList: () => [succeededDeployment],
				metrics: () => {
					metricsRequests += 1;
					return { body: {} };
				}
			});

			await page.goto(`/projects/${PROJECT_ID}/monitoring`);
			await expect(
				page.getByRole('heading', { name: 'Situs statis tidak punya metrik' })
			).toBeVisible();
			await expectFloor(page, width);
			await shoot(page, testInfo, `metrics-${width}`);
			expect(metricsRequests).toBe(0);

			await page.goto(`/projects/${PROJECT_ID}/logs`);
			await expect(
				page.getByRole('heading', { name: 'Situs statis tidak punya log runtime' })
			).toBeVisible();
			const history = page.getByRole('link', { name: 'Buka Riwayat' });
			await expect(history).toHaveAttribute('href', `/projects/${PROJECT_ID}/deployments`);
			await expectFloor(page, width);
			await shoot(page, testInfo, `logs-${width}`);
		});
	}

	for (const width of WIDTHS) {
		test(`the replica setting says it does not apply, at ${width} px`, async ({
			page
		}, testInfo) => {
			await page.setViewportSize({ width, height: 900 });
			await mockProjectApi(page, { project: () => filesProject });
			await page.goto(`/projects/${PROJECT_ID}/settings/build`);

			await page.getByRole('button', { name: 'Lanjutan' }).click();
			await expect(page.getByTestId('replicas-static-files')).toContainText(
				'Tidak dipakai: situs statis disajikan langsung tanpa container.'
			);
			await expect(page.getByRole('spinbutton', { name: 'Replika' })).toHaveCount(0);
			await expectFloor(page, width);
			// The shell scrolls inside itself, so a full-page shot would stop above the note.
			await page.getByTestId('replicas-static-files').scrollIntoViewIfNeeded();
			await shoot(page, testInfo, `replicas-${width}`);
		});
	}

	test('a container project keeps its port, replicas, and charts', async ({ page }) => {
		await mockProjectApi(page, {
			project: () => ({ ...filesProject, serving_mode: 'container' }),
			deploymentList: () => [succeededDeployment]
		});
		await page.goto(`/projects/${PROJECT_ID}/settings/build`);
		await expect(page.getByTestId('project-header-port')).toBeVisible();
		await expect(page.getByTestId('project-header-serving')).toHaveCount(0);
		await page.getByRole('button', { name: 'Lanjutan' }).click();
		await expect(page.getByRole('spinbutton', { name: 'Replika' })).toBeVisible();
	});
});
