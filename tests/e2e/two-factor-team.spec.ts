import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import { MOCK_CODE, reply } from './fixtures/two-factor';
import {
	INVITATION_PAGE,
	mockTeamTwoFactorApi,
	TEAM,
	TEAM_PAGE,
	TEAM_PROJECT
} from './fixtures/two-factor-team';

/*
 * A team that requires two-factor authentication, against an in-memory API built from sakala-api's
 * captured responses: the owner's setting, a member who is shut out until they turn it on, and the
 * other places that say so.
 */

const WIDTHS = [320, 1280] as const;
const screenshots = process.env.TWO_FACTOR_SCREENSHOTS;
const PROJECT_NAME = 'toko-kopi-web';

const closed = (page: Page) => page.getByTestId('workspace-closed');
const setting = (page: Page) => page.getByTestId('team-two-factor');
const section = (page: Page) => page.getByTestId('two-factor-section');
const dialog = (page: Page) => page.getByRole('dialog');
const requireButton = (page: Page) => setting(page).getByRole('button', { name: /^Wajibkan/ });
const stopButton = (page: Page) =>
	setting(page).getByRole('button', { name: 'Berhenti mewajibkan' });

/** The project page before it fell back to its load error, and anything inside the team. */
const LEAKS = ['Gagal memuat detail proyek', PROJECT_NAME, 'Workspace tidak ditemukan'];

/** Notes every one of these texts that was ever on screen, so a flash cannot hide. */
async function watchFor(page: Page, texts: readonly string[]) {
	await page.addInitScript((wanted) => {
		const seen = new Set<string>();
		Object.assign(window, { seenTexts: seen });
		new MutationObserver(() => {
			const text = document.body?.innerText ?? '';
			for (const item of wanted) if (text.includes(item)) seen.add(item);
		}).observe(document, { childList: true, subtree: true, characterData: true });
	}, texts);
	return () =>
		page.evaluate(() => [...(window as unknown as { seenTexts: Set<string> }).seenTexts]);
}

/** Works in the team, as chosen in the switcher before. */
async function workInTeam(page: Page) {
	await page.addInitScript(
		([key, id]) => localStorage.setItem(key, id),
		['sakala.active-workspace.1', TEAM.id]
	);
}

/** From the account settings to the saved recovery codes. */
async function enrol(page: Page) {
	await expect(section(page).getByRole('heading').first()).toBeFocused();
	await section(page)
		.getByRole('button', { name: /^Aktifkan/ })
		.click();
	await page.getByLabel('Kode 6 angka').fill(MOCK_CODE);
	await page.keyboard.press('Enter');
	await page.getByRole('checkbox', { name: 'Kode cadangan ini sudah kusimpan.' }).check();
	await page.getByRole('button', { name: 'Selesai' }).click();
}

test('an owner requires it, knowing who loses access, and stops after a confirmation', async ({
	page
}) => {
	const { api, state } = await mockTeamTwoFactorApi(page, {
		role: 'owner',
		required: false,
		enabled: true
	});
	await page.goto(TEAM_PAGE);
	const rows = page.getByTestId('member-row');
	await expect(rows.filter({ hasText: 'Rani Putri' })).toContainText(
		'Verifikasi dua langkah aktif'
	);
	await expect(rows.filter({ hasText: 'Bima Saputra' })).toContainText(
		'Verifikasi dua langkah belum aktif'
	);
	await expect(setting(page)).toContainText('1 dari 3 anggota sudah mengaktifkannya.');

	await requireButton(page).click();
	await expect(dialog(page)).toContainText('2 anggota belum mengaktifkannya');
	await expect(dialog(page)).toContainText('Bima Saputra, Citra Lestari.');
	await expect(dialog(page)).toContainText('auto-deploy tidak terganggu');
	// Enter right after opening must not shut anyone out.
	await expect(dialog(page).getByRole('button', { name: 'Batal' })).toBeFocused();
	expect(state.changes).toEqual([]);
	await dialog(page).getByRole('button', { name: 'Wajibkan' }).click();
	await expect(setting(page)).toContainText('Wajib');
	await expect(stopButton(page)).toBeVisible();
	await expect(dialog(page)).toHaveCount(0);

	api.stale = true;
	await stopButton(page).click();
	await dialog(page).getByRole('button', { name: 'Berhenti mewajibkan' }).click();
	await expect(page.getByLabel('Kode 6 angka')).toBeFocused();
	await page.keyboard.type(MOCK_CODE);
	await page.keyboard.press('Enter');
	await expect(requireButton(page)).toBeVisible();
	await expect(setting(page)).toContainText('Tidak wajib');
	expect(state.changes).toEqual([
		{ require_two_factor: true },
		{ require_two_factor: false },
		{ require_two_factor: false }
	]);
	expect(state.refused).toEqual([]);
});

