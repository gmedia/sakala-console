import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
	DATABASE_ID,
	DUMP_NAME,
	EXPORT_PASSWORD,
	LINK_SIGNATURE,
	LINK_URL,
	mockDatabaseExports
} from './fixtures/database-exports';
import { currentUser } from './fixtures/admin';
import { mockDatabaseApi, sampleDatabases } from './fixtures/databases';
import { auditDom } from './fixtures/dom-audit';

const PAGE_URL = `/databases/${DATABASE_ID}`;
const card = (page: Page) => page.getByTestId('database-export');
const status = (page: Page) => page.getByTestId('database-export-status');

/** No project uses it, so it can be deleted. */
const unused = () => sampleDatabases().map((database) => ({ ...database, projects: [] }));

async function confirmIdentity(page: Page) {
	const dialog = page.getByRole('dialog', { name: 'Pastikan ini kamu' });
	await expect(dialog.getByRole('textbox')).toBeFocused();
	await page.keyboard.type(EXPORT_PASSWORD);
	await page.keyboard.press('Enter');
	await expect(dialog).toHaveCount(0);
}

test('an owner asks, waits, and downloads by keyboard, and the link stays nowhere', async ({
	page
}) => {
	const logs: string[] = [];
	page.on('console', (message) => logs.push(message.text()));
	const api = await mockDatabaseExports(page);
	await page.goto(PAGE_URL);

	await expect(status(page)).toHaveText('Belum ada berkas. Buat ekspor dulu, lalu unduh di sini.');
	await page.getByTestId('request-export').focus();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Buat ekspor isi database?' });
	await expect(dialog).toContainText(
		'Berkas ini bisa berisi data pribadi pengguna aplikasimu. Simpan di tempat aman dan hapus kalau sudah tidak dipakai.'
	);
	await expect(dialog.getByRole('button', { name: 'Buat ekspor' })).toBeFocused();
	await page.keyboard.press('Enter');
	await confirmIdentity(page);

	await expect(status(page)).toHaveText('Menunggu giliran di server database.');
	await expect(page.getByRole('heading', { name: 'Unduh isi database' })).toBeFocused();

	// The page asks again on its own until the file is there.
	api.status = 'status-running';
	await expect(status(page)).toContainText('sedang membuat berkasnya', { timeout: 10_000 });
	api.status = 'status-ready';
	await expect(status(page)).toContainText('Siap diunduh sampai', { timeout: 10_000 });

	const entries = await page.evaluate(() => history.length);
	const download = page.waitForEvent('download');
	await page.getByTestId('download-export').press('Enter');
	await confirmIdentity(page);
	const file = await download;
	expect(file.url()).toBe(LINK_URL);
	expect(file.suggestedFilename()).toBe(DUMP_NAME);
	expect(await readFile(await file.path(), 'utf8')).toBe('PGDMP');

	await expect(card(page)).toContainText('Tautan terakhir diambil');
	await expect(page.getByText('Unduhan dimulai.')).toBeVisible();
	await expect(page.getByTestId('download-export')).toBeFocused();
	expect(api.calls.filter((call) => call === 'LINK')).toHaveLength(2);

	// Still on the page, with nothing of the link in it, its history, its storage, or the console.
	expect(new URL(page.url()).pathname).toBe(PAGE_URL);
	expect(await page.evaluate(() => history.length)).toBe(entries);
	const traces = await page.evaluate(() =>
		JSON.stringify([
			document.documentElement.outerHTML,
			{ ...localStorage },
			{ ...sessionStorage },
			history.state
		])
	);
	expect(traces).not.toContain(LINK_SIGNATURE);
	expect(logs.join('\n')).not.toContain(LINK_SIGNATURE);
});

test('stops asking once the file is ready', async ({ page }) => {
	await page.clock.install();
	const api = await mockDatabaseExports(page, { status: 'status-running' });
	await page.goto(PAGE_URL);
	await expect(status(page)).toContainText('sedang membuat berkasnya');
	api.status = 'status-ready';
	await page.clock.runFor(6_000);
	await expect(status(page)).toContainText('Siap diunduh sampai');
	const asked = api.calls.length;
	await page.clock.runFor(60_000);
	expect(api.calls).toHaveLength(asked);
});

