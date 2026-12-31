import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import {
	baseProject,
	mockProjectApi,
	NEW_DEPLOYMENT_ID,
	PROJECT_ID,
	runningDeployment,
	succeededDeployment
} from './fixtures/project-detail';

/*
 * The push that waits for its turn (sakala-api #312) on the project page. Set WAITING_PUSH_SCREENS to
 * a directory to keep a screenshot of each state there.
 */

const SCREENS = process.env.WAITING_PUSH_SCREENS;
const DELIVERY = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

const push = (overrides: Record<string, unknown> = {}) => ({
	delivery_id: DELIVERY,
	commit_sha: 'a3f2c9d0112233445566778899aabbccddeeff00',
	commit_message: 'feat(menu): kategori minuman dingin',
	branch: 'main',
	pushed_by: 'bima',
	waiting_for: 'active_deployment_limit',
	waiting_since: new Date(Date.now() - 4 * 60_000).toISOString(),
	expires_at: new Date(Date.now() + 23 * 3_600_000).toISOString(),
	...overrides
});

const notice = (page: Page) => page.getByTestId('waiting-push-notice');

async function expectFloor(page: Page) {
	const width = page.viewportSize()?.width ?? 0;
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
	expect.soft(audit.contrast, 'text contrast').toEqual([]);
	expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
}

async function keep(page: Page, name: string) {
	if (!SCREENS) return;
	mkdirSync(SCREENS, { recursive: true });
	const width = page.viewportSize()?.width ?? 0;
	await page.screenshot({ path: join(SCREENS, `${name}-${width}.png`) });
}

for (const width of [1440, 320]) {
	test.describe(`at ${width} px`, () => {
		test.use({ viewport: { width, height: 900 } });

		test('a waiting push says what it waits for, and can be cancelled by keyboard', async ({
			page
		}) => {
			let waiting: unknown = push();
			const cancelled: string[] = [];
			await mockProjectApi(page, {
				project: () => ({ ...baseProject, waiting_push: waiting }),
				deploymentList: () => [runningDeployment]
			});
			await page.route('**/waiting-pushes/*', (route) => {
				cancelled.push(new URL(route.request().url()).pathname.split('/').at(-1) ?? '');
				waiting = null;
				return route.fulfill({ status: 204 });
			});
			await page.goto(`/projects/${PROJECT_ID}`);

			await expect(notice(page)).toContainText('Push terbaru menunggu giliran');
			await expect(notice(page)).toContainText('batas deployment bersamaan');
			await expectFloor(page);
			await keep(page, 'waiting-deployment-limit');

			const button = notice(page).getByRole('button', { name: 'Jangan deploy push ini' });
			await button.focus();
			await page.keyboard.press('Enter');

			await expect(notice(page)).toHaveCount(0);
			expect(cancelled).toEqual([DELIVERY]);
			await expect(page.locator('#main-content')).toBeFocused();
			await expect(page.getByText('tidak akan di-deploy', { exact: false })).toBeVisible();
			await keep(page, 'waiting-cancelled');
		});

		test('a long commit message and the build limit fit', async ({ page }) => {
			await mockProjectApi(page, {
				project: () => ({
					...baseProject,
					waiting_push: push({
						waiting_for: 'build_rate_limit',
						commit_message: `fix(keranjang): ${'hargapromotanpaspasi'.repeat(8)} dan pembulatan total`
					})
				}),
				deploymentList: () => [succeededDeployment]
			});
			await page.goto(`/projects/${PROJECT_ID}`);

			await expect(notice(page)).toContainText('batas build per jam');
			await expectFloor(page);
			await keep(page, 'waiting-build-limit');
		});
	});
}

test('the notice goes by itself once the push deploys', async ({ page }) => {
	await page.clock.install();
	let started = false;
	await mockProjectApi(page, {
		project: () => ({ ...baseProject, waiting_push: started ? null : push() }),
		deploymentList: () =>
			started
				? [{ ...runningDeployment, id: NEW_DEPLOYMENT_ID, sequence: 4 }, succeededDeployment]
				: [succeededDeployment]
	});
	await page.goto(`/projects/${PROJECT_ID}`);
	await expect(notice(page)).toBeVisible();

	started = true;
	await page.clock.runFor(15_000);

	await expect(notice(page)).toHaveCount(0);
});