test('an owner without it turns it on first, and comes back to require it', async ({ page }) => {
	await mockTeamTwoFactorApi(page, { role: 'owner', required: false });
	await page.goto(TEAM_PAGE);
	await expect(requireButton(page)).toHaveCount(0);
	await setting(page).getByRole('link', { name: 'Aktifkan di akunku' }).click();
	await enrol(page);
	await expect(page).toHaveURL(new RegExp(`${TEAM_PAGE}$`));
	await expect(requireButton(page)).toBeEnabled();
});

test('a member who opens a project link gets one page, turns it on, and lands on that link', async ({
	page
}) => {
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member' });
	const seen = await watchFor(page, LEAKS);
	const wanted = `${TEAM_PROJECT}/deployments?page=1#riwayat`;
	await page.goto(wanted);
	await expect(closed(page)).toBeVisible();
	await expect(closed(page)).toContainText('Tim Facility mewajibkannya untuk semua anggota.');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Proyek');
	await expect(page.getByRole('navigation', { name: 'Bagian proyek' })).toHaveCount(0);
	expect(await seen()).toEqual([]);

	await closed(page).getByRole('link', { name: 'Aktifkan sekarang' }).click();
	await expect(section(page)).toContainText('Dibutuhkan untuk membuka Tim Facility.');
	const refused = state.refused.length;
	await enrol(page);

	await expect(page).toHaveURL((url) => url.pathname + url.search + url.hash === wanted);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(PROJECT_NAME);
	await expect(page.getByRole('navigation', { name: 'Bagian proyek' })).toBeVisible();
	await expect(closed(page)).toHaveCount(0);
	expect(state.refused).toHaveLength(refused);
	expect(await seen()).not.toContain('Gagal memuat detail proyek');
});

test('a team that was already known to be closed is not asked for anything', async ({ page }) => {
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member' });
	await workInTeam(page);
	for (const path of [
		'/projects',
		'/databases',
		'/projects/new',
		TEAM_PAGE,
		`${TEAM_PAGE}/usage`
	]) {
		await page.goto(path);
		await expect(closed(page), path).toBeVisible();
		await page.waitForLoadState('networkidle');
	}
	expect(state.refused).toEqual([]);
	// Settings, notifications, and invitations belong to no workspace.
	for (const path of ['/settings', '/notifications', '/workspace-invitations']) {
		await page.goto(path);
		await expect(page.locator('#main-content')).not.toBeEmpty();
		await page.waitForLoadState('networkidle');
		await expect(closed(page), path).toHaveCount(0);
	}
	expect(state.refused).toEqual([]);
});

test('an owner who starts to require it closes an open project once, and polling stops', async ({
	page
}) => {
	await page.clock.install();
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member', required: false });
	await page.goto(TEAM_PROJECT);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(PROJECT_NAME);

	state.required = true;
	await page.clock.runFor(60_000);
	await expect(closed(page)).toBeVisible();
	await expect(closed(page).getByRole('heading')).toBeFocused();
	const refused = state.refused.length;
	expect(refused).toBeGreaterThan(0);
	await page.clock.runFor(15 * 60_000);
	await expect(closed(page)).toBeVisible();
	expect(state.refused).toHaveLength(refused);

	// The owner changes their mind; nobody has to turn anything on.
	await closed(page).getByRole('button', { name: 'Sudah aktif? Periksa lagi' }).click();
	await expect(closed(page).getByRole('status')).toHaveText('Belum aktif di akun ini.');
	state.required = false;
	await closed(page).getByRole('button', { name: 'Sudah aktif? Periksa lagi' }).click();
	await expect(closed(page)).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(PROJECT_NAME);
	await expect(page.getByText('Gagal memuat detail proyek')).toHaveCount(0);
});

