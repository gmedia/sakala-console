import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { mockEveryRoute } from './fixtures/all-routes';
import { auditDom } from './fixtures/dom-audit';
import {
	MOCK_CODE,
	MOCK_PASSWORD,
	MOCK_RECOVERY_CODES,
	MOCK_SECRET,
	mockTwoFactorApi
} from './fixtures/two-factor';

/*
 * Two-factor authentication against an in-memory API built from sakala-api's captured responses
 * (tests/fixtures/two-factor): turning it on, signing in with a code and with a recovery code,
 * turning it off, and the DOM audit of every step at 320 and 1280 px.
 */

const ACCOUNT_TAB = '/settings?tab=account';
const WIDTHS = [320, 1280] as const;
const screenshots = process.env.TWO_FACTOR_SCREENSHOTS;

const section = (page: Page) => page.getByTestId('two-factor-section');
const appCode = (page: Page) => page.getByLabel('Kode 6 angka');
const turnOn = (page: Page) => section(page).getByRole('button', { name: /^Aktifkan/ });
const turnOff = (page: Page) => section(page).getByRole('button', { name: /^Matikan/ });

async function signInWithPassword(page: Page) {
	await page.getByLabel('Email', { exact: true }).fill('rani@sakala.local');
	await page.getByLabel('Kata sandi', { exact: true }).fill(MOCK_PASSWORD);
	await page.getByRole('button', { name: 'Masuk', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Verifikasi dua langkah' })).toBeVisible();
	await expect(appCode(page)).toBeFocused();
}

/** What the browser keeps: storage, and every message the Console logged. */
async function kept(page: Page, logged: string[]): Promise<string> {
	const storage = await page.evaluate(() =>
		JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href])
	);
	return storage + logged.join('\n');
}

test('turns it on, signs in with a code and with a recovery code, and turns it off', async ({
	page
}) => {
	const logged: string[] = [];
	const hosts = new Set<string>();
	page.on('console', (message) => logged.push(message.text()));
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.protocol.startsWith('http')) hosts.add(url.host);
	});
	await mockEveryRoute(page);
	const api = await mockTwoFactorApi(page);

	// Turn it on. The login is too long ago, so the password comes first.
	api.stale = true;
	await page.goto(ACCOUNT_TAB);
	await expect(section(page)).toContainText('Belum aktif');
	await turnOn(page).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByLabel('Kata sandi saat ini', { exact: true })).toBeFocused();
	await page.keyboard.type(MOCK_PASSWORD);
	await page.keyboard.press('Enter');

	await expect(
		page.getByRole('img', { name: 'Kode QR untuk aplikasi autentikator' })
	).toBeVisible();
	const secret = await page.getByTestId('two-factor-secret').textContent();
	expect(secret?.replaceAll(' ', '')).toBe(MOCK_SECRET);
	await appCode(page).fill('000 000');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('alert')).toContainText('Kode salah');
	await expect(appCode(page)).toBeFocused();
	await page.keyboard.type('246 810');
	await page.keyboard.press('Enter');

	// The recovery codes: shown once, and leaving without them asks first.
	const codes = page.getByTestId('recovery-codes');
	await expect(codes.getByRole('heading', { name: 'Simpan kode cadangan' })).toBeFocused();
	await expect(codes.getByRole('listitem')).toHaveText(MOCK_RECOVERY_CODES);
	await page.getByRole('link', { name: 'Notifikasi', exact: true }).last().click();
	await expect(dialog).toContainText('tidak bisa ditampilkan lagi');
	await dialog.getByRole('button', { name: 'Tetap di sini' }).click();
	const downloading = page.waitForEvent('download');
	await codes.getByRole('button', { name: 'Unduh .txt' }).click();
	const file = await downloading;
	expect(file.suggestedFilename()).toBe('sakala-kode-cadangan.txt');
	expect(readFileSync(await file.path(), 'utf8')).toContain(MOCK_RECOVERY_CODES.join('\n'));
	await codes.getByRole('checkbox', { name: 'Kode cadangan ini sudah kusimpan.' }).check();
	await codes.getByRole('button', { name: 'Selesai' }).click();
	await expect(section(page)).toContainText('10 dari 10 kode cadangan tersisa');

	// Nothing shown once is left behind, and no other host saw any of it.
	const left = (await page.content()) + (await kept(page, logged));
	for (const once of [MOCK_SECRET, 'otpauth', MOCK_RECOVERY_CODES[0], MOCK_CODE, MOCK_PASSWORD]) {
		expect(left).not.toContain(once);
	}
	expect(
		[...hosts].filter((host) => !/^(127\.0\.0\.1|api\.sakala\.localhost|localhost)/.test(host))
	).toEqual([]);

	// Sign out, then in again with a code, to the page that was wanted.
	api.session = 'guest';
	await page.goto('/databases');
	await expect(page).toHaveURL(/\/login\?returnTo=/);
	await signInWithPassword(page);
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/databases$/);

	// And with a recovery code, which is spent.
	api.session = 'guest';
	await page.goto('/login');
	await signInWithPassword(page);
	await page.getByRole('button', { name: 'Pakai kode cadangan' }).click();
	await page.keyboard.type(MOCK_RECOVERY_CODES[0].toLowerCase().replace('-', ' '));
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/projects$/);
	await page.goto(ACCOUNT_TAB);
	await expect(section(page)).toContainText('9 dari 10 kode cadangan tersisa');

	// Turn it off: this session ends too, and the next login asks for no code.
	api.stale = true;
	await turnOff(page).click();
	await dialog.getByRole('button', { name: 'Matikan', exact: true }).click();
	await expect(dialog).toContainText('Pastikan ini kamu');
	await expect(appCode(page)).toBeFocused();
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByText('Verifikasi dua langkah sudah dimatikan.')).toBeVisible();
	await page.getByLabel('Email', { exact: true }).fill('rani@sakala.local');
	await page.getByLabel('Kata sandi', { exact: true }).fill(MOCK_PASSWORD);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/projects$/);
});

