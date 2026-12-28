import { expect, test, type Page } from '@playwright/test';
import { mockEveryRoute, signedInUser } from './fixtures/all-routes';
import { auditDom } from './fixtures/dom-audit';
import {
	CAMPUS_PROFILE_ID,
	CAMPUS_USER_ID,
	capturedCampus,
	MOCK_CODE,
	mockAdminCampusApi,
	mockCampusApi,
	type CampusMockOptions
} from './fixtures/campus';

/*
 * Campus email verification (ADR-025): the Kampus tab of account settings and the admin pages,
 * against sakala-api's captured responses (tests/fixtures/campus).
 */

const CAMPUS_EMAIL = 'rani.putri@mhs.uinsaizu.ac.id';

async function openCampus(page: Page, options: CampusMockOptions = {}) {
	await mockEveryRoute(page);
	const calls = await mockCampusApi(page, options);
	await page.goto('/settings?tab=campus');
	await expect(page.getByRole('heading', { name: 'Verifikasi kampus', exact: true })).toBeVisible();
	return calls;
}

const campusNav = (page: Page) => page.getByTestId('account-settings-sections');

test.describe('the Kampus tab', () => {
	test('is not offered while the server has campus verification off, and asks nothing', async ({
		page
	}) => {
		await mockEveryRoute(page);
		const calls = await mockCampusApi(page, { enabled: false });
		await page.goto('/settings?tab=campus');

		await expect(page.getByLabel('Nama lengkap')).toBeVisible();
		await expect(campusNav(page).getByRole('link')).toHaveText([
			'Profil',
			'Akun dan keamanan',
			'Notifikasi'
		]);
		await expect(campusNav(page).getByRole('link', { name: 'Profil' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		expect(calls).toEqual([]);
	});

	test('sends a code, refuses a wrong one, and verifies with the right one', async ({ page }) => {
		const calls = await openCampus(page);
		await expect(campusNav(page).getByRole('link', { name: 'Kampus' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await expect(page.getByText('Verifikasi email kampus untuk memakai batas')).toBeVisible();
		await expect(page.getByTestId('campus-danger-zone')).toHaveCount(0);

		await page.getByLabel('Email kampus').fill(` ${CAMPUS_EMAIL.toUpperCase()} `);
		await page.getByRole('button', { name: 'Kirim kode' }).click();

		const code = page.getByLabel('Kode verifikasi');
		await expect(code).toBeFocused();
		await expect(page.getByTestId('campus-pending')).toContainText(
			`Kode dikirim ke ${CAMPUS_EMAIL}`
		);
		expect(calls.at(-1)).toMatchObject({
			method: 'POST',
			path: 'institution-verification',
			body: { email: CAMPUS_EMAIL.toUpperCase() }
		});

		// Checked here first: not six digits never reaches the API.
		await code.fill('12ab');
		await code.press('Enter');
		await expect(page.getByText('Kode terdiri dari 6 angka.')).toBeVisible();
		expect(calls.filter((call) => call.path.endsWith('confirm'))).toHaveLength(0);

		await code.fill('111 111');
		await page.getByRole('button', { name: 'Verifikasi', exact: true }).click();
		await expect(page.getByText('Kode salah atau sudah tidak berlaku.')).toBeVisible();
		await expect(code).toHaveAttribute('aria-invalid', 'true');
		expect(calls.at(-1)).toMatchObject({
			path: 'institution-verification/confirm',
			body: { code: '111111' }
		});

		await code.fill(MOCK_CODE);
		await code.press('Enter');
		await expect(page.getByText('Terverifikasi', { exact: true })).toBeVisible();
		await expect(page.getByTestId('campus-claim')).toContainText(CAMPUS_EMAIL);
		await expect(page.getByTestId('campus-claim')).toContainText('UIN Saizu Purwokerto');
		await expect(page.getByTestId('campus-state')).toContainText('Berlaku sampai');
		await expect(
			page.getByRole('heading', { name: 'Verifikasi kampus', exact: true })
		).toBeFocused();
		await expect(page.getByTestId('campus-danger-zone')).toBeVisible();
	});

	test.describe('refusals', () => {
		const cases = [
			['request-not-eligible', 'Pakai email kampus yang berakhiran .ac.id', 'field'],
			['request-not-eligible-address', 'Tulis email kampusmu tanpa tanda kutip', 'field'],
			['request-blocked', 'Email dari domain ini belum diterima', 'field'],
			['request-rate-limited', 'Terlalu banyak permintaan kode. Coba lagi dalam 40 menit.', 'form'],
			['request-account-unverified', 'Verifikasi email akunmu dulu', 'form'],
			['request-full', 'Kuota verifikasi kampus di Sakala sedang penuh', 'form'],
			['request-email-unavailable', 'Sakala sedang tidak bisa mengirim email', 'form'],
			['request-unavailable', 'Verifikasi kampus sedang tidak tersedia', 'form']
		] as const;

		for (const [fixture, text, place] of cases) {
			test(`${fixture} says one sentence ${place === 'field' ? 'under the field' : 'above the buttons'}`, async ({
				page
			}) => {
				await openCampus(page, { request: () => capturedCampus(fixture) });
				await page.getByLabel('Email kampus').fill('rani@gmail.com');
				await page.getByRole('button', { name: 'Kirim kode' }).click();

				if (place === 'field') {
					await expect(page.locator('#campus-email-error')).toContainText(text);
					await expect(page.getByLabel('Email kampus')).toBeFocused();
				} else {
					await expect(page.getByTestId('campus-error')).toContainText(text);
				}
			});
		}

		test('a confirmation lost to another account says so above the buttons', async ({ page }) => {
			// The captured code is valid until 03.30 UTC on its day.
			await page.clock.setFixedTime(new Date('2026-11-30T03:10:00Z'));
			await openCampus(page, {
				initial: 'status-pending',
				confirm: () => capturedCampus('confirm-taken')
			});
			await page.getByLabel('Kode verifikasi').fill(MOCK_CODE);
			await page.getByRole('button', { name: 'Verifikasi', exact: true }).click();
			await expect(page.getByTestId('campus-error')).toContainText(
				'Email kampus ini sudah dipakai akun lain'
			);
		});
	});

	test('asks to renew from 60 days before the end, with the same address', async ({ page }) => {
		const now = new Date('2027-10-15T03:00:00Z');
		await page.clock.setFixedTime(now);
		const calls = await openCampus(page, { initial: 'status-verified', now });

		await expect(page.getByTestId('campus-state')).toHaveText(
			'Berakhir 30 November 2027. Verifikasi ulang supaya batasnya tetap berlaku.'
		);
		await page.getByRole('button', { name: 'Verifikasi ulang' }).click();
		await expect(page.getByLabel('Kode verifikasi')).toBeFocused();
		expect(calls.at(-1)).toMatchObject({ method: 'POST', body: { email: CAMPUS_EMAIL } });
		// The claim in force stays while the new code waits.
		await expect(page.getByText('Terverifikasi', { exact: true })).toBeVisible();
	});

	test('offers no renewal early, only changing the address', async ({ page }) => {
		await page.clock.setFixedTime(new Date('2027-01-15T03:00:00Z'));
		await openCampus(page, { initial: 'status-verified' });

		await expect(page.getByRole('button', { name: 'Verifikasi ulang' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Ganti email' }).click();
		await expect(page.getByLabel('Email kampus')).toBeFocused();
		await page.getByRole('button', { name: 'Batal' }).click();
		await expect(page.getByLabel('Email kampus')).toHaveCount(0);
	});

	test('releasing asks first, then shows the grace period', async ({ page }) => {
		const calls = await openCampus(page, { initial: 'status-verified' });

		await page
			.getByTestId('campus-danger-zone')
			.getByRole('button', { name: 'Lepas verifikasi' })
			.click();
		const dialog = page.getByRole('dialog', { name: 'Lepas verifikasi kampus?' });
		await expect(dialog).toContainText('tetap berlaku 30 hari');
		await dialog.getByRole('button', { name: 'Lepas verifikasi' }).click();

		await expect(page.getByText('Masa tenggang', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Verifikasi ulang' })).toBeVisible();
		await expect(page.getByTestId('campus-danger-zone')).toHaveCount(0);
		expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: 'institution-verification' });
	});

	test('a revoked claim names the reason and offers the form again', async ({ page }) => {
		await openCampus(page, { initial: 'status-revoked' });
		await expect(page.getByText('Dicabut', { exact: true })).toBeVisible();
		await expect(page.getByTestId('campus-state')).toContainText('Akun dipakai bergantian');
		await expect(page.getByLabel('Email kampus')).toBeVisible();
	});

	test('an admin profile that wins is said in one sentence', async ({ page }) => {
		await openCampus(page, { initial: 'status-verified-admin-profile' });
		await expect(page.getByTestId('campus-admin-profile')).toHaveText(
			'Batas dari admin yang berlaku untuk workspace pribadimu.'
		);
	});

	test('under an admin profile, releasing and grace never say the campus limits apply', async ({
		page
	}) => {
		await openCampus(page, { initial: 'status-verified-admin-profile' });

		const danger = page.getByTestId('campus-danger-zone');
		await expect(danger).toContainText(
			'Email ini tetap tercatat di akunmu 30 hari, dan batas dari admin tidak berubah.'
		);
		await danger.getByRole('button', { name: 'Lepas verifikasi' }).click();
		const dialog = page.getByRole('dialog', { name: 'Lepas verifikasi kampus?' });
		await expect(dialog).toContainText('Batas dari admin untuk workspace pribadimu tidak berubah.');
		await expect(dialog).not.toContainText('Kampus terverifikasi');
		await dialog.getByRole('button', { name: 'Lepas verifikasi' }).click();

		await expect(page.getByText('Masa tenggang', { exact: true })).toBeVisible();
		await expect(page.getByTestId('campus-state')).toHaveText(
			'Email ini tetap tercatat di akunmu sampai 30 Desember 2026.'
		);
		await expect(
			page.getByText('Verifikasi kampus dilepas. Emailnya tetap tercatat 30 hari lagi.')
		).toBeVisible();
		await expect(page.getByTestId('campus-admin-profile')).toBeVisible();
		await expect(page.getByTestId('campus-danger-zone')).toHaveCount(0);
	});

	test('a grace period under an admin profile names only the address', async ({ page }) => {
		await openCampus(page, { initial: 'status-grace-admin-profile' });
		await expect(page.getByTestId('campus-state')).toHaveText(
			'Email ini tetap tercatat di akunmu sampai 30 Desember 2026.'
		);
		await expect(page.getByTestId('campus-admin-profile')).toHaveText(
			'Batas dari admin yang berlaku untuk workspace pribadimu.'
		);
	});
});

/** Screenshots for the pull request, written only when CAMPUS_SCREENSHOTS names a folder. */
const SCREENSHOT_DIR = process.env.CAMPUS_SCREENSHOTS;

test.describe('the invitation on the project list', () => {
	const invite = (page: Page) => page.getByTestId('campus-invite');

	/** The personal workspace of an account that signed up with its campus address. */
	async function openProjects(
		page: Page,
		{ firstRun = false, ...options }: { firstRun?: boolean } & CampusMockOptions = {}
	) {
		await mockEveryRoute(page);
		const calls = await mockCampusApi(page, { initial: 'status-offer', ...options });
		await page.route('**/api/v1/auth/user', (route) =>
			route.fulfill({ json: { data: { ...signedInUser, email: CAMPUS_EMAIL } } })
		);
		if (firstRun) {
			await page.route(/\/api\/v1\/app\/projects(\?.*)?$/, (route) =>
				route.fulfill({
					json: {
						data: [],
						links: { first: null, last: null, prev: null, next: null },
						meta: {
							current_page: 1,
							from: null,
							last_page: 1,
							links: [],
							path: null,
							per_page: 6,
							to: null,
							total: 0
						}
					}
				})
			);
		}
		await page.goto('/projects');
		await expect(invite(page)).toContainText('Dapatkan 1 database 256 MB');
		return calls;
	}

	test('leads to the form with the address filled in, and one click there sends the code', async ({
		page
	}) => {
		const calls = await openProjects(page);
		await invite(page).getByRole('link', { name: 'Buka verifikasi' }).press('Enter');

		await expect(page).toHaveURL('/settings?tab=campus');
		await expect(page.getByLabel('Email kampus')).toHaveValue(CAMPUS_EMAIL);
		expect(calls.filter((call) => call.method !== 'GET')).toEqual([]);

		await page.getByRole('button', { name: 'Kirim kode' }).click();
		await expect(page.getByLabel('Kode verifikasi')).toBeFocused();
		expect(calls.filter((call) => call.method !== 'GET')).toEqual([
			{ method: 'POST', path: 'institution-verification', body: { email: CAMPUS_EMAIL } }
		]);

		// A code is waiting now, so there is nothing left to invite to.
		await page.getByRole('link', { name: 'Proyek', exact: true }).first().click();
		await expect(page.getByRole('region', { name: 'Daftar proyek' })).toBeVisible();
		await expect(invite(page)).toHaveCount(0);
	});

	test('is gone after the server refused a code because the quota is full', async ({ page }) => {
		let full = false;
		await openProjects(page, {
			request: () => {
				full = true;
				return capturedCampus('request-full');
			}
		});
		// Once full, the API offers nothing.
		await page.route(/\/api\/v1\/auth\/institution-verification$/, (route) =>
			full && route.request().method() === 'GET'
				? route.fulfill({ json: capturedCampus('status-offer-null').body })
				: route.fallback()
		);
		await invite(page).getByRole('link', { name: 'Buka verifikasi' }).click();
		await page.getByRole('button', { name: 'Kirim kode' }).click();
		await expect(page.getByTestId('campus-error')).toContainText('sedang penuh');
		await expect(page.getByLabel('Email kampus')).toHaveValue(CAMPUS_EMAIL);

		const reread = page.waitForResponse(/institution-verification$/);
		await page.getByRole('link', { name: 'Proyek', exact: true }).first().click();
		await reread;
		await expect(page.getByRole('region', { name: 'Daftar proyek' })).toBeVisible();
		await expect(invite(page)).toHaveCount(0);
	});

	test('stays dismissed after a reload', async ({ page }) => {
		await openProjects(page);
		await invite(page).getByRole('button', { name: 'Jangan tampilkan lagi' }).click();
		await expect(invite(page)).toHaveCount(0);
		await expect(page.locator('#main-content')).toBeFocused();

		await page.reload();
		await expect(page.getByRole('link', { name: 'Buat proyek' })).toBeVisible();
		await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
		await expect(invite(page)).toHaveCount(0);
	});

	test('stays put while a search finds nothing', async ({ page }) => {
		await openProjects(page);
		// "Any project at all?" is asked only now, and is still unanswered here.
		let asked = false;
		await page.route(/\/api\/v1\/app\/projects\?.*per_page=1(&|$)/, () => {
			asked = true;
		});
		await page.route(/\/api\/v1\/app\/projects\?.*search=/, (route) =>
			route.fulfill({
				json: {
					data: [],
					links: { first: null, last: null, prev: null, next: null },
					meta: {
						current_page: 1,
						from: null,
						last_page: 1,
						links: [],
						path: null,
						per_page: 6,
						to: null,
						total: 0
					}
				}
			})
		);
		await page.getByPlaceholder('Cari proyek').fill('tidak-ada');
		await expect.poll(() => asked).toBe(true);
		await expect(page.getByText('toko-kopi-web')).toHaveCount(0);
		await expect(invite(page)).toBeVisible();
	});

	for (const width of [320, 1280]) {
		for (const firstRun of [true, false]) {
			const name = firstRun ? 'first-run' : 'list';
			test(`${name} holds the UI floor at ${width} px`, async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await openProjects(page, { firstRun });
				const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
				expect.soft(audit.overflow).toEqual([]);
				expect.soft(audit.contrast).toEqual([]);
				expect.soft(audit.targets).toEqual([]);
				expect.soft(audit.primaryTargets).toEqual([]);

				if (!SCREENSHOT_DIR) return;
				await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${width}-viewport.png` });
				// The page scrolls inside <main>, so the window grows to it for all of it.
				const height = await page.evaluate(() =>
					Math.max(...Array.from(document.querySelectorAll('*'), (el) => el.scrollHeight))
				);
				await page.setViewportSize({ width, height });
				await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${width}.png` });
				await invite(page).getByRole('link', { name: 'Buka verifikasi' }).click();
				await expect(page).toHaveURL('/settings?tab=campus');
				await expect(page.getByRole('textbox', { name: 'Email kampus' })).toHaveValue(CAMPUS_EMAIL);
				await page.screenshot({ path: `${SCREENSHOT_DIR}/form-${width}.png` });
			});
		}
	}
});

test.describe('campus verification for admins', () => {
	test('the menu and pages exist only with the flag on, and ask nothing otherwise', async ({
		page
	}) => {
		const calls = await mockAdminCampusApi(page, { enabled: false });
		await page.goto('/admin/institution-verifications');
		await expect(page.getByText('Verifikasi kampus tidak aktif di server ini')).toBeVisible();
		await expect(
			page
				.getByRole('navigation', { name: 'Navigasi admin' })
				.getByRole('link', { name: 'Verifikasi kampus' })
		).toHaveCount(0);
		expect(calls.filter((call) => call.path.startsWith('institution-'))).toEqual([]);
	});

	test('lists claims with filters, revokes one, and allows a revoked address again', async ({
		page
	}) => {
		const calls = await mockAdminCampusApi(page);
		await page.goto('/admin/institution-verifications');
		const nav = page.getByRole('navigation', { name: 'Navigasi admin' });
		await expect(nav.getByRole('link', { name: 'Verifikasi kampus' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		const rows = page.getByTestId('admin-campus-claim');
		await expect(rows).toHaveCount(5);

		await page.getByLabel('Status').selectOption('verified');
		await expect(page).toHaveURL(/status=verified/);
		await expect.poll(() => calls.at(-1)?.search.get('status')).toBe('verified');
		await page.getByLabel('Tinjauan').selectOption('1');
		await expect(page).toHaveURL(/stale=1/);
		await expect.poll(() => calls.at(-1)?.search.get('stale')).toBe('1');

		await page.getByRole('button', { name: 'Cabut verifikasi Rani Putri (@rani-putri)' }).click();
		const revoke = page.getByRole('dialog', { name: 'Cabut verifikasi kampus?' });
		await expect(revoke).toContainText('tanpa masa tenggang');
		await revoke.getByLabel('Alasan').fill('Akun dipakai bergantian');
		await revoke.getByRole('button', { name: 'Cabut' }).click();
		await expect(revoke).toBeHidden();
		const revokeCall = calls.find((call) => call.path.endsWith('/revoke'));
		expect(revokeCall).toMatchObject({
			method: 'POST',
			body: { reason: 'Akun dipakai bergantian' }
		});

		await page
			.getByRole('button', { name: 'Izinkan klaim ulang Eko Wibowo (@eko-wibowo)' })
			.click();
		const allow = page.getByRole('dialog', { name: 'Izinkan klaim ulang?' });
		await allow.getByLabel('Alasan').fill('Sudah dijelaskan pemiliknya');
		await allow.getByRole('button', { name: 'Izinkan klaim ulang' }).click();
		await expect(allow).toBeHidden();
		expect(calls.find((call) => call.path.endsWith('/allow-reclaim'))).toMatchObject({
			body: { reason: 'Sudah dijelaskan pemiliknya' }
		});
	});

	test('a claim that ended meanwhile says so in the dialog', async ({ page }) => {
		await mockAdminCampusApi(page, {
			override: (call) =>
				call.path.endsWith('/revoke')
					? capturedCampus('admin-verification-revoke-ended')
					: undefined
		});
		await page.goto('/admin/institution-verifications');
		await page.getByRole('button', { name: 'Cabut verifikasi Rani Putri (@rani-putri)' }).click();
		const revoke = page.getByRole('dialog', { name: 'Cabut verifikasi kampus?' });
		await revoke.getByLabel('Alasan').fill('Coba lagi');
		await revoke.getByRole('button', { name: 'Cabut' }).click();
		await expect(revoke.getByRole('alert')).toContainText('Klaim ini sudah berakhir');
	});

	test('names and blocks institution domains', async ({ page }) => {
		const calls = await mockAdminCampusApi(page);
		await page.goto('/admin/institution-domains');
		await expect(page.getByTestId('admin-institution-domain')).toHaveCount(3);
		await expect(
			page.getByTestId('campus-admin-sections').getByRole('link', { name: 'Domain institusi' })
		).toHaveAttribute('aria-current', 'page');

		await page.getByRole('button', { name: 'Tambah domain' }).click();
		const add = page.getByRole('dialog', { name: 'Tambah domain institusi' });
		await add.getByRole('button', { name: 'Simpan' }).click();
		await expect(add.getByText('Isi domain dulu.').first()).toBeVisible();
		await add.getByLabel('Domain', { exact: true }).fill('unsoed.ac.id');
		await add.getByLabel('Nama institusi (opsional)').fill('Universitas Jenderal Soedirman');
		await add.getByLabel('Alasan').fill('Nama resmi kampus');
		await add.getByRole('button', { name: 'Simpan' }).click();
		await expect(add).toBeHidden();
		expect(calls.find((call) => call.method === 'POST')).toMatchObject({
			path: 'institution-domains',
			body: {
				domain: 'unsoed.ac.id',
				name: 'Universitas Jenderal Soedirman',
				blocked: false,
				blocked_reason: null,
				reason: 'Nama resmi kampus'
			}
		});

		await page.getByRole('button', { name: 'Blokir uinsaizu.ac.id' }).click();
		const block = page.getByRole('dialog', { name: 'Blokir domain ini?' });
		await block.getByLabel('Alasan blokir (opsional)').fill('Pendaftaran massal');
		await block.getByLabel('Alasan (wajib)').fill('Penyalahgunaan');
		await block.getByRole('button', { name: 'Blokir' }).click();
		await expect(block).toBeHidden();
		expect(calls.find((call) => call.method === 'PATCH')).toMatchObject({
			body: { blocked: true, blocked_reason: 'Pendaftaran massal', reason: 'Penyalahgunaan' }
		});
	});

	test('the user detail shows the claim and links to the account’s claims', async ({ page }) => {
		await mockAdminCampusApi(page);
		await page.goto(`/admin/users/${CAMPUS_USER_ID}`);
		const section = page.getByRole('region', { name: 'Verifikasi kampus' });
		await expect(section).toContainText('Terverifikasi');
		await expect(section).toContainText('rani.putri@mhs.uinsaizu.ac.id');
		await expect(page.getByRole('link', { name: 'Lihat klaim kampus' })).toHaveAttribute(
			'href',
			`/admin/institution-verifications?user_id=${CAMPUS_USER_ID}`
		);
	});

	test('the campus profile shows its null fields as following the default and cannot be deleted', async ({
		page
	}) => {
		const calls = await mockAdminCampusApi(page);
		await page.goto('/admin/limit-profiles');
		const row = page.getByRole('row', { name: /Kampus terverifikasi/ });
		await expect(row.getByText('Otomatis')).toBeVisible();
		await expect(row.getByText('Ikut default')).toHaveCount(5);
		await expect(row.getByRole('button', { name: /^Hapus/ })).toHaveCount(0);

		await page.goto(`/admin/limit-profiles/${CAMPUS_PROFILE_ID}`);
		await expect(
			page.getByText('Dipasang otomatis untuk email kampus terverifikasi')
		).toBeVisible();
		const projects = page.getByLabel(/^Proyek/);
		await expect(projects).toHaveValue('');
		await expect(projects).toHaveAttribute('placeholder', 'Ikut default');
		await page.getByLabel('Alasan').fill('Tugas akhir butuh lebih');
		await page.getByRole('button', { name: 'Simpan perubahan' }).click();
		await expect(page).toHaveURL('/admin/limit-profiles');
		const patch = calls.find((call) => call.method === 'PATCH');
		expect(patch?.body).not.toHaveProperty('max_projects');
		expect(patch?.body).toMatchObject({ max_databases: 1, reason: 'Tugas akhir butuh lebih' });
	});
});
