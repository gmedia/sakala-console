import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { mockEveryRoute } from './fixtures/all-routes';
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