test('says the recovery codes were never shown, also after signing in again', async ({ page }) => {
	await mockEveryRoute(page);
	const api = await mockTwoFactorApi(page);
	api.loseConfirm = true;
	await page.goto(ACCOUNT_TAB);
	await turnOn(page).click();
	await appCode(page).fill(MOCK_CODE);
	await page.keyboard.press('Enter');

	// The API replaced the session, so the Console has to ask for a login.
	await expect(page).toHaveURL(/\/login\?returnTo=/);
	await signInWithPassword(page);
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/tab=account/);
	await expect(section(page)).toContainText('kode cadangannya belum sempat tampil');

	await section(page).getByRole('button', { name: 'Buat ulang kode cadangan' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Buat ulang', exact: true }).click();
	await page.getByRole('checkbox', { name: 'Kode cadangan ini sudah kusimpan.' }).check();
	await page.getByRole('button', { name: 'Selesai' }).click();
	await expect(section(page)).toContainText('10 dari 10 kode cadangan tersisa');
	await expect(page.getByTestId('recovery-codes-unseen')).toHaveCount(0);
});

for (const [via, landing] of [
	['github', '/auth/github/callback'],
	['google', '/dashboard']
] as const) {
	test(`a ${via} login goes on to the page that was wanted`, async ({ page }) => {
		await mockEveryRoute(page);
		await mockTwoFactorApi(page, { enabled: true, session: 'pending', via });
		const visited: string[] = [];
		page.on('framenavigated', (frame) => visited.push(new URL(frame.url()).pathname));
		// What the Console keeps before it leaves for the provider (utils/oauth.ts).
		await page.addInitScript(() => {
			if (location.pathname === '/login/verifikasi') localStorage.setItem('return_url', '/valkeys');
		});
		await page.goto(`/login/verifikasi?via=${via}`);
		await appCode(page).fill(MOCK_CODE);
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/\/valkeys$/);
		if (via === 'github') expect(visited).toContain(landing);
	});
}

test('reloading keeps the waiting login, and giving up ends it', async ({ page }) => {
	await mockEveryRoute(page);
	const api = await mockTwoFactorApi(page, { enabled: true, session: 'pending' });
	await page.goto('/login/verifikasi?returnTo=%2Fdatabases');
	await page.reload();
	await expect(appCode(page)).toBeFocused();
	await page.getByRole('button', { name: 'Batal, kembali ke halaman masuk' }).click();
	await expect(page).toHaveURL(/\/login\?returnTo=%2Fdatabases$/);
	expect(api.session).toBe('guest');
});