test('a member can go to another workspace, or leave the team', async ({ page }) => {
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member' });
	await workInTeam(page);
	await page.goto('/projects');
	const switcher = page.getByTestId('workspace-switcher');
	await switcher.click();
	await expect(page.getByRole('menuitemradio', { name: /Tim Facility/ })).toContainText(
		'Perlu verifikasi dua langkah'
	);
	await page.getByRole('menuitemradio', { name: /Pribadi/ }).click();
	await expect(page.getByRole('link', { name: PROJECT_NAME }).first()).toBeVisible();
	await expect(closed(page)).toHaveCount(0);

	await switcher.click();
	await page.getByRole('menuitemradio', { name: /Tim Facility/ }).click();
	await closed(page).getByRole('button', { name: 'Buka workspace pribadi' }).click();
	await expect(closed(page)).toHaveCount(0);

	await page.goto(TEAM_PAGE);
	await closed(page).getByRole('button', { name: 'Keluar dari tim' }).click();
	await dialog(page).getByRole('button', { name: 'Keluar', exact: true }).click();
	await expect(page.getByText('Kamu sudah keluar dari Tim Facility.')).toBeVisible();
	await expect(page).toHaveURL(/\/projects$/);
	await expect(closed(page)).toHaveCount(0);
	expect(state.joined).toBe(false);
	expect(state.refused).toEqual([]);
});

test('leaving from a project link shows no other page of the team, then or later', async ({
	page
}) => {
	await mockTeamTwoFactorApi(page, { role: 'member' });
	const seen = await watchFor(page, LEAKS);
	await page.goto(TEAM_PAGE);
	await closed(page).getByRole('button', { name: 'Keluar dari tim' }).click();
	await dialog(page).getByRole('button', { name: 'Keluar', exact: true }).click();
	await expect(page.getByText('Kamu sudah keluar dari Tim Facility.')).toBeVisible();
	expect(await seen()).not.toContain('Workspace tidak ditemukan');
});

test('a project of a team that was left no longer asks to turn it on', async ({ page }) => {
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member' });
	await page.goto(TEAM_PROJECT);
	await closed(page).getByRole('button', { name: 'Keluar dari tim' }).click();
	await dialog(page).getByRole('button', { name: 'Keluar', exact: true }).click();
	await expect(page).toHaveURL(/\/projects$/);
	expect(state.joined).toBe(false);
	// Within the same session, as from an old notification.
	await page.evaluate((href) => {
		const link = Object.assign(document.createElement('a'), { href, textContent: 'lama' });
		document.querySelector('#main-content')!.append(link);
		link.click();
	}, TEAM_PROJECT);
	await expect(page.getByText('Gagal memuat detail proyek')).toBeVisible();
	await expect(closed(page)).toHaveCount(0);
});

for (const status of [429, 500]) {
	test(`the closed page stays put when the workspace list answers ${status}`, async ({ page }) => {
		const { state } = await mockTeamTwoFactorApi(page, { role: 'member' });
		let reads = 0;
		await page.route(/\/api\/v1\/app\/workspaces(\?.*)?$/, (route) => {
			reads += 1;
			return reply(route, { status, body: { message: 'x' } });
		});
		await page.goto(TEAM_PROJECT);
		await expect(closed(page)).toContainText('Tim Facility mewajibkannya');
		// Past the one retry of each read, after which nothing may ask again.
		await page.waitForTimeout(3_000);
		const settled = [reads, state.refused.length];
		expect(reads).toBeLessThan(6);
		await page.waitForTimeout(4_000);
		expect([reads, state.refused.length]).toEqual(settled);
		await expect(closed(page)).toBeVisible();

		// After a 429 the API client holds back every read for a while, the status included.
		if (status === 429) return;
		// Turning it on opens the page even though the list still cannot be read.
		await closed(page).getByRole('link', { name: 'Aktifkan sekarang' }).click();
		await enrol(page);
		await expect(page.getByRole('heading', { level: 1 })).toContainText(PROJECT_NAME);
		await expect(closed(page)).toHaveCount(0);
	});
}

test('choosing the workspace that is already active leaves a closed page', async ({ page }) => {
	await mockTeamTwoFactorApi(page, { role: 'member' });
	await page.goto(TEAM_PROJECT);
	await expect(closed(page)).toBeVisible();
	await page.getByTestId('workspace-switcher').click();
	await page.getByRole('menuitemradio', { name: /Pribadi/ }).click();
	await expect(page).toHaveURL(/\/projects$/);
	await expect(closed(page)).toHaveCount(0);
});

