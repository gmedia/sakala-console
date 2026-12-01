import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LEARN_NOW, LEARN_PAGES, joinUrlOf, switcher } from './fixtures/learn-pages';
import {
	ENDED_TOKEN,
	HOST,
	JOINED_CLASSROOM_ID,
	REPLACED_TOKEN,
	SEAT,
	STAFF_SEAT,
	STALE_TOKEN,
	TOKEN,
	capturedLearn,
	classroom,
	mockStudentApi,
	mockTeacherApi
} from './fixtures/learn';

/*
 * Sakala Learn (ADR-026): the teacher's classes and class link, and a participant joining through
 * the link, against sakala-api's captured responses (tests/fixtures/learn). The roster, CSV
 * imports, and staff are in learn-roster.spec.ts.
 */

test.beforeEach(async ({ page }) => {
	await page.clock.setFixedTime(LEARN_NOW);
});

const nav = (page: Page) => page.getByRole('link', { name: 'Kelas', exact: true }).first();

test.describe('the teacher', () => {
	test('sees no Kelas menu and asks nothing while the server has Learn off', async ({ page }) => {
		const { calls } = await mockTeacherApi(page, { enabled: false });
		await page.goto('/projects');
		await expect(page.getByRole('link', { name: 'Database', exact: true }).first()).toBeVisible();
		await expect(nav(page)).toHaveCount(0);

		await page.goto('/kelas');
		await expect(page.getByText('Kelas belum tersedia')).toBeVisible();
		expect(calls).toEqual([]);
	});

	test('does not get the menu in a team that was not opened for classes', async ({ page }) => {
		await mockTeacherApi(page, { maxClassrooms: 0 });
		await page.goto('/projects');
		await expect(page.getByRole('link', { name: 'Database', exact: true }).first()).toBeVisible();
		await expect(nav(page)).toHaveCount(0);
	});

	test('creates a class, makes its link, copies it again, replaces it, and revokes it', async ({
		page,
		context
	}) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		const { calls } = await mockTeacherApi(page);
		await page.goto('/projects');
		await nav(page).click();

		await expect(page).toHaveURL('/kelas');
		await expect(page.getByText('Belum ada kelas')).toBeVisible();
		await page.getByTestId('create-classroom').click();

		await expect(page).toHaveURL('/kelas/baru');
		// Checked here first: nothing reaches the API until the form holds.
		await page.getByTestId('submit-create-classroom').click();
		await expect(page.getByLabel('Nama kelas')).toBeFocused();
		await expect(page.getByLabel('Nama kelas')).toHaveAccessibleDescription(
			'Isi nama kelas, misalnya Pemrograman Web A.'
		);
		await expect(page.getByText('Pilih tanggal kelas selesai.')).toBeVisible();
		expect(calls.filter((call) => call.method === 'POST')).toEqual([]);

		await page.getByLabel('Nama kelas').fill('Pemrograman Web A');
		await page.getByLabel('Tanggal selesai').fill('2027-02-12');
		await expect(page.getByLabel('Masa arsip (hari)')).toHaveValue('30');
		await page.getByLabel('Minta NIM saat bergabung').check();
		await page.getByTestId('submit-create-classroom').click();

		await expect(page).toHaveURL(/\/kelas\/[0-9a-f-]{36}$/);
		const created = calls.find((call) => call.method === 'POST');
		expect(created?.path).toBe(`app/workspaces/${HOST.id}/classrooms`);
		expect(created?.body).toMatchObject({
			name: 'Pemrograman Web A',
			archive_days: 30,
			asks_student_number: true
		});
		expect(new Date(String((created?.body as { ends_at: string }).ends_at)).getDate()).toBe(12);

		const facts = page.getByTestId('classroom-facts');
		await expect(facts).toContainText('Aktif');
		await expect(facts).toContainText('NIM diminta');
		await expect(page.getByTestId('seat-usage')).toContainText('Tempat 0 dari 10');
		const steps = page.getByTestId('panel-next-steps');
		await expect(steps).toContainText('Buat tautan kelas');
		await expect(steps).toContainText('Unggah CSV peserta');

		// The step leads to the link card, which lives with the roster.
		await steps.getByRole('link', { name: 'Buat tautan kelas' }).click();
		await expect(page).toHaveURL(/\/kelas\/[0-9a-f-]{36}\/peserta#tautan-kelas$/);
		await expect(
			page.getByTestId('classroom-tabs').getByRole('link', { name: 'Peserta' })
		).toHaveAttribute('aria-current', 'page');
		await page.getByTestId('create-join-link').click();
		const url = page.getByTestId('join-link-url');
		await expect(url).toHaveValue(new RegExp(`${joinUrlOf(TOKEN)}$`));
		await expect(page.getByTestId('join-link-expiry')).toHaveText(
			'Berlaku sampai 14 Desember 2026'
		);

		// Read again from the API after a reload, then copied.
		await page.reload();
		await expect(url).toHaveValue(new RegExp(`${joinUrlOf(TOKEN)}$`));
		expect(calls.some((call) => call.method === 'GET' && call.path.endsWith('/join-link'))).toBe(
			true
		);
		await page.getByTestId('copy-join-link').click();
		expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
			new RegExp(`${joinUrlOf(TOKEN)}$`)
		);

		await page.getByTestId('replace-join-link').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Ganti tautan' }).click();
		await expect(url).toHaveValue(new RegExp(`${joinUrlOf(REPLACED_TOKEN)}$`));

		await page.getByTestId('revoke-join-link').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Cabut tautan' }).click();
		await expect(page.getByTestId('join-link-none')).toBeVisible();
		await expect(page.getByTestId('create-join-link')).toBeVisible();
	});

	test('lists the classes with the quota, and stops offering a new one when it is full', async ({
		page
	}) => {
		await mockTeacherApi(page, {
			classrooms: [
				classroom({ id: '01a22bcb-0000-7000-8000-000000000001', name: 'Basis Data B' }),
				classroom({
					id: '01a22bcb-0000-7000-8000-000000000002',
					participants_count: 10,
					join_link_expires_at: '2026-12-14T03:00:00+00:00'
				})
			]
		});
		await page.goto('/kelas');
		await expect(page.getByTestId('classroom-row')).toHaveCount(2);
		await expect(page.getByTestId('classroom-quota')).toHaveText('Kelas 2 dari 2');
		await expect(page.getByTestId('create-classroom')).toHaveCount(0);
		await expect(page.getByTestId('classroom-quota-reached')).toBeVisible();
		await expect(page.getByTestId('classroom-row').first()).toContainText('Peserta 10 dari 10');
	});

	test('deletes an empty class, and says why one with participants stays', async ({ page }) => {
		const empty = classroom({ id: '01a22bcb-0000-7000-8000-000000000001' });
		const busy = classroom({
			id: '01a22bcb-0000-7000-8000-000000000002',
			name: 'Basis Data B',
			participants_count: 1
		});
		await mockTeacherApi(page, { classrooms: [empty, busy] });

		await page.goto(`/kelas/${busy.id}/pengaturan`);
		await expect(page.getByTestId('delete-classroom')).toBeDisabled();
		await expect(page.getByTestId('delete-classroom')).toHaveAccessibleDescription(
			'Kelas ini masih punya 1 peserta aktif, jadi belum bisa dihapus. Hanya kelas tanpa peserta yang bisa dihapus.'
		);

		await page.goto(`/kelas/${empty.id}/pengaturan`);
		await page.getByTestId('delete-classroom').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Hapus kelas' }).click();
		await expect(page).toHaveURL('/kelas');
		await expect(page.getByTestId('classroom-row')).toHaveCount(1);
	});

	test('explains CLASSROOM_NOT_EMPTY when a participant joined after the page loaded', async ({
		page
	}) => {
		const stale = classroom({ id: '01a22bcb-0000-7000-8000-000000000001' });
		await mockTeacherApi(page, { classrooms: [stale] });
		await page.route(`**/api/v1/app/classrooms/${stale.id}`, async (route) => {
			if (route.request().method() !== 'DELETE') return route.fallback();
			const { status, body } = capturedLearn('classroom-delete-not-empty');
			return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
		});

		await page.goto(`/kelas/${stale.id}/pengaturan`);
		await page.getByTestId('delete-classroom').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Hapus kelas' }).click();
		await expect(page.getByTestId('delete-classroom-dialog').getByRole('alert')).toHaveText(
			'Kelas ini masih punya 1 peserta aktif, jadi belum bisa dihapus. Hanya kelas tanpa peserta yang bisa dihapus.'
		);
	});

	test('a mentor reads the class without the link or deleting', async ({ page }) => {
		const mentored = classroom({
			id: '01a22bcb-0000-7000-8000-000000000001',
			role: 'mentor',
			join_link_expires_at: '2026-12-14T03:00:00+00:00'
		});
		const { calls } = await mockTeacherApi(page, { classrooms: [mentored] });
		await page.goto(`/kelas/${mentored.id}`);
		await expect(page.getByTestId('classroom-facts')).toContainText('Mentor');
		await expect(page.getByTestId('panel-next-steps')).toHaveCount(0);

		await page.goto(`/kelas/${mentored.id}/peserta`);
		await expect(page.getByTestId('join-link-staff-note')).toHaveText(
			'Berlaku sampai 14 Desember 2026. Hanya pengajar yang bisa menyalinnya.'
		);
		await expect(page.getByTestId('import-roster')).toHaveCount(0);

		await page.goto(`/kelas/${mentored.id}/pengaturan`);
		await expect(page.getByTestId('staff-card')).toBeVisible();
		await expect(page.getByTestId('classroom-danger-zone')).toHaveCount(0);
		expect(calls.some((call) => call.path.endsWith('/join-link'))).toBe(false);
	});

	test('opens a class seat read-only from the Kelas page; the switcher keeps such seats out', async ({
		page
	}) => {
		await mockTeacherApi(page, { classrooms: [classroom({ participants_count: 1 })] });
		await page.goto('/kelas');

		await switcher(page).click();
		await expect(
			page.getByRole('menuitemradio', { name: new RegExp(STAFF_SEAT.name) })
		).toHaveCount(0);
		await page.keyboard.press('Escape');

		const seats = page.getByTestId('staff-seats');
		await expect(seats).toContainText(STAFF_SEAT.name);
		await seats.getByRole('button', { name: `Buka ${STAFF_SEAT.name}` }).click();

		await expect(page).toHaveURL('/projects');
		await expect(switcher(page)).toContainText(STAFF_SEAT.name);
		await expect(switcher(page)).toContainText('Ruang kelas · Pengamat');
		await expect(page.getByTestId('class-seat-badge')).toContainText('Kelas');
		await expect(page.getByTestId('class-seat-badge')).toContainText('Pemrograman Web A');
	});

	test('cannot delete the host team while it holds classes', async ({ page }) => {
		await mockTeacherApi(page, {
			classrooms: [
				classroom({ id: '01a22bcb-0000-7000-8000-000000000001' }),
				classroom({ id: '01a22bcb-0000-7000-8000-000000000002' })
			]
		});
		await page.goto(`/workspaces/${HOST.id}`);
		await expect(page.getByTestId('delete-blocked')).toHaveText(
			'Workspace ini masih punya 2 kelas. Hapus kelasnya dulu lewat menu Kelas, lalu hapus workspace-nya.'
		);
	});
});

