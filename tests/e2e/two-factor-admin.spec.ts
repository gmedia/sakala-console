import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { adminFixture, mockAdminApi, type RecordedCall } from './fixtures/admin';
import { mockEveryRoute } from './fixtures/all-routes';
import { MOCK_PLAINTEXT, mockApiTokensApi } from './fixtures/api-tokens';
import { auditDom } from './fixtures/dom-audit';
import {
	capturedTwoFactor,
	MOCK_CODE,
	MOCK_PASSWORD,
	mockTwoFactorApi,
	reply
} from './fixtures/two-factor';

/*
 * Two-factor authentication where it guards something else, against an in-memory API built from
 * sakala-api's captured responses: the step-up on API tokens, the admin area that waits until an
 * admin has turned it on, and the admin reset.
 */

const WIDTHS = [320, 1280] as const;
const screenshots = process.env.TWO_FACTOR_SCREENSHOTS;
const WORKSPACE = { id: '01a269d4-92b0-768b-ad26-ab23e03d0001', name: 'Rani Wulandari' };

type Detail = { data: { user: Record<string, unknown> & { id: number } } };
const detail = adminFixture('user-detail-two-factor').body as unknown as Detail;
const USER_PAGE = `/admin/users/${detail.data.user.id}`;
/** The heading of `app.html`, before any script has run. */
const APP_LOADING = 'Sedang memuat Sakala';
const SESSION_NOTICE = 'Sesi kamu berakhir, silakan masuk lagi.';

const stepUp = (page: Page) => page.getByRole('dialog', { name: 'Pastikan ini kamu' });
const appCode = (page: Page) => page.getByLabel('Kode 6 angka');
const section = (page: Page) => page.getByTestId('two-factor-section');
/** Keyboard focus works in a dialog that is hidden behind another one, so this asks the pixels. */
async function expectOnTop(page: Page) {
	await expect(stepUp(page)).toBeVisible();
	const covered = await stepUp(page).evaluate((dialog) => {
		const { left, top, width, height } = dialog.getBoundingClientRect();
		const points = [0.05, 0.5, 0.95].flatMap((x) =>
			[0.05, 0.5, 0.95].map((y) => [left + width * x, top + height * y])
		);
		return points.filter(([x, y]) => !dialog.contains(document.elementFromPoint(x, y)));
	});
	expect(covered).toEqual([]);
}
const gate = (page: Page) => page.getByTestId('admin-two-factor-gate');
const resetDialog = (page: Page) =>
	page.getByRole('dialog', { name: 'Reset verifikasi dua langkah?' });

/** The admin area of an API that checks the session, the second factor, and how old the login is. */
async function mockGuardedAdmin(
	page: Page,
	options: Parameters<typeof mockTwoFactorApi>[1] = { enabled: true }
) {
	await mockEveryRoute(page);
	const account = { reset: false };
	const calls = await mockAdminApi(page, {
		override: (call: RecordedCall) => {
			if (api.session !== 'signed_in')
				return { status: 401, body: { message: 'Unauthenticated.' } };
			if (api.available && !api.enabled) return capturedTwoFactor('admin-required');
			const sensitive = /\/(role|two-factor\/reset)$/.test(call.path);
			if (sensitive && api.stale) return capturedTwoFactor('reauth-code');
			if (call.path.endsWith('/two-factor/reset')) {
				account.reset = true;
				return adminFixture('user-two-factor-reset');
			}
			if (call.path === 'users') return adminFixture('users-two-factor');
			if (/^users\/\d+$/.test(call.path)) {
				const user = account.reset
					? { ...detail.data.user, two_factor_enabled: false, two_factor_enabled_at: null }
					: detail.data.user;
				return { status: 200, body: { data: { ...detail.data, user } } };
			}
			return undefined;
		}
	});
	const api = await mockTwoFactorApi(page, { ...options, role: 'admin' });
	return { api, calls };
}