test('an invitation says it beforehand, and joining leads to turning it on', async ({ page }) => {
	const { state } = await mockTeamTwoFactorApi(page, { role: 'member', joined: false });
	await page.goto(INVITATION_PAGE);
	await expect(page.getByTestId('invitation-two-factor')).toContainText(
		'Tim ini mewajibkan verifikasi dua langkah.'
	);
	await page.getByRole('button', { name: 'Terima undangan' }).click();
	await expect(closed(page)).toBeVisible();
	await closed(page).getByRole('link', { name: 'Aktifkan sekarang' }).click();
	await enrol(page);
	await expect(page).toHaveURL(/\/projects$/);
	await expect(page.getByRole('link', { name: PROJECT_NAME }).first()).toBeVisible();
	expect(state.refused).toEqual([]);
});

test('the list of invitations says it beforehand too', async ({ page }) => {
	await mockTeamTwoFactorApi(page, { role: 'member', joined: false });
	for (const path of ['/workspace-invitations', '/notifications']) {
		await page.goto(path);
		const cards = page.getByTestId('invitation-card');
		await expect(cards.filter({ hasText: 'Tim Kampus' })).toContainText(
			'Tim ini mewajibkan verifikasi dua langkah.'
		);
		await expect(cards.filter({ hasText: 'Tim Facility' })).not.toContainText('mewajibkan');
	}
});

test('an owner cannot turn their own off, and sees which team keeps it on', async ({ page }) => {
	await mockTeamTwoFactorApi(page, { role: 'owner', enabled: true });
	await page.goto('/settings?tab=account');
	await expect(section(page)).toContainText('Tidak bisa dimatikan');
	await expect(section(page).getByRole('button', { name: /^Matikan/ })).toHaveCount(0);
	await section(page).getByRole('link', { name: 'Tim Facility' }).click();
	await expect(stopButton(page)).toBeVisible();
});

const STEPS: { name: string; open: (page: Page) => Promise<void> }[] = [
	{
		name: 'team-setting-off',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', required: false, enabled: true });
			await page.goto(TEAM_PAGE);
			await expect(requireButton(page)).toBeVisible();
			await requireButton(page).scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-setting-own-first',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', required: false });
			await page.goto(TEAM_PAGE);
			await setting(page).getByRole('link').scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-require-dialog',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', required: false, enabled: true });
			await page.goto(TEAM_PAGE);
			await requireButton(page).click();
			await expect(dialog(page)).toContainText('Bima Saputra');
		}
	},
	{
		name: 'team-setting-on',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', enabled: true });
			await page.goto(TEAM_PAGE);
			await stopButton(page).scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-members',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', enabled: true });
			await page.goto(TEAM_PAGE);
			await page.getByTestId('member-two-factor').last().scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-stop-dialog',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', enabled: true });
			await page.goto(TEAM_PAGE);
			await stopButton(page).click();
			await expect(dialog(page)).toBeVisible();
		}
	},
	{
		name: 'team-closed',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member' });
			await workInTeam(page);
			await page.goto(TEAM_PROJECT);
			await expect(closed(page)).toBeVisible();
		}
	},
	{
		name: 'team-closed-leave',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member' });
			await page.goto(TEAM_PAGE);
			await closed(page).getByRole('button', { name: 'Keluar dari tim' }).click();
			await expect(dialog(page)).toBeVisible();
		}
	},
	{
		name: 'team-enrolment-start',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member' });
			await page.goto(`/settings?tab=account&returnTo=${encodeURIComponent(TEAM_PROJECT)}`);
			await expect(section(page)).toContainText('Dibutuhkan untuk membuka');
			await section(page).scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-invitation',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member', joined: false });
			await page.goto(INVITATION_PAGE);
			await expect(page.getByTestId('invitation-two-factor')).toBeVisible();
		}
	},
	{
		name: 'team-invitation-list',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member', joined: false });
			await page.goto('/workspace-invitations');
			await expect(page.getByTestId('invitation-two-factor')).toBeVisible();
		}
	},
	{
		name: 'team-owner-account',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'owner', enabled: true });
			await page.goto('/settings?tab=account');
			await section(page).getByRole('link', { name: 'Tim Facility' }).scrollIntoViewIfNeeded();
		}
	},
	{
		name: 'team-tokens',
		open: async (page) => {
			await mockTeamTwoFactorApi(page, { role: 'member' });
			await page.goto('/settings?tab=api-tokens');
			await page.getByTestId('api-token-paused').scrollIntoViewIfNeeded();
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
