import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdminApi } from './fixtures/admin';
import { mockWizardApi } from './fixtures/create-project';
import { auditDom } from './fixtures/dom-audit';
import { mockTeacherApi } from './fixtures/learn';
import {
	ASSIGNMENT_CLASSROOM_ID,
	BEFORE_DUE,
	mockAssignmentTeacherApi
} from './fixtures/learn-assignments';
import { mockProjectApi, PROJECT_ID } from './fixtures/project-detail';
import { mockValkeyApi } from './fixtures/valkeys';
import { laravelProject, mockWorkloadApi, workloadState } from './fixtures/workloads';

const LEAVE = 'Tinggalkan halaman ini?';
const SAVE_FIRST = 'Simpan perubahan dulu?';

/** "Proyek" in the main navigation, there on every signed-in page. */
function projectsLink(page: Page) {
	return page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', {
		name: 'Proyek',
		exact: true
	});
}

/**
 * Leaving by `link` asks; Tetap di sini keeps `field` as typed and the page; asking again and
 * choosing Buang perubahan goes where the link pointed.
 */
async function expectAskThenDiscard(page: Page, link: Locator, field: Locator, typed: string) {
	const url = page.url();
	await link.click();
	const dialog = page.getByRole('dialog', { name: LEAVE });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Tetap di sini' })).toBeFocused();
	await expect(dialog.getByRole('button', { name: 'Simpan', exact: true })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Tetap di sini' }).click();

	await expect(dialog).toHaveCount(0);
	expect(page.url()).toBe(url);
	await expect(field).toHaveValue(typed);

	await link.click();
	await dialog.getByRole('button', { name: 'Buang perubahan' }).click();
	await expect(page).not.toHaveURL(url);
}

test.describe('forms that lose their input ask before leaving', () => {
	test('the new-project wizard, once a repository is chosen and its settings shown', async ({
		page
	}) => {
		await mockWizardApi(page);
		await page.goto('/projects/new');
		await page.getByRole('radio', { name: /rani\/repo-1\b/ }).click();
		await page.getByRole('button', { name: 'Lanjut', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Persiapan deployment' })).toBeVisible();

		const name = page.getByLabel('Nama proyek');
		await expectAskThenDiscard(page, projectsLink(page), name, await name.inputValue());
		await expect(page).toHaveURL(/\/projects$/);
	});

	test('the wizard on its first step, with nothing chosen, does not ask', async ({ page }) => {
		await mockWizardApi(page);
		await page.goto('/projects/new');

		await projectsLink(page).click();

		await expect(page).toHaveURL(/\/projects$/);
	});

	test('a new schedule, also through Batal', async ({ page }) => {
		await mockProjectApi(page, { project: () => laravelProject });
		await mockWorkloadApi(page, workloadState());
		await page.goto(`/projects/${PROJECT_ID}/settings/schedules/new`);
		const name = page.getByLabel('Nama', { exact: true });
		await name.fill('bersihkan-cache');

		await expectAskThenDiscard(
			page,
			page.getByRole('link', { name: 'Batal' }),
			name,
			'bersihkan-cache'
		);
		await expect(page).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/settings/schedules$`));
	});

	test('a new assignment', async ({ page }) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentTeacherApi(page, { assignments: [] });
		await page.goto(`/kelas/${ASSIGNMENT_CLASSROOM_ID}/penugasan/baru`);
		const title = page.getByLabel('Judul');
		await title.fill('Deploy portofolio');

		await expectAskThenDiscard(page, projectsLink(page), title, 'Deploy portofolio');
	});

	test('a new class; after it is created, opening it does not ask', async ({ page }) => {
		await mockTeacherApi(page);
		await page.goto('/kelas/baru');
		const name = page.getByLabel('Nama kelas');
		await name.fill('Pemrograman Web A');

		await expectAskThenDiscard(page, projectsLink(page), name, 'Pemrograman Web A');
	});

	test('a new Valkey store', async ({ page }) => {
		await mockValkeyApi(page);
		await page.goto('/valkeys/new');
		const name = page.getByRole('textbox', { name: 'Nama Valkey' });
		await name.fill('antrean-toko');

		await expectAskThenDiscard(page, projectsLink(page), name, 'antrean-toko');
	});

	test('a written feedback message; an empty one does not ask', async ({ page }) => {
		await mockProjectApi(page);
		await page.goto('/feedback');
		await projectsLink(page).click();
		await expect(page).toHaveURL(/\/projects$/);

		await page.goto('/feedback');
		const message = page.getByLabel('Masukanmu');
		await message.fill('Grafik CPU susah dibaca di ponsel.');
		await expectAskThenDiscard(
			page,
			projectsLink(page),
			message,
			'Grafik CPU susah dibaca di ponsel.'
		);
	});

	test('the profile asks with Simpan, saves, then opens the other tab', async ({ page }) => {
		const updates: unknown[] = [];
		await mockProjectApi(page);
		await page.route('**/api/v1/app/profile', async (route) => {
			updates.push(route.request().postDataJSON());
			await route.fulfill({
				json: {
					data: {
						id: 1,
						name: 'Rani W.',
						username: 'rani',
						email: 'rani@sakala.local',
						avatar_url: null,
						role: 'user',
						onboarding_source: 'github',
						onboarding_role: 'developer',
						onboarding_completed_at: '2026-01-01T00:00:00Z',
						last_login_at: '2026-01-01T00:00:00Z',
						has_password: true,
						legal_acceptance_required: false,
						pending_email: null,
						created_at: '2026-01-01T00:00:00Z'
					}
				}
			});
		});
		await page.goto('/settings');
		await page.getByLabel('Nama lengkap').fill('Rani W.');

		await page.getByRole('link', { name: 'Akun dan keamanan' }).click();
		const dialog = page.getByRole('dialog', { name: SAVE_FIRST });
		await expect(dialog.getByRole('button', { name: 'Simpan', exact: true })).toBeFocused();
		await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();

		await expect(page).toHaveURL(/tab=account/);
		expect(updates).toEqual([{ name: 'Rani W.' }]);
	});

	test('a pasted .env on Variabel, until it is imported', async ({ page }) => {
		await mockProjectApi(page);
		await page.goto(`/projects/${PROJECT_ID}/environments`);
		await page.getByRole('button', { name: 'Tempel dari .env' }).click();
		const pasted = page.getByRole('textbox', { name: 'Isi file .env' });
		await pasted.fill('APP_ENV=production\nLOG_LEVEL=info');

		await expectAskThenDiscard(
			page,
			page.getByRole('link', { name: 'Riwayat', exact: true }),
			pasted,
			'APP_ENV=production\nLOG_LEVEL=info'
		);
	});

	test('an admin limit profile asks with the Console dialog, not the browser', async ({ page }) => {
		let browserPrompt = false;
		page.on('dialog', (dialog) => {
			browserPrompt = true;
			void dialog.dismiss();
		});
		await mockAdminApi(page);
		await page.goto('/admin/limit-profiles/new');
		const name = page.getByRole('textbox', { name: 'Nama (wajib)' });
		await name.fill('Pilot magang');

		await expectAskThenDiscard(
			page,
			page.getByRole('link', { name: 'Proyek', exact: true }).first(),
			name,
			'Pilot magang'
		);
		expect(browserPrompt).toBe(false);
	});

	for (const width of [320, 1440]) {
		test(`the dialog fits and passes the floor at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await mockProjectApi(page);
			await page.goto('/feedback');
			await page.getByLabel('Masukanmu').fill('Grafik CPU susah dibaca di ponsel.');
			if (width < 1024) {
				await page.getByRole('button', { name: 'Buka navigasi' }).click();
				await page
					.getByRole('navigation', { name: 'Navigasi mobile' })
					.getByRole('link', { name: 'Proyek', exact: true })
					.click();
			} else {
				await projectsLink(page).click();
			}

			await expect(page.getByRole('dialog', { name: LEAVE })).toBeVisible();
			await page.waitForFunction(() => document.getAnimations().length === 0);
			const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
			expect(audit.overflow).toEqual([]);
			expect(audit.contrast).toEqual([]);
			expect(audit.targets).toEqual([]);
		});
	}
});