test.describe('the class link', () => {
	test('is served with Referrer-Policy: no-referrer and the matching meta tag', async ({
		page
	}) => {
		await mockStudentApi(page);
		const response = await page.goto(joinUrlOf(TOKEN));
		expect(response?.headers()['referrer-policy']).toBe('no-referrer');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pemrograman Web A');
		await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');

		// Pages without a token keep the default.
		const other = await page.goto('/login');
		expect(other?.headers()['referrer-policy']).not.toBe('no-referrer');
	});

	test('shows the class without a session, then joins after signing in and opens the seat', async ({
		page
	}) => {
		const student = await mockStudentApi(page);
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));

		await page.goto(joinUrlOf(TOKEN));
		const facts = page.getByTestId('join-facts');
		await expect(facts).toContainText('Lab Pemrograman Web');
		await expect(facts).toContainText('Rani Wulandari');
		await expect(facts).toContainText('14 Desember 2026');
		await expect(facts).toContainText('Diminta saat bergabung');
		// Opening the link never joins.
		expect(student.calls.map((call) => call.method)).toEqual(['GET']);
		expect(student.calls[0]).toMatchObject({
			path: `public/classroom-invites/${TOKEN}`,
			referer: null
		});

		await page.getByRole('button', { name: 'Masuk untuk bergabung' }).click();
		// The token waits in this tab, not in the sign-in address.
		await expect(page).toHaveURL('/login?returnTo=%2Fkelas%2Fgabung');
		await page.getByLabel('Email').fill('dewi@kampus.test');
		await page.getByLabel('Kata sandi', { exact: true }).fill('kata-sandi-dewi');
		await page.getByRole('button', { name: 'Masuk', exact: true }).click();

		await expect(page).toHaveURL(joinUrlOf(TOKEN));
		await expect(page.getByText('Masuk sebagai Dewi Anggraini.')).toBeVisible();

		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page.getByLabel('NIM')).toBeFocused();
		await expect(page.getByLabel('NIM')).toHaveAccessibleDescription(
			'Isi NIM kamu. Kelas ini memintanya.'
		);
		await page.getByLabel('NIM').fill('22/07');
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page.getByLabel('NIM')).toHaveAccessibleDescription(/hanya berisi huruf, angka/);
		expect(student.calls.filter((call) => call.method === 'POST')).toEqual([]);

		await page.getByLabel('NIM').fill(' 2207411001 ');
		await page.getByRole('button', { name: 'Gabung' }).click();

		// Joining opens the class page, where the assignments are (slice C3).
		await expect(page).toHaveURL(`/kelas/${JOINED_CLASSROOM_ID}`);
		await expect(page.getByTestId('participant-classroom-title')).toHaveText('Pemrograman Web A');
		const accept = student.calls.find((call) => call.method === 'POST');
		expect(accept).toMatchObject({
			path: `app/classroom-invites/${TOKEN}/accept`,
			body: { student_number: '2207411001' },
			referer: null
		});
		await expect(switcher(page)).toContainText(SEAT.name);
		await expect(switcher(page)).toContainText('Ruang kelas');
		// On its own class page the title names the class once; the seat badge is for other pages.
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Pemrograman Web A');
		await expect(page.getByTestId('class-seat-badge')).toHaveCount(0);

		// Only this Console and the API: no third party ever sees the page.
		const origins = new Set(requests.map((url) => new URL(url).origin));
		const api = new URL(process.env.PUBLIC_API_URL ?? 'http://api.sakala.localhost:8000').origin;
		for (const origin of origins) expect([new URL(page.url()).origin, api]).toContain(origin);
		// The token never leaves through a Referer, from the page or after it.
		expect(student.calls.every((call) => call.referer === null)).toBe(true);
	});

	test('the class seat hides every way to manage it and keeps the class limits', async ({
		page
	}) => {
		await mockStudentApi(page, { signedIn: true, joined: true });
		await page.addInitScript(
			([key, id]) => localStorage.setItem(key, id),
			['sakala.active-workspace.2', SEAT.id]
		);
		await page.goto('/projects');
		await expect(switcher(page)).toContainText(SEAT.name);

		await switcher(page).click();
		const seatGroup = page.getByTestId('class-seat-group');
		await expect(seatGroup).toContainText('Kelas');
		await expect(seatGroup).toContainText(SEAT.name);
		await expect(page.getByRole('menuitem', { name: 'Kelola workspace' })).toHaveCount(0);
		await page.getByRole('menuitem', { name: 'Anggota ruang kelas' }).click();

		await expect(page).toHaveURL(`/workspaces/${SEAT.id}`);
		await expect(page.getByTestId('seat-managed-note')).toBeVisible();
		await expect(page.getByTestId('member-row')).toHaveCount(2);
		await expect(page.getByTestId('edit-workspace-name')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Undang anggota' })).toHaveCount(0);
		await expect(page.getByTestId('workspace-danger-zone')).toHaveCount(0);
		await expect(page.getByTestId('workspace-quotas')).toContainText('2');
		await expect(page.getByTestId('limit-profile')).toContainText('Ruang peserta pilot');
	});

	test.describe('refusals', () => {
		test('a wrong, replaced, or expired link', async ({ page }) => {
			await mockStudentApi(page);
			await page.goto(joinUrlOf(STALE_TOKEN));
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(
				'Tautan kelas tidak berlaku'
			);
			await expect(page.getByTestId('join-problem')).toContainText('Minta yang terbaru');
		});

		test('a finished class', async ({ page }) => {
			await mockStudentApi(page);
			await page.goto(joinUrlOf(ENDED_TOKEN));
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kelas sudah selesai');
		});

		test('Learn switched off reads as a link that does not work', async ({ page }) => {
			await mockStudentApi(page, { enabled: false });
			await page.goto(joinUrlOf(TOKEN));
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(
				'Tautan kelas tidak berlaku'
			);
		});

		for (const [refuse, title, detail] of [
			['accept-full', 'Kelas sudah penuh', 'sudah punya 1 peserta'],
			['accept-unverified', 'Verifikasi email dulu', 'email akun yang sudah diverifikasi'],
			['accept-archived', 'Kelas sudah selesai', 'tidak bisa menerima peserta baru']
		] as const) {
			test(`${refuse} says so next to the button`, async ({ page }) => {
				await mockStudentApi(page, { signedIn: true, refuse, invite: 'invite-no-nim' });
				await page.goto(joinUrlOf(TOKEN));
				await page.getByRole('button', { name: 'Gabung' }).click();
				const alert = page.getByTestId('join-error');
				await expect(alert).toContainText(title);
				await expect(alert).toContainText(detail);
				await expect(page).toHaveURL(joinUrlOf(TOKEN));
			});
		}

		test('already joined opens the seat the account holds', async ({ page }) => {
			await mockStudentApi(page, { signedIn: true, joined: true, invite: 'invite-no-nim' });
			await page.goto(joinUrlOf(TOKEN));
			await page.getByRole('button', { name: 'Gabung' }).click();
			await expect(page.getByTestId('join-error')).toContainText('Kamu sudah bergabung');
			await page.getByTestId('open-joined-seat').click();
			// CLASSROOM_ALREADY_JOINED names the class since sakala-api #236.
			await expect(page).toHaveURL(`/kelas/${JOINED_CLASSROOM_ID}`);
			await expect(switcher(page)).toContainText(SEAT.name);
		});
	});
});

