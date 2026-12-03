import { expect, test, type Page } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import { baseProject, mockProjectApi, PROJECT_ID } from './fixtures/project-detail';
import { captured, TEAM } from './fixtures/workspaces';

const GENERAL_URL = `/projects/${PROJECT_ID}/settings/general`;
const BUILD_URL = `/projects/${PROJECT_ID}/settings/build`;

const DIALOG_NAME = 'Simpan perubahan dulu?';

/** Opens Umum with the project name changed and not saved, recording every project update. */
async function withUnsavedName(page: Page, name = 'nama-baru') {
	const updates: Record<string, unknown>[] = [];
	await mockProjectApi(page, {
		updateProject: (body) => {
			updates.push(body);
			return { body: { data: { ...baseProject, ...body } } };
		}
	});
	await page.goto(GENERAL_URL);
	await page.getByLabel('Nama proyek').fill(name);
	return updates;
}

/** The "Proyek" link at the start of the page title, there at every width. */
function breadcrumbProjects(page: Page) {
	return page.getByRole('heading', { level: 1 }).getByRole('link', { name: 'Proyek' });
}

function sidebarLink(page: Page, name: string) {
	return page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name });
}

test.describe('leaving the project with an unsaved settings draft', () => {
	test('moving between settings pages and project tabs never asks', async ({ page }) => {
		await withUnsavedName(page);

		await page
			.getByRole('navigation', { name: 'Bagian pengaturan' })
			.getByRole('link', { name: /^Build dan start/ })
			.click();
		await expect(page).toHaveURL(new RegExp(`${BUILD_URL}$`));
		await page.getByRole('link', { name: 'Riwayat', exact: true }).click();
		await expect(page).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/deployments$`));
		await page.getByRole('link', { name: 'Pengaturan', exact: true }).click();

		await expect(page.getByLabel('Nama proyek')).toHaveValue('nama-baru');
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});

	test('a link out asks, traps focus, and Tetap di sini keeps the draft and the page', async ({
		page
	}) => {
		await withUnsavedName(page);
		const link = sidebarLink(page, 'Database');
		await link.focus();
		await page.keyboard.press('Enter');

		const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Simpan', exact: true })).toBeFocused();
		// Focus stays inside: three buttons, then back to the first.
		for (let i = 0; i < 3; i += 1) await page.keyboard.press('Tab');
		await expect(dialog.getByRole('button', { name: 'Simpan', exact: true })).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${GENERAL_URL}$`));
		await expect(link).toBeFocused();
		await expect(page.getByLabel('Nama proyek')).toHaveValue('nama-baru');
	});

	test('Simpan saves the draft, then goes where the link pointed', async ({ page }) => {
		const updates = await withUnsavedName(page);

		await breadcrumbProjects(page).click();
		await page
			.getByRole('dialog', { name: DIALOG_NAME })
			.getByRole('button', { name: 'Simpan', exact: true })
			.click();

		await expect(page).toHaveURL(/\/projects$/);
		expect(updates).toEqual([{ name: 'nama-baru' }]);
		await expect(page.getByText('Perubahan tersimpan.')).toBeVisible();
	});

	test('Buang perubahan leaves without saving', async ({ page }) => {
		const updates = await withUnsavedName(page);

		await sidebarLink(page, 'Database').click();
		await page
			.getByRole('dialog', { name: DIALOG_NAME })
			.getByRole('button', { name: 'Buang perubahan' })
			.click();

		await expect(page).toHaveURL(/\/databases$/);
		expect(updates).toEqual([]);
	});

	test('Back or Forward to a page outside the project asks too', async ({ page }) => {
		await mockProjectApi(page);
		await page.goto(GENERAL_URL);
		// History entries made inside the app, so Back and Forward stay in the page.
		await sidebarLink(page, 'Kirim masukan').click();
		await expect(page).toHaveURL(/\/feedback/);
		await page.goBack();
		await page.getByLabel('Nama proyek').fill('nama-baru');

		await page.goForward();

		await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`${GENERAL_URL}$`));
		await page.getByRole('button', { name: 'Buang perubahan' }).click();
		await expect(page).toHaveURL(/\/feedback/);
	});

	test('a draft that cannot be sent offers only discarding or staying', async ({ page }) => {
		await withUnsavedName(page, '   ');

		await sidebarLink(page, 'Database').click();

		const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
		await expect(dialog.getByText('Ada isian yang belum benar')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Simpan', exact: true })).toHaveCount(0);
		await expect(dialog.getByRole('button', { name: 'Tetap di sini' })).toBeFocused();
	});

	test('a failed save says so and keeps the prompt open', async ({ page }) => {
		await mockProjectApi(page, {
			updateProject: () => ({ status: 500, body: { message: 'Server error' } })
		});
		await page.goto(GENERAL_URL);
		await page.getByLabel('Nama proyek').fill('nama-baru');

		await sidebarLink(page, 'Database').click();
		const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
		await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();

		await expect(dialog.getByRole('alert')).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`${GENERAL_URL}$`));
	});

	test('after Simpan perubahan in the form, leaving does not ask', async ({ page }) => {
		await withUnsavedName(page);
		await page.getByRole('button', { name: 'Simpan perubahan' }).click();
		await expect(page.getByText('Perubahan tersimpan.')).toBeVisible();

		await sidebarLink(page, 'Database').click();

		await expect(page).toHaveURL(/\/databases$/);
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});

	test('without a draft, leaving does not ask', async ({ page }) => {
		await mockProjectApi(page);
		await page.goto(GENERAL_URL);

		await sidebarLink(page, 'Database').click();

		await expect(page).toHaveURL(/\/databases$/);
	});

	test('switching workspace asks first, and the workspace only changes once confirmed', async ({
		page
	}) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await withUnsavedName(page);
		const workspaces = captured('workspaces').body;
		await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
			route.fulfill({ json: workspaces })
		);
		await page.reload();
		await page.getByLabel('Nama proyek').fill('nama-baru');
		const switcher = page.getByTestId('workspace-switcher').first();

		await switcher.click();
		await page.getByRole('menuitemradio', { name: new RegExp(TEAM.name) }).click();
		const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Tetap di sini' }).click();

		await expect(dialog).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${GENERAL_URL}$`));
		await expect(switcher).toHaveAccessibleName(/Workspace aktif: Pribadi/);
		await expect(page.getByLabel('Nama proyek')).toHaveValue('nama-baru');

		await switcher.click();
		await page.getByRole('menuitemradio', { name: new RegExp(TEAM.name) }).click();
		await dialog.getByRole('button', { name: 'Buang perubahan' }).click();

		await expect(page).toHaveURL(/\/projects$/);
		await expect(switcher).toHaveAccessibleName(new RegExp(`Workspace aktif: ${TEAM.name}`));
	});

	test('a link out of the Console in the same tab asks with the dialog, then the browser follows it', async ({
		page
	}) => {
		await withUnsavedName(page);
		await page.route('https://github.com/**', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<title>GitHub</title>' })
		);
		// The shape of "Hubungkan ulang GitHub": an external link without a new tab.
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = 'https://github.com/apps/sakala/installations/new';
			link.textContent = 'Ke GitHub';
			document.querySelector('main')?.prepend(link);
		});

		await page.getByRole('link', { name: 'Ke GitHub' }).click();
		const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Buang perubahan' }).click();

		await expect(page).toHaveURL('https://github.com/apps/sakala/installations/new');
	});

	test('reloading with a draft gets the browser prompt', async ({ page }) => {
		await withUnsavedName(page);
		const prompt = new Promise<string>((resolve) => {
			page.once('dialog', (dialog) => {
				resolve(dialog.type());
				void dialog.dismiss();
			});
		});

		void page.reload().catch(() => undefined);

		expect(await prompt).toBe('beforeunload');
		await expect(page.getByLabel('Nama proyek')).toHaveValue('nama-baru');
	});

	for (const width of [320, 1440]) {
		test(`the prompt fits and passes the floor at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await withUnsavedName(page);
			await breadcrumbProjects(page).click();

			await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();
			// Colours mid-transition (the form's Save turning enabled) are not what anyone reads.
			await page.waitForFunction(() => document.getAnimations().length === 0);
			const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
			expect(audit.overflow).toEqual([]);
			expect(audit.contrast).toEqual([]);
			expect(audit.targets).toEqual([]);
		});
	}
});