test.describe('where nothing shows and nothing is asked', () => {
	for (const [name, options] of [
		['an API before exports', { exportsEnabled: undefined }],
		['exports off for this workspace', { exportsEnabled: false }],
		['a viewer', { role: 'viewer' }]
	] as const) {
		test(name, async ({ page }) => {
			const api = await mockDatabaseExports(page, { ...options, databases: unused() });
			await page.goto(PAGE_URL);
			await expect(page.getByTestId('database-extensions')).toBeVisible();
			await page.waitForLoadState('networkidle');
			await expect(card(page)).toHaveCount(0);
			expect(api.calls).toEqual([]);
			if (name === 'a viewer') return;
			await page.getByTestId('delete-database').click();
			await expect(page.getByTestId('delete-dialog')).toBeVisible();
			await expect(page.getByTestId('delete-export-pointer')).toHaveCount(0);
		});
	}
});

test('a member reads the status and has nothing to press', async ({ page }) => {
	await mockDatabaseExports(page, { role: 'member', status: 'status-member' });
	await page.goto(PAGE_URL);
	await expect(status(page)).toContainText('Siap diunduh sampai');
	await expect(page.getByTestId('export-owner-only')).toBeVisible();
	await expect(card(page).getByRole('button', { name: /Unduh|Buat|Hapus/ })).toHaveCount(0);
});

test.describe('an admin outside the workspace', () => {
	/** `role: undefined` leaves the team out of the workspace list; its limits then answer `403`. */
	async function openAsAdmin(page: Page, status: string) {
		const api = await mockDatabaseExports(page, { role: undefined, status });
		await page.route('**/api/v1/auth/user', (route) =>
			route.fulfill({ json: { data: currentUser('admin') } })
		);
		const asked = { limits: 0, workspaceLists: 0 };
		page.on('request', (request) => {
			const url = new URL(request.url());
			if (url.searchParams.get('workspace_id') === 'ws-tim-lain') asked.limits += 1;
			if (url.pathname.endsWith('/api/v1/app/workspaces')) asked.workspaceLists += 1;
		});
		await page.goto(`${PAGE_URL}?workspace=ws-tim-lain`);
		await expect(page.getByTestId('database-extensions')).toBeVisible();
		await expect.poll(() => api.calls).toContain('GET');
		await page.waitForLoadState('networkidle');
		return asked;
	}

	test('can only delete, without asking for limits the API keeps to members', async ({ page }) => {
		const asked = await openAsAdmin(page, 'status-admin');
		await expect(card(page).getByTestId('delete-export')).toHaveText('Hapus berkas');
		await expect(card(page).getByTestId('download-export')).toHaveCount(0);
		await expect(card(page).getByTestId('request-export')).toHaveCount(0);
		expect(asked).toEqual({ limits: 0, workspaceLists: 1 });
	});

	for (const [name, status] of [
		['exports are off', 'status-off'],
		['the read is refused', 'status-viewer']
	]) {
		test(`sees nothing, and stays on the page, while ${name}`, async ({ page }) => {
			const asked = await openAsAdmin(page, status);
			await expect(card(page)).toHaveCount(0);
			// Reading the list again is how the Console checks for a lost workspace.
			expect(asked).toEqual({ limits: 0, workspaceLists: 1 });
			await expect(page).toHaveURL(/workspace=ws-tim-lain$/);
		});
	}
});

