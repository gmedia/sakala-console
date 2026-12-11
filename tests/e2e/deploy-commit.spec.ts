import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import {
	baseProject,
	mockProjectApi,
	NEW_DEPLOYMENT_ID,
	PROJECT_ID,
	runningDeployment,
	succeededDeployment,
	type JsonReply
} from './fixtures/project-detail';

/*
 * "Deploy commit tertentu" against the API contract of sakala-api's `commit_sha` (P-16): a SHA typed
 * in the Redeploy menu, and "Deploy commit ini" on a history row. Set P16_SCREENS to a directory to
 * keep a screenshot and the rendered HTML of each state there.
 */

const PROJECT_URL = `/projects/${PROJECT_ID}`;
const HISTORY_URL = `${PROJECT_URL}/deployments`;
const NEW_DEPLOYMENT_URL = new RegExp(`/projects/${PROJECT_ID}/deployments/${NEW_DEPLOYMENT_ID}$`);
const SCREENS = process.env.P16_SCREENS;

const id = (sequence: number) =>
	`01a0cd92-b2e0-7327-97a1-d688062f30${String(sequence).padStart(2, '0')}`;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const FAILED_SHA = 'b4c1d2e3f405162738495a6b7c8d9e0f1a2b3c4d';
const TYPED_SHA = '3e91b22';
const TYPED_FULL_SHA = '3e91b22a2e560a9f42b9d0921ca9b66c94462e5d';

function deployment(sequence: number, overrides: Record<string, unknown> = {}) {
	const created = minutesAgo(200 - sequence * 10);
	return {
		...succeededDeployment,
		id: id(sequence),
		sequence,
		is_active: false,
		created_at: created,
		started_at: created,
		finished_at: new Date(Date.parse(created) + 52_000).toISOString(),
		triggered_by: { kind: 'user', name: 'Rani', user_id: 1 },
		rollback: null,
		rollback_target: null,
		build: {
			mode: 'built',
			image_source_deployment_id: null,
			image_source_sequence: null,
			fallback_reason: null
		},
		...overrides
	};
}

const failed = deployment(4, {
	status: 'failed',
	commit_sha: FAILED_SHA,
	commit_message: 'feat(menu): kategori minuman dingin',
	failure: {
		code: 'runtime_build_failed',
		category: 'build',
		summary: 'Build berhenti.',
		recovery_hint: 'Cek log.',
		user_fixable: true,
		detail: null,
		stage: 'building'
	}
});
const live = deployment(3, {
	is_active: true,
	commit_sha: '2222222222222222222222222222222222222222',
	commit_message: 'fix(keranjang): harga promo'
});
const older = deployment(2, {
	commit_sha: '1111111111111111111111111111111111111111',
	commit_message: 'chore: deploy pertama',
	rollback_target: { image_expected: true }
});

const created = (sha: string) => ({
	body: { data: { ...runningDeployment, id: NEW_DEPLOYMENT_ID, sequence: 5, commit_sha: sha } }
});

type Setup = { replies?: JsonReply[] };

/** Opens `url` and records every `POST .../deployments` body; replies are used in order. */
async function open(page: Page, url: string, { replies = [] }: Setup = {}) {
	const bodies: Record<string, unknown>[] = [];
	page.on('request', (request) => {
		if (request.method() === 'POST' && /\/projects\/[^/]+\/deployments\/?$/.test(request.url())) {
			bodies.push(request.postDataJSON() as Record<string, unknown>);
		}
	});
	const queue = [...replies];
	await mockProjectApi(page, {
		project: () => ({
			...baseProject,
			active_deployment_id: live.id,
			auto_deploy: true,
			auto_deploy_pause: null,
			restart: null
		}),
		deploymentList: () => [failed, live, older],
		redeploy: () => queue.shift() ?? created(TYPED_FULL_SHA)
	});
	await page.goto(url);
	return bodies;
}

async function keep(page: Page, name: string) {
	if (!SCREENS) return;
	mkdirSync(SCREENS, { recursive: true });
	const width = page.viewportSize()?.width ?? 0;
	await page.screenshot({ path: join(SCREENS, `${name}-${width}.png`), fullPage: true });
	writeFileSync(join(SCREENS, `${name}-${width}.html`), await page.content());
}

async function expectFloor(page: Page) {
	const width = page.viewportSize()?.width ?? 0;
	const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
	expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
	expect.soft(audit.contrast, 'text contrast').toEqual([]);
	expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
}