test('opened without a waiting login, it says to start over', async ({ page }) => {
	await mockEveryRoute(page);
	await mockTwoFactorApi(page, { enabled: true, session: 'guest' });
	await page.goto('/login/verifikasi');
	await expect(page.getByRole('heading', { name: 'Masuk lagi dari awal' })).toBeVisible();
	await page.getByRole('button', { name: 'Masuk lagi' }).click();
	await expect(page).toHaveURL(/\/login$/);
});

test('nothing shows while the server does not offer it', async ({ page }) => {
	await mockEveryRoute(page);
	const api = await mockTwoFactorApi(page, { available: false });
	await page.goto(ACCOUNT_TAB);
	await expect(page.getByRole('heading', { name: 'Ubah kata sandi' })).toBeVisible();
	await expect.poll(() => api.sent.some(({ path }) => path === 'two-factor')).toBe(true);
	await expect(section(page)).toHaveCount(0);
});

/** Every step, for the audit and the screenshots. */
type Options = Parameters<typeof mockTwoFactorApi>[1];
type Mock = Awaited<ReturnType<typeof mockTwoFactorApi>>;
const STEPS: { name: string; options: Options; open: (page: Page, api: Mock) => Promise<void> }[] =
	[
		{
			name: 'login-code',
			options: { enabled: true, session: 'pending' },
			open: async (page) => {
				await page.goto('/login/verifikasi');
				await appCode(page).fill('000000');
				await page.keyboard.press('Enter');
				await expect(page.getByRole('alert')).toBeVisible();
			}
		},
		{
			name: 'login-recovery-code',
			options: { enabled: true, session: 'pending' },
			open: async (page) => {
				await page.goto('/login/verifikasi');
				await page.getByRole('button', { name: 'Pakai kode cadangan' }).click();
				await page.getByText('Kode ditolak atau HP hilang?').first().click();
			}
		},
		{
			name: 'login-expired',
			options: { enabled: true, session: 'guest' },
			open: async (page) => {
				await page.goto('/login/verifikasi');
				await expect(page.getByRole('heading', { name: 'Masuk lagi dari awal' })).toBeVisible();
			}
		},
		{
			name: 'account-off',
			options: {},
			open: async (page) => {
				await page.goto(ACCOUNT_TAB);
				await section(page).getByText('Pelajari').click();
			}
		},
		{
			name: 'account-step-up',
			options: {},
			open: async (page, api) => {
				api.stale = true;
				await page.goto(ACCOUNT_TAB);
				await turnOn(page).click();
				await expect(page.getByRole('dialog')).toBeVisible();
			}
		},
		{
			name: 'account-enrolment',
			options: {},
			open: async (page) => {
				await page.goto(ACCOUNT_TAB);
				await turnOn(page).click();
				await expect(page.getByTestId('two-factor-qr')).toBeVisible();
			}
		},
		{
			name: 'account-recovery-codes',
			options: {},
			open: async (page) => {
				await page.goto(ACCOUNT_TAB);
				await turnOn(page).click();
				await appCode(page).fill(MOCK_CODE);
				await page.keyboard.press('Enter');
				await expect(page.getByTestId('recovery-codes')).toBeVisible();
			}
		},
		{
			name: 'account-on',
			options: { enabled: true },
			open: async (page, api) => {
				api.unused = api.unused.slice(0, 2);
				await page.goto(ACCOUNT_TAB);
				await expect(page.getByTestId('recovery-codes-low')).toBeVisible();
			}
		},
		{
			name: 'account-turn-off',
			options: { enabled: true },
			open: async (page) => {
				await page.goto(ACCOUNT_TAB);
				await turnOff(page).click();
				await expect(page.getByRole('dialog')).toBeVisible();
			}
		}
	];

for (const width of WIDTHS) {
	test.describe(`every step at ${width} px`, () => {
		// A phone reports a coarse pointer, which adds the button that opens the app.
		test.use({
			viewport: { width, height: 800 },
			hasTouch: width === 320,
			isMobile: width === 320
		});

		for (const step of STEPS) {
			test(step.name, async ({ page }) => {
				await mockEveryRoute(page);
				const api = await mockTwoFactorApi(page, step.options);
				await step.open(page, api);
				// A button that was just off is still fading to its colour.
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
					if (step.name.startsWith('account-') && !(await page.getByRole('dialog').count())) {
						await section(page).screenshot({ path: `${screenshots}/${step.name}-${width}.png` });
					} else {
						await page.screenshot({ path: `${screenshots}/${step.name}-${width}.png` });
					}
				}
			});
		}
	});
}