/**
 * Screenshots for the pull request, with the rendered HTML of each, written only when
 * LEARN_SCREENSHOTS names a folder, so CI does not keep files nobody reads.
 */
const SHOTS = process.env.LEARN_SCREENSHOTS;

test.describe('Learn screenshots', () => {
	test.skip(!SHOTS, 'Only when LEARN_SCREENSHOTS names a folder.');

	for (const [name, open] of Object.entries(LEARN_PAGES)) {
		for (const width of [1440, 320]) {
			test(`${name} at ${width} px`, async ({ page }) => {
				mkdirSync(SHOTS!, { recursive: true });
				await page.setViewportSize({ width, height: 900 });
				await open(page);
				await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
				// The shell scrolls inside <main>, so the window grows to the page's height instead.
				const height = await page.evaluate(() =>
					Math.max(
						document.documentElement.scrollHeight,
						(document.querySelector('main')?.scrollHeight ?? 0) + 120
					)
				);
				await page.setViewportSize({ width, height: Math.min(Math.max(height, 900), 6000) });
				await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
				// The rendered page too, for a static accessibility audit of what the screenshot shows.
				mkdirSync(`${SHOTS}/html`, { recursive: true });
				writeFileSync(`${SHOTS}/html/${name}-${width}.html`, await page.content());
				if (name === 'ruang-peserta' && width === 1440) {
					await switcher(page).click();
					await page.screenshot({ path: `${SHOTS}/${name}-switcher-${width}.png` });
				}
			});
		}
	}
});