for (const width of [1440, 320]) {
	test.describe(`at ${width} px`, () => {
		test.use({ viewport: { width, height: 900 } });

		test('a typed SHA is checked, refused on its field, then deployed', async ({ page }) => {
			const bodies = await open(page, PROJECT_URL, {
				replies: [
					{
						status: 422,
						body: {
							message: 'Commit 3e91b22 bukan bagian dari branch main.',
							errors: {
								commit_sha: [
									'Commit 3e91b22 bukan bagian dari branch main. Pilih commit dari riwayat branch itu.'
								]
							}
						}
					}
				]
			});

			// The project runs, so Restart shares the menu.
			await page.getByRole('button', { name: 'Pilihan build dan restart' }).click();
			await keep(page, 'menu-redeploy');
			await page.getByRole('menuitem', { name: 'Pilih commit' }).click();

			const dialog = page.getByRole('dialog', { name: 'Deploy commit tertentu' });
			await expect(dialog).toBeVisible();
			const field = dialog.getByRole('textbox', { name: 'SHA commit' });
			// Focus starts in the field, so the SHA can be pasted right away.
			await expect(field).toBeFocused();
			await expect(dialog.getByTestId('deploy-commit-note')).toHaveText(
				'Memakai pengaturan dan variabel proyek yang sekarang. Push berikutnya ke main tetap di-deploy otomatis.'
			);
			await expectFloor(page);
			await keep(page, 'dialog-sha');

			// Checked before anything is sent.
			await field.fill('main');
			await field.press('Enter');
			await expect(dialog.getByText('SHA commit harus 7 sampai 40 karakter')).toBeVisible();
			expect(bodies).toEqual([]);

			// The API's refusal lands on the field, and the dialog stays open.
			await field.fill(` ${TYPED_SHA.toUpperCase()} `);
			await field.press('Enter');
			await expect(dialog.getByText('bukan bagian dari branch main')).toBeVisible();
			await expect(field).toHaveAttribute('aria-invalid', 'true');
			await keep(page, 'dialog-sha-refused');

			// Typing clears the error; confirming deploys and opens the new deployment.
			await field.fill(TYPED_SHA);
			await expect(field).not.toHaveAttribute('aria-invalid', 'true');
			await dialog.getByRole('button', { name: 'Deploy commit' }).click();
			await expect(page).toHaveURL(NEW_DEPLOYMENT_URL);

			expect(bodies).toEqual([
				{ branch: 'main', commit_sha: TYPED_SHA },
				{ branch: 'main', commit_sha: TYPED_SHA }
			]);
		});

		test('"Deploy commit ini" on a failed row deploys its commit with the current settings', async ({
			page
		}) => {
			const bodies = await open(page, HISTORY_URL, { replies: [created(FAILED_SHA)] });
			await expect(page.getByTestId('deployment-row')).toHaveCount(3);
			// The failed row and the older one; the serving row has Redeploy above instead.
			await expect(page.getByRole('button', { name: /^Pilihan untuk deployment/ })).toHaveCount(2);

			await page.getByRole('button', { name: 'Pilihan untuk deployment #2' }).click();
			await expect(page.getByRole('menuitem', { name: 'Kembalikan ke versi ini' })).toBeVisible();
			await expect(page.getByRole('menuitem', { name: 'Deploy commit ini' })).toBeVisible();
			await expectFloor(page);
			await keep(page, 'menu-row');
			await page.keyboard.press('Escape');

			await page.getByRole('button', { name: 'Pilihan untuk deployment #4' }).click();
			await expect(page.getByRole('menuitem', { name: 'Kembalikan ke versi ini' })).toHaveCount(0);
			await page.getByRole('menuitem', { name: 'Deploy commit ini' }).click();

			const dialog = page.getByRole('dialog', { name: 'Deploy commit b4c1d2e?' });
			await expect(dialog).toBeVisible();
			await expect(dialog.getByText('feat(menu): kategori minuman dingin')).toBeVisible();
			await expect(dialog.getByRole('textbox')).toHaveCount(0);
			await dialog.getByText('Pelajari').click();
			await expect(dialog.getByText('rollback memakai pengaturan build saat itu')).toBeVisible();
			await expectFloor(page);
			await keep(page, 'dialog-row');

			await dialog.getByRole('button', { name: 'Deploy commit' }).click();
			await expect(page).toHaveURL(NEW_DEPLOYMENT_URL);
			expect(bodies).toEqual([{ branch: 'main', commit_sha: FAILED_SHA }]);
		});
	});
}

test('a viewer has no way to deploy a commit', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await mockProjectApi(page, {
		project: () => ({
			...baseProject,
			active_deployment_id: live.id,
			workspace: { id: 'team-1', name: 'Tim Kopi', slug: 'tim-kopi', type: 'team' }
		}),
		deploymentList: () => [failed, live, older]
	});
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				data: [
					{
						id: 'team-1',
						name: 'Tim Kopi',
						slug: 'tim-kopi',
						type: 'team',
						role: 'viewer',
						limit_profile: null,
						projects_count: 1,
						active_deployments_count: 0,
						created_at: '2026-01-01T00:00:00+00:00'
					}
				]
			})
		})
	);

	await page.goto(HISTORY_URL);
	await expect(page.getByTestId('deployment-row')).toHaveCount(3);
	await expect(page.getByRole('button', { name: /^Pilihan untuk deployment/ })).toHaveCount(0);
	await expect(page.getByTestId('redeploy-menu-trigger')).toHaveCount(0);
});

test('the whole path works by keyboard, and Escape returns to the menu button', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const bodies = await open(page, PROJECT_URL);
	const trigger = page.getByRole('button', { name: 'Pilihan build dan restart' });

	await trigger.focus();
	await page.keyboard.press('Enter');
	const choose = page.getByRole('menuitem', { name: 'Pilih commit' });
	// Redeploy, Build ulang dari awal, then Pilih commit.
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await expect(choose).toBeFocused();
	await page.keyboard.press('Enter');

	const dialog = page.getByRole('dialog', { name: 'Deploy commit tertentu' });
	const field = dialog.getByRole('textbox', { name: 'SHA commit' });
	await expect(field).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(trigger).toBeFocused();
	expect(bodies).toEqual([]);

	// Again, typed and sent with Enter.
	await page.keyboard.press('Enter');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await page.keyboard.type(TYPED_SHA);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(NEW_DEPLOYMENT_URL);
	expect(bodies).toEqual([{ branch: 'main', commit_sha: TYPED_SHA }]);
});