/** The Token API tab of an account with two-factor authentication on. */
async function mockGuardedTokens(page: Page) {
	await mockEveryRoute(page);
	const calls = await mockApiTokensApi(page, [WORKSPACE]);
	const api = await mockTwoFactorApi(page, { enabled: true });
	let refused = 0;
	await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) =>
		reply(route, {
			status: 200,
			body: {
				data: [
					{
						...WORKSPACE,
						slug: 'rani',
						type: 'personal',
						role: 'owner',
						limit_profile: null,
						default_region: null,
						classroom: null,
						projects_count: 0,
						active_deployments_count: 0,
						created_at: '2026-11-01T00:00:00+00:00'
					}
				]
			}
		})
	);
	await page.route(/\/api\/v1\/app\/api-tokens(\/\d+\/regenerate)?$/, (route) => {
		if (api.session !== 'signed_in') {
			return reply(route, { status: 401, body: { message: 'Unauthenticated.' } });
		}
		if (route.request().method() !== 'POST' || !api.stale) return route.fallback();
		refused += 1;
		return reply(route, capturedTwoFactor('reauth-code'));
	});
	return { api, calls, refusals: () => refused };
}

async function fillToken(page: Page) {
	await page.goto('/settings?tab=api-tokens');
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();
	await page.getByLabel('Nama token').fill('github-actions');
	await page.getByRole('button', { name: 'Deploy dari CI' }).click();
	await page.getByRole('radio', { name: '7 hari' }).check();
}

test('creates a token after a confirmation, without filling the form again', async ({ page }) => {
	const { api, calls, refusals } = await mockGuardedTokens(page);
	api.stale = true;
	await fillToken(page);
	const submit = page.getByRole('button', { name: 'Buat token', exact: true });
	await submit.click();
	await expect(stepUp(page)).toBeVisible();
	await expect(appCode(page)).toBeFocused();

	// Giving up leaves the form as it was.
	await page.keyboard.press('Escape');
	await expect(stepUp(page)).toHaveCount(0);
	await expect(page.getByLabel('Nama token')).toHaveValue('github-actions');
	await expect(submit).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(appCode(page)).toBeFocused();
	await page.keyboard.type('000000');
	await page.keyboard.press('Enter');
	await expect(stepUp(page).getByRole('alert')).toContainText('Kode salah');
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');

	await expect(page.getByTestId('new-api-token-value')).toHaveText(MOCK_PLAINTEXT);
	await expect(page.getByRole('heading', { name: 'Salin token sekarang' })).toBeFocused();
	expect(refusals()).toBe(2);
	expect(calls.filter((call) => call.method === 'POST')).toEqual([
		{
			method: 'POST',
			path: 'api-tokens',
			body: {
				name: 'github-actions',
				workspace_id: WORKSPACE.id,
				scopes: ['projects:read', 'logs:read', 'deploy'],
				expires_in_days: 7
			}
		}
	]);

	// Regenerating asks as well, above the dialog that explains what it does.
	await page.getByRole('button', { name: 'Sudah kusimpan' }).click();
	api.stale = true;
	await page.getByRole('button', { name: 'Buat ulang token github-actions' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Buat ulang token' }).click();
	await expect(appCode(page)).toBeFocused();
	await expectOnTop(page);
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('new-api-token-value')).toHaveText(MOCK_PLAINTEXT);
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a session ended by a security change goes to the login page, which says why', async ({
	page
}) => {
	const { api } = await mockGuardedTokens(page);
	await fillToken(page);
	api.session = 'guest';
	await page.getByRole('button', { name: 'Buat token', exact: true }).click();
	await expect(page).toHaveURL(/\/login\?returnTo=%2Fsettings%3Ftab%3Dapi-tokens$/);
	await expect(page.getByRole('status')).toContainText(SESSION_NOTICE);
	await expect(page.getByRole('status')).toContainText('keamanan akunmu diubah');
});

