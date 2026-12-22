import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { mockEveryRoute } from './fixtures/all-routes';
import { auditDom } from './fixtures/dom-audit';
import { MOCK_PLAINTEXT, mockApiTokensApi } from './fixtures/api-tokens';

/*
 * Personal access tokens (api #130): the Token API tab of account settings, against an in-memory
 * API built from sakala-api's captured responses (tests/fixtures/api-tokens).
 */

const capturedWorkspaces = (
	JSON.parse(
		readFileSync(new URL('../fixtures/workspaces/workspaces.json', import.meta.url), 'utf8')
	) as { body: { data: { id: string; name: string; slug: string }[] } }
).body.data;
const PERSONAL = { ...capturedWorkspaces[0], name: 'Rani Wulandari' };

test('creates a token, copies it once, lists it, and revokes it', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await mockEveryRoute(page);
	const calls = await mockApiTokensApi(page, [PERSONAL]);

	await page.goto('/settings?tab=api-tokens');
	const sections = page.getByTestId('account-settings-sections');
	await expect(sections.getByRole('link', { name: 'Token API' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(
		page.getByText(
			'Belum ada token. Buat satu kalau kamu ingin deploy atau membaca log dari terminal.'
		)
	).toBeVisible();

	// Create: "Baca saja" and 30 days are chosen already.
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();
	await expect(page.getByLabel('Nama token')).toBeFocused();
	await page.getByLabel('Nama token').fill('github-actions');
	await page.getByRole('button', { name: 'Deploy dari CI' }).click();
	await page.getByRole('radio', { name: '7 hari' }).check();
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();

	// Copy: shown once, then gone.
	const panel = page.getByTestId('new-api-token');
	await expect(page.getByRole('heading', { name: 'Salin token sekarang' })).toBeFocused();
	await expect(panel.getByTestId('new-api-token-value')).toHaveText(MOCK_PLAINTEXT);
	// Another token would replace this one before it is saved.
	await expect(page.getByRole('button', { name: 'Buat token', exact: true })).toHaveCount(0);
	expect(calls.find((call) => call.method === 'POST')).toMatchObject({
		path: 'api-tokens',
		body: {
			name: 'github-actions',
			workspace_id: PERSONAL.id,
			scopes: ['projects:read', 'logs:read', 'deploy'],
			expires_in_days: 7
		}
	});
	await panel.getByRole('button', { name: 'Salin' }).click();
	await expect(panel.getByRole('button', { name: 'Tersalin' })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(MOCK_PLAINTEXT);
	await panel.getByRole('button', { name: 'Sudah kusimpan' }).click();
	await expect(panel).toHaveCount(0);
	await expect(page.getByText(MOCK_PLAINTEXT)).toHaveCount(0);

	// List: the new token, never used, in the personal workspace.
	const row = page.getByTestId('api-token-row');
	await expect(row).toHaveCount(1);
	await expect(page.getByRole('heading', { name: 'github-actions' })).toBeFocused();
	await expect(row).toContainText('Pribadi');
	await expect(row).toContainText('Lihat proyek dan status, Baca log, Deploy dan rollback');
	await expect(row).toContainText('Belum pernah dipakai');
	await expect(page.getByText('1 dari 10 token aktif')).toBeVisible();
	await expect(page.getByTestId('api-tokens-danger-zone')).toContainText(
		'Mengganti kata sandi mencabut semua token.'
	);

	// Revoke: confirmed in a dialog.
	await page.getByRole('button', { name: 'Cabut token github-actions' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('Cabut token github-actions?');
	await dialog.getByRole('button', { name: 'Cabut token' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(row).toHaveCount(0);
	expect(calls.filter((call) => call.method === 'DELETE')).toEqual([
		{ method: 'DELETE', path: 'api-tokens/1', body: null }
	]);
	await expect(
		page.getByText(
			'Belum ada token. Buat satu kalau kamu ingin deploy atau membaca log dari terminal.'
		)
	).toBeVisible();
	await expect(page.getByTestId('api-tokens-danger-zone')).toHaveCount(0);
});

async function createToken(page: Page, name: string) {
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();
	await page.getByLabel('Nama token').fill(name);
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();
	await expect(page.getByTestId('new-api-token')).toBeVisible();
}

test('asks before leaving a token that was not copied', async ({ page }) => {
	await mockEveryRoute(page);
	await mockApiTokensApi(page, [PERSONAL]);
	await page.goto('/settings?tab=api-tokens');
	await createToken(page, 'ci');

	const other = page.getByTestId('account-settings-sections').getByRole('link', {
		name: 'Notifikasi'
	});
	await other.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('Token ini belum disalin');
	await dialog.getByRole('button', { name: 'Tetap di sini' }).click();
	await expect(page.getByTestId('new-api-token-value')).toHaveText(MOCK_PLAINTEXT);

	await other.click();
	await dialog.getByRole('button', { name: 'Buang perubahan' }).click();
	await expect(page).toHaveURL(/tab=notifications/);
	await page.goBack();
	await expect(page.getByTestId('api-token-row')).toHaveCount(1);
	await expect(page.getByText(MOCK_PLAINTEXT)).toHaveCount(0);
});

test('reads the tokens again after a new password revoked them', async ({ page }) => {
	await mockEveryRoute(page);
	const calls = await mockApiTokensApi(page, [PERSONAL]);
	let user: unknown;
	page.on('response', async (response) => {
		if (response.url().endsWith('/api/v1/auth/user')) user = await response.json();
	});
	await page.route('**/api/v1/auth/password', (route) =>
		route.fulfill({ status: 200, json: user })
	);
	await page.goto('/settings?tab=api-tokens');
	await createToken(page, 'ci');
	await page.getByRole('button', { name: 'Sudah kusimpan' }).click();

	await page.getByRole('link', { name: 'Akun dan keamanan' }).click();
	await page.locator('button[aria-controls=password-form]').click();
	const current = page.locator('#current-password');
	if (await current.count()) await current.fill('Lama-1234567');
	await page.locator('#new-password').fill('Baru-Kata-98765');
	await page.locator('#confirm-password').fill('Baru-Kata-98765');
	const changed = page.waitForResponse('**/api/v1/auth/password');
	await page.locator('#password-form button[type=submit]').click();
	await changed;
	await expect(page.locator('#new-password')).toHaveCount(0);

	const reads = () => calls.filter((call) => call.method === 'GET').length;
	const before = reads();
	await page.getByRole('link', { name: 'Token API', exact: true }).click();
	await expect.poll(reads).toBeGreaterThan(before);
});

for (const width of [320, 1280]) {
	test(`keeps the accessibility floor in every state at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await mockEveryRoute(page);
		// A viewer: three scopes and two presets are switched off.
		const workspaces = [{ ...PERSONAL, role: 'viewer' }];
		await mockApiTokensApi(page, workspaces);
		await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
			route.fulfill({ status: 200, contentType: 'application/json', json: { data: workspaces } })
		);

		async function expectFloor(state: string) {
			const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
			for (const rule of ['overflow', 'contrast', 'controls', 'targets', 'primaryTargets'] as const)
				expect.soft(audit[rule], `${state}: ${rule}`).toEqual([]);
		}

		await page.goto('/settings?tab=api-tokens');
		await page.getByRole('button', { name: 'Buat token', exact: true }).click();
		await expect(page.getByRole('checkbox', { name: 'Deploy dan rollback' })).toBeDisabled();
		await expect(page.getByRole('button', { name: 'Deploy dari CI' })).toBeDisabled();
		await expectFloor('form');

		await page.getByLabel('Nama token').fill('nama-token-panjang-'.repeat(5));
		await page.getByRole('button', { name: 'Buat token', exact: true }).click();
		await expect(page.getByTestId('new-api-token')).toBeVisible();
		await expect(page.getByTestId('api-token-row')).toHaveCount(1);
		await expectFloor('new token and list');
	});
}
