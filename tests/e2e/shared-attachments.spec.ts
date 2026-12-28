import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { BUCKET_ID, mockBucketApi, readyBucket } from './fixtures/buckets';
import { DATABASE_ID, mockDatabaseApi, sampleDatabases } from './fixtures/databases';
import { auditDom } from './fixtures/dom-audit';
import { PROJECT_ID } from './fixtures/project-detail';
import { QUEUE_ID, mockValkeyApi, queueValkey } from './fixtures/valkeys';

/*
 * Attaching a database, Valkey, or bucket that another project already uses. The API allows it, so
 * the dialog says who uses it and what sharing means, and still lets the user go on.
 */

/** Set to a directory to keep a screenshot of every dialog. */
const SCREENSHOT_DIR = process.env.SHARED_ATTACHMENT_SCREENSHOTS;

const USED_BY = [
	{ id: 'p-katalog', name: 'katalog-api', slug: 'katalog-api' },
	{ id: 'p-laporan', name: 'laporan-web', slug: 'laporan-web' }
];

type Dialog = {
	name: string;
	open: (page: Page) => Promise<void>;
	notice: string;
};

const DIALOGS: Dialog[] = [
	{
		name: 'database',
		open: async (page) => {
			await mockDatabaseApi(page, {
				databases: sampleDatabases().map((item) =>
					item.id === DATABASE_ID ? { ...item, projects: USED_BY } : item
				)
			});
			await page.goto(`/databases/${DATABASE_ID}`);
			await page.getByTestId('attach-project').click();
		},
		notice:
			'Database ini sudah dipakai katalog-api dan laporan-web. Semua proyek yang memasangnya membaca dan mengubah data yang sama. Migration dari satu proyek juga mengubah tabel yang dipakai proyek lain.'
	},
	{
		name: 'valkey',
		open: async (page) => {
			await mockValkeyApi(page, { valkeys: [queueValkey({ projects: USED_BY })] });
			await page.goto(`/valkeys/${QUEUE_ID}`);
			await page.getByTestId('attach-valkey').click();
		},
		notice:
			'Valkey ini sudah dipakai katalog-api dan laporan-web. Semua proyek yang memasangnya memakai data dan memori yang sama. Satu proyek bisa menimpa atau menghapus data yang dipakai proyek lain.'
	},
	{
		name: 'project-valkey',
		open: async (page) => {
			await mockValkeyApi(page, { valkeys: [queueValkey({ projects: USED_BY })] });
			await page.goto(`/projects/${PROJECT_ID}/environments`);
			await page.getByTestId('attach-project-valkey').click();
			// Which store is meant is only known once it is chosen.
			await expect(page.getByRole('dialog').getByRole('radio')).toBeVisible();
			await expect(page.getByTestId('shared-attachment-notice')).toHaveCount(0);
			await page.getByRole('dialog').getByRole('radio').check();
		},
		notice:
			'Valkey ini sudah dipakai katalog-api dan laporan-web. Semua proyek yang memasangnya memakai data dan memori yang sama. Satu proyek bisa menimpa atau menghapus data yang dipakai proyek lain.'
	},
	{
		name: 'bucket',
		open: async (page) => {
			await mockBucketApi(page, { buckets: [readyBucket({ projects: USED_BY })] });
			await page.goto(`/buckets/${BUCKET_ID}`);
			await page.getByTestId('attach-bucket').click();
		},
		notice:
			'Bucket ini sudah dipakai katalog-api dan laporan-web. Semua proyek yang memasangnya membaca dan mengubah berkas yang sama. Berkas yang ditimpa atau dihapus satu proyek ikut berubah atau hilang di proyek lain.'
	}
];

for (const width of [320, 1280] as const) {
	for (const dialog of DIALOGS) {
		test(`${dialog.name}: the attach dialog warns at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await dialog.open(page);
			const box = page.getByRole('dialog');
			await expect(box.getByRole('radio').first()).toBeVisible();

			const notice = box.getByTestId('shared-attachment-notice');
			const confirm = box.getByRole('button', { name: /^Pasang/ });
			await expect(notice).toHaveText(dialog.notice);
			await expect(box.getByRole('status').getByTestId('shared-attachment-notice')).toHaveCount(1);
			await expect(confirm).toHaveAccessibleDescription(dialog.notice);
			await expect(confirm).toBeEnabled();
			// Seen together with the button it is about, however long the list above it is.
			await confirm.scrollIntoViewIfNeeded();
			await expect(notice).toBeInViewport({ ratio: 1 });

			const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
			expect(audit.overflow, 'nothing past the viewport').toEqual([]);
			expect(audit.contrast, 'text contrast').toEqual([]);
			expect(audit.targets, 'targets of at least 24 px').toEqual([]);

			if (SCREENSHOT_DIR) {
				await mkdir(SCREENSHOT_DIR, { recursive: true });
				await page.screenshot({ path: `${SCREENSHOT_DIR}/${dialog.name}-${width}.png` });
			}
		});
	}
}

const STALE_PAGES = [
	{ path: `/databases/${DATABASE_ID}`, button: 'attach-project', mock: mockDatabaseApi },
	{ path: `/valkeys/${QUEUE_ID}`, button: 'attach-valkey', mock: mockValkeyApi },
	{ path: `/buckets/${BUCKET_ID}`, button: 'attach-bucket', mock: mockBucketApi }
];

for (const { path, button, mock } of STALE_PAGES) {
	test(`${path.split('/')[1]}: a page left open still warns after a teammate attached it`, async ({
		page
	}) => {
		const { store } = await mock(page);
		const item = store.find(({ id }) => path.endsWith(id))!;
		item.projects = [];
		await page.goto(path);
		await expect(page.getByTestId(button)).toBeEnabled();

		item.projects = USED_BY;
		await page.getByTestId(button).click();
		await expect(page.getByTestId('shared-attachment-notice')).toContainText(
			'sudah dipakai katalog-api dan laporan-web'
		);
	});
}

for (const { path, button, mock } of STALE_PAGES) {
	test(`${path.split('/')[1]}: a failed refresh keeps the attach dialog open`, async ({ page }) => {
		await mock(page);
		await page.goto(path);
		await expect(page.getByTestId(button)).toBeEnabled();

		await page.route(`**/api/v1/app/workspaces/*${path}`, (route) =>
			route.fulfill({ status: 503, json: { message: 'Service Unavailable' } })
		);
		const refresh = page.waitForResponse((response) => response.status() === 503);
		await page.getByTestId(button).click();
		await (await refresh).finished();
		const dialog = page.getByRole('dialog', { name: 'Pasang ke proyek' });
		await dialog.getByRole('radio', { disabled: false }).first().check();
		await expect(dialog.getByRole('radio', { checked: true })).toBeVisible();
		await expect(page.getByText('belum bisa dimuat')).toHaveCount(0);
	});
}

for (const { path, button, mock } of STALE_PAGES) {
	test(`${path.split('/')[1]}: a refresh refused with 403 takes the page away`, async ({
		page
	}) => {
		await mock(page);
		await page.goto(path);
		await expect(page.getByTestId(button)).toBeEnabled();

		await page.route(`**/api/v1/app/workspaces/*${path}`, (route) =>
			route.fulfill({ status: 403, json: { message: 'This action is unauthorized.' } })
		);
		await page.getByTestId(button).click();
		await expect(page.getByTestId(button)).toHaveCount(0);
		await expect(page.getByRole('dialog', { name: 'Pasang ke proyek' })).toHaveCount(0);
	});
}