test('an admin page that finds the session ended goes to the login page too', async ({ page }) => {
	const { api } = await mockGuardedAdmin(page);
	await page.goto(USER_PAGE);
	await page.getByRole('button', { name: 'Reset verifikasi' }).click();
	await resetDialog(page).getByLabel('Alasan').fill('Video call');
	api.session = 'guest';
	await resetDialog(page).getByRole('button', { name: 'Reset verifikasi' }).click();
	await expect(page).toHaveURL(new RegExp(`/login\\?returnTo=${encodeURIComponent(USER_PAGE)}$`));
	await expect(page.getByRole('status')).toContainText(SESSION_NOTICE);
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('an admin without it is led through turning it on, and back to the page they wanted', async ({
	page
}) => {
	const { api, calls } = await mockGuardedAdmin(page, { enabled: false });
	api.stale = true;
	// Every heading that was ever on screen, so a flash of the admin area cannot hide.
	await page.addInitScript(() => {
		const seen: string[] = [];
		Object.assign(window, { seenHeadings: seen });
		new MutationObserver(() => {
			const heading = document.querySelector('h1')?.textContent?.trim();
			if (heading && heading !== seen.at(-1)) seen.push(heading);
		}).observe(document, { childList: true, subtree: true });
	});
	const wanted = '/admin/users?role=admin';
	await page.goto(wanted);
	await expect(gate(page)).toBeVisible();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Aktifkan verifikasi dua langkah'
	);
	await expect(page).toHaveURL(new RegExp('/admin/users\\?role=admin$'));
	expect(
		await page.evaluate(() => (window as unknown as { seenHeadings: string[] }).seenHeadings)
	).toEqual([APP_LOADING, 'Aktifkan verifikasi dua langkah']);

	// Checking again changes nothing, and says so.
	await page.getByRole('button', { name: 'Sudah aktif? Periksa lagi' }).click();
	await expect(page.getByRole('status')).toHaveText('Belum aktif di akun ini.');
	expect(calls).toEqual([]);

	await page.getByRole('link', { name: 'Aktifkan sekarang' }).click();
	const title = section(page).getByRole('heading', { name: 'Verifikasi dua langkah' });
	await expect(title).toBeFocused();
	await expect(title).toBeInViewport();
	await expect(section(page)).toContainText('Akun admin wajib memakainya.');
	await section(page)
		.getByRole('button', { name: /^Aktifkan/ })
		.click();
	await expect(stepUp(page).getByRole('textbox', { name: 'Kata sandi saat ini' })).toBeFocused();
	await page.keyboard.type(MOCK_PASSWORD);
	await page.keyboard.press('Enter');
	await appCode(page).fill(MOCK_CODE);
	await page.keyboard.press('Enter');
	await page.getByRole('checkbox', { name: 'Kode cadangan ini sudah kusimpan.' }).check();
	await page.getByRole('button', { name: 'Selesai' }).click();

	await expect(page).toHaveURL(new RegExp('/admin/users\\?role=admin$'));
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pengguna');
	await expect(page.getByRole('cell', { name: 'Bima @bima' })).toBeVisible();
	await expect(gate(page)).toHaveCount(0);

	// It cannot be turned off from here on.
	await page.goto('/settings?tab=account');
	await expect(section(page)).toContainText('Wajib untuk akun admin');
	await expect(section(page).getByRole('button', { name: /^Matikan/ })).toHaveCount(0);
});

test('a server that starts to require it closes an open admin page once, and polling stops', async ({
	page
}) => {
	await page.clock.install();
	const { api, calls } = await mockGuardedAdmin(page, { enabled: false, available: false });
	await page.goto('/admin');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview');

	api.available = true;
	const before = calls.length;
	// The overview reads itself again every five minutes.
	await page.clock.runFor(5 * 60_000 + 1_000);
	await expect(gate(page)).toBeVisible();
	const refused = calls.length;
	expect(refused).toBeGreaterThan(before);

	await page.clock.runFor(20 * 60_000);
	await expect(gate(page)).toBeVisible();
	expect(calls.length).toBe(refused);
	await expect(page).toHaveURL(/\/admin$/);
});

test('resets the second factor of someone who lost it, after confirming who asks', async ({
	page
}) => {
	const { api, calls } = await mockGuardedAdmin(page);
	await page.goto('/admin/users');
	await expect(page.getByRole('row', { name: /Bima/ })).toContainText('Aktif Sejak 23 Des 2026');
	await expect(page.getByRole('row', { name: /Sari/ })).toContainText('Belum aktif');

	await page.goto(USER_PAGE);
	await expect(page.getByText('Aktif sejak 23 Des 2026')).toBeVisible();
	await page.getByRole('button', { name: 'Reset verifikasi' }).click();
	const dialog = resetDialog(page);
	// What it does is on screen first, also on a phone, where the reason is below the fold.
	await expect(dialog.getByRole('heading', { level: 2 })).toBeInViewport();
	await expect(dialog.getByLabel('Alasan')).not.toBeFocused();
	await expect(dialog).toContainText('Akun ini dikeluarkan dari semua perangkat.');
	await expect(dialog).toContainText('Semua token API-nya dicabut');
	await expect(dialog).toContainText('terbuka hanya dengan kata sandi, GitHub, atau Google');
	await expect(dialog).toContainText('Pastikan dulu ini pemiliknya');
	await dialog.getByLabel('Alasan').fill('Video call, tiket 412');

	api.stale = true;
	await dialog.getByRole('button', { name: 'Reset verifikasi' }).click();
	await expect(appCode(page)).toBeFocused();
	await expectOnTop(page);
	await page.keyboard.press('Escape');
	await expect(stepUp(page)).toHaveCount(0);
	await expect(dialog.getByLabel('Alasan')).toHaveValue('Video call, tiket 412');
	await expect(dialog.getByLabel('Alasan')).toBeFocused();

	await dialog.getByRole('button', { name: 'Reset verifikasi' }).click();
	await expect(appCode(page)).toBeFocused();
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByText('Verifikasi dua langkah Rani Putri direset.')).toBeVisible();
	await expect(page.getByText('Belum aktif', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Reset verifikasi' })).toHaveCount(0);
	// The button that opened it is gone, so focus goes to the page, not to nowhere.
	await expect(page.locator('#main-content')).toBeFocused();

	const sent = calls.filter((call) => call.path.endsWith('/two-factor/reset'));
	expect(sent.at(-1)).toMatchObject({
		method: 'POST',
		body: { reason: 'Video call, tiket 412' }
	});
});

for (const status of [404, 500]) {
	test(`the admin area stays usable when the status answers ${status}`, async ({ page }) => {
		await mockGuardedAdmin(page);
		let reads = 0;
		await page.route('**/api/v1/auth/two-factor', (route) => {
			reads += 1;
			return reply(route, { status, body: { message: 'x' } });
		});
		await page.goto(USER_PAGE);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rani Putri');
		await page.waitForLoadState('networkidle');
		expect(reads).toBe(1);
	});
}

test('a return address means nothing for someone who is not an admin', async ({ page }) => {
	await mockEveryRoute(page);
	await mockTwoFactorApi(page, { enabled: true });
	await page.goto('/settings?tab=account&returnTo=%2Fadmin%2Fusers');
	await expect(section(page)).toContainText('10 dari 10 kode cadangan tersisa');
	await expect(section(page).getByRole('link', { name: 'Kembali ke area admin' })).toHaveCount(0);
});

const STEPS: { name: string; open: (page: Page) => Promise<void> }[] = [
	{
		name: 'admin-gate',
		open: async (page) => {
			await mockGuardedAdmin(page, { enabled: false });
			await page.goto(USER_PAGE);
			await expect(gate(page)).toBeVisible();
		}
	},
	{
		name: 'admin-enrolment-start',
		open: async (page) => {
			await mockGuardedAdmin(page, { enabled: false });
			await page.goto(`/settings?tab=account&returnTo=${encodeURIComponent(USER_PAGE)}`);
			await expect(section(page)).toContainText('Akun admin wajib memakainya.');
		}
	},
	{
		name: 'admin-required-on',
		open: async (page) => {
			await mockGuardedAdmin(page);
			await page.goto(`/settings?tab=account&returnTo=${encodeURIComponent(USER_PAGE)}`);
			await section(page).getByText('Pelajari').click();
		}
	},
	{
		name: 'admin-users',
		open: async (page) => {
			await mockGuardedAdmin(page);
			await page.goto('/admin/users');
			await expect(page.getByRole('row', { name: /Bima/ })).toBeVisible();
		}
	},
	{
		name: 'admin-user',
		open: async (page) => {
			await mockGuardedAdmin(page);
			await page.goto(USER_PAGE);
			await expect(page.getByTestId('admin-danger-zone')).toBeVisible();
			await page.getByTestId('admin-danger-zone').scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'admin-reset',
		open: async (page) => {
			await mockGuardedAdmin(page);
			await page.goto(USER_PAGE);
			await page.getByRole('button', { name: 'Reset verifikasi' }).click();
			await expect(resetDialog(page)).toBeVisible();
		}
	},
	{
		name: 'admin-reset-step-up',
		open: async (page) => {
			const { api } = await mockGuardedAdmin(page);
			await page.goto(USER_PAGE);
			api.stale = true;
			await page.getByRole('button', { name: 'Reset verifikasi' }).click();
			await resetDialog(page).getByLabel('Alasan').fill('Video call, tiket 412');
			await resetDialog(page).getByRole('button', { name: 'Reset verifikasi' }).click();
			await expectOnTop(page);
		}
	},
	{
		name: 'token-step-up',
		open: async (page) => {
			const { api } = await mockGuardedTokens(page);
			api.stale = true;
			await fillToken(page);
			await page.getByRole('button', { name: 'Buat token', exact: true }).click();
			await expect(stepUp(page)).toBeVisible();
		}
	},
	{
		name: 'login-session-ended',
		open: async (page) => {
			const { api } = await mockGuardedTokens(page);
			await fillToken(page);
			api.session = 'guest';
			await page.getByRole('button', { name: 'Buat token', exact: true }).click();
			await expect(page.getByRole('status')).toContainText(SESSION_NOTICE);
		}
	}
];

for (const width of WIDTHS) {
	test.describe(`every step at ${width} px`, () => {
		test.use({
			viewport: { width, height: 800 },
			hasTouch: width === 320,
			isMobile: width === 320
		});

		for (const step of STEPS) {
			test(step.name, async ({ page }) => {
				await step.open(page);
				await page.evaluate(async () => {
					const fading = document.getAnimations().filter((one) => one instanceof CSSTransition);
					await Promise.allSettled(fading.map((one) => one.finished));
				});

				const audit = await auditDom(page, 24, width === 320 ? 44 : 24);
				expect.soft(audit.overflow, 'nothing past the viewport').toEqual([]);
				expect.soft(audit.contrast, 'text contrast').toEqual([]);
				expect.soft(audit.controls, 'edge of inputs').toEqual([]);
				expect.soft(audit.targets, 'targets of at least 24 px').toEqual([]);
				expect.soft(audit.primaryTargets, 'primary actions on touch layouts').toEqual([]);
				expect.soft(audit.h1, 'exactly one h1').toBe(1);
				expect.soft(audit.main, 'exactly one main').toBe(1);

				if (screenshots) {
					mkdirSync(screenshots, { recursive: true });
					await page.screenshot({ path: `${screenshots}/${step.name}-${width}.png` });
				}
			});
		}
	});
}