test('before deleting a database, one press leads to its contents', async ({ page }) => {
	await mockDatabaseExports(page, { databases: unused() });
	await page.goto(PAGE_URL);
	await expect(card(page)).toBeVisible();
	await page.getByTestId('delete-database').click();
	await page.getByRole('button', { name: 'Unduh isi database dulu' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	const heading = page.getByRole('heading', { name: 'Unduh isi database' });
	await expect(heading).toBeFocused();
	await expect(heading).toBeInViewport();
});

test('deleting the account names the personal databases that go with it', async ({ page }) => {
	await mockDatabaseApi(page, { exportsEnabled: true });
	await page.goto('/settings?tab=account');
	await page.getByRole('button', { name: 'Hapus akun saya' }).click();
	const notice = page.getByTestId('account-databases');
	await expect(notice.getByRole('link')).toHaveCount(2);
	await notice.getByRole('link', { name: 'toko-kopi-db' }).click();
	await expect(page).toHaveURL(new RegExp(`${PAGE_URL}\\?workspace=`));
});

const SHOTS = process.env.DATABASE_EXPORT_SCREENSHOTS;
const HEIGHT = 900;
const MAX_HEIGHT = 4_000;

const STATES = {
	none: {},
	queued: { status: 'status-queued' },
	running: { status: 'status-running' },
	ready: { status: 'status-ready' },
	'ready-link-taken': { status: 'status-link-taken' },
	'ready-limit': { status: 'status-ready-limit' },
	failed: { status: 'status-failed' },
	deleted: { status: 'status-deleted' },
	expired: { status: 'status-expired' },
	'too-large': { status: 'status-too-large' },
	suspended: { status: 'status-suspended' },
	'credentials-new': { status: 'status-credentials-new' },
	member: { status: 'status-member', role: 'member' },
	'admin-not-owner': { status: 'status-admin', role: 'member' }
} as const;

for (const width of [320, 360, 1280]) {
	const touch = width < 768;

	test.describe(`every state and dialog at ${width} px`, () => {
		test.use({ viewport: { width, height: HEIGHT }, hasTouch: touch });

		async function check(page: Page, name: string) {
			// Overlays fade in; the audit and the pictures want them settled.
			await page.waitForTimeout(250);
			const audit = await auditDom(page, 24, touch ? 44 : 24);
			expect.soft(audit.overflow, `${name}: nothing past the viewport`).toEqual([]);
			expect.soft(audit.contrast, `${name}: text contrast`).toEqual([]);
			expect.soft(audit.targets, `${name}: targets of at least 24 px`).toEqual([]);
			expect.soft(audit.primaryTargets, `${name}: primary actions on touch`).toEqual([]);
			if (!SHOTS) return;
			await mkdir(SHOTS, { recursive: true });
			for (const colorScheme of ['light', 'dark'] as const) {
				await page.emulateMedia({ colorScheme });
				await page.screenshot({ path: `${SHOTS}/${name}-${width}-${colorScheme}.png` });
			}
			await page.emulateMedia({ colorScheme: 'light' });
		}

		for (const [name, options] of Object.entries(STATES)) {
			test(name, async ({ page }) => {
				await mockDatabaseExports(page, options);
				await page.goto(PAGE_URL);
				await expect(status(page)).not.toBeEmpty();
				await card(page).scrollIntoViewIfNeeded();
				await check(page, `state-${name}`);
			});
		}

		test('opened details, and the whole page', async ({ page }) => {
			await mockDatabaseExports(page, { status: 'status-ready' });
			await page.goto(PAGE_URL);
			for (const id of ['database-export-limits', 'database-export-restore']) {
				await page.getByTestId(id).locator('summary').click();
			}
			await page.getByTestId('database-export-restore').scrollIntoViewIfNeeded();
			await check(page, 'details-open');
			const height = await page.evaluate(() =>
				Math.max(...Array.from(document.querySelectorAll('*'), (element) => element.scrollHeight))
			);
			await page.setViewportSize({ width, height: Math.min(height + 48, MAX_HEIGHT) });
			await check(page, 'whole-page');
		});

		test('the dialogs', async ({ page }) => {
			const api = await mockDatabaseExports(page, { databases: unused(), refuse: 'request-limit' });
			await page.goto(PAGE_URL);
			await page.getByTestId('request-export').click();
			await check(page, 'dialog-request');
			await page.getByRole('dialog').getByRole('button', { name: 'Buat ekspor' }).click();
			await expect(page.getByRole('dialog', { name: 'Pastikan ini kamu' })).toBeVisible();
			await check(page, 'dialog-confirm-identity');
			await confirmIdentity(page);
			await expect(page.getByRole('dialog').getByRole('alert')).toContainText('24 jam terakhir');
			await check(page, 'dialog-request-refused');
			await page.keyboard.press('Escape');

			await page.getByTestId('delete-database').click();
			await check(page, 'dialog-delete-database');
			await page.keyboard.press('Escape');

			api.status = 'status-running';
			await page.reload();
			await page.getByTestId('delete-export').click();
			await check(page, 'dialog-stop');
			await page.keyboard.press('Escape');

			api.status = 'status-ready';
			await page.reload();
			await page.getByTestId('delete-export').click();
			await check(page, 'dialog-delete-file');
			await page.keyboard.press('Escape');
			await page.getByTestId('delete-database').click();
			await check(page, 'dialog-delete-database-exported');
			await page.keyboard.press('Escape');
			await page.getByTestId('request-export').click();
			await check(page, 'dialog-request-replaces');
		});

		test('the account dialog', async ({ page }) => {
			await mockDatabaseApi(page, { exportsEnabled: true });
			await page.goto('/settings?tab=account');
			await page.getByRole('button', { name: 'Hapus akun saya' }).click();
			await expect(page.getByTestId('account-databases')).toBeVisible();
			await check(page, 'dialog-delete-account');
		});
	});
}
