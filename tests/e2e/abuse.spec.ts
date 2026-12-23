import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
	APPEAL_PROJECT_URL,
	capturedAbuse,
	mockAbuseAdminApi,
	mockAppealApi,
	REPORTER,
	reportId
} from './fixtures/abuse';
import { mockAdminApi } from './fixtures/admin';
import { auditDom } from './fixtures/dom-audit';

const reportUrl = (name: string) => `/admin/abuse/${reportId(name)}`;

async function settled(page: Page) {
	await expect(page.locator('main')).toHaveCount(1);
	await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
}

/** Set ABUSE_SCREENSHOTS to a directory to keep a picture of every audited state. */
async function shoot(page: Page, name: string) {
	const directory = process.env.ABUSE_SCREENSHOTS;
	if (!directory) return;
	await mkdir(directory, { recursive: true });
	// The admin shell scrolls inside itself, so a tall window shows the whole page.
	const size = page.viewportSize()!;
	const height = await page.evaluate(() =>
		Math.max(...[...document.querySelectorAll('main')].map((main) => main.scrollHeight + 80), 640)
	);
	await page.setViewportSize({ width: size.width, height: Math.min(height, 6000) });
	await page.screenshot({ path: `${directory}/${name}-${size.width}.png`, animations: 'disabled' });
	await page.setViewportSize(size);
}

test.describe('the queue', () => {
	test('opens on what is open, and leads to a report without showing its address in the URL', async ({
		page
	}) => {
		const calls = await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse');
		await expect(page.getByTestId('abuse-report').first()).toBeVisible();
		const list = calls.find((call) => call.path === 'abuse-reports')!;
		expect(Object.fromEntries(list.search)).toEqual({ open: '1', page: '1', per_page: '25' });
		await expect(
			page.getByRole('link', { name: 'Laporan penyalahgunaan' }).first()
		).toHaveAttribute('aria-current', 'page');

		await page.getByRole('link', { name: 'Phishing LP-7KQ2M9XWTB' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Laporan LP-7KQ2M9XWTB');
		await expect(page).toHaveTitle(/^Laporan LP-7KQ2M9XWTB/);
		expect(page.url()).not.toContain('bank-masuk');
	});

	test('filters go to the API and the URL, and an email address goes to neither', async ({
		page
	}) => {
		const calls = await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse');
		await page.getByLabel('Status').selectOption('closed');
		await expect.poll(() => calls.at(-1)?.search.get('open')).toBe('0');
		await page.getByLabel('Proyek').selectOption('0');
		await expect.poll(() => calls.at(-1)?.search.get('matched')).toBe('0');

		const before = calls.length;
		await page.getByLabel('Cari nomor laporan atau host').fill(REPORTER.email);
		await expect(page.getByText('Nama dan email pelapor tidak bisa dicari')).toBeVisible();
		expect(page.url()).not.toContain('rani');
		expect(calls.slice(before).filter((call) => call.search.has('search'))).toEqual([]);

		await page.getByLabel('Cari nomor laporan atau host').fill('LP-7KQ');
		await expect.poll(() => calls.at(-1)?.search.get('search')).toBe('LP-7KQ');
		await page.getByRole('button', { name: 'Hapus filter' }).click();
		await expect(page).toHaveURL(/\/admin\/abuse$/);
	});

	test('an email address in the address bar is not searched for either', async ({ page }) => {
		const calls = await mockAbuseAdminApi(page);
		await page.goto(`/admin/abuse?search=${REPORTER.email}`);
		await expect(page.getByTestId('abuse-report').first()).toBeVisible();
		expect(calls.filter((call) => call.search.has('search'))).toEqual([]);
	});

	test('says nothing is open, and shows nothing at all while the server has it off', async ({
		page
	}) => {
		await mockAbuseAdminApi(page, { list: 'list-empty' });
		await page.goto('/admin/abuse');
		await expect(page.getByText('Tidak ada laporan terbuka')).toBeVisible();

		const calls = await mockAbuseAdminApi(page, { enabled: false });
		await page.goto('/admin/abuse');
		await expect(page.getByText('Laporan penyalahgunaan tidak aktif')).toBeVisible();
		await expect(page.getByRole('link', { name: 'Laporan penyalahgunaan' })).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Catat laporan' })).toHaveCount(0);
		expect(calls.filter((call) => call.path.startsWith('abuse-reports'))).toEqual([]);
	});
});

test.describe('a phishing report on a phone', () => {
	test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

	test('open, look, suspend: three presses, with the action on the first screen', async ({
		page
	}) => {
		const calls = await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse');
		await page.getByRole('link', { name: 'Phishing LP-7KQ2M9XWTB' }).tap();
		const suspend = page.getByRole('button', { name: 'Tangguhkan Bank Masuk' });
		await expect(suspend).toBeInViewport({ ratio: 1 });
		await expect(page.getByTestId('reported-address')).toBeInViewport();
		await suspend.tap();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Bank Masuk (bank-masuk)');
		// The template is in place, and no keyboard has opened over the text to read.
		await expect(dialog.getByRole('textbox')).not.toBeFocused();
		await dialog.getByRole('button', { name: 'Tangguhkan' }).tap();
		await expect(page.getByRole('button', { name: 'Selesaikan laporan' })).toBeVisible();

		const sent = calls.filter((call) => call.path.endsWith('/suspend-project'));
		expect(sent).toHaveLength(1);
		const report = capturedAbuse<{
			data: { reason_template: string; report: { project: { id: string } } };
		}>('report').body.data;
		expect(sent[0].body).toEqual({
			project_id: report.report.project.id,
			reason: report.reason_template
		});
		expect(sent[0].headers['idempotency-key']).toMatch(/^[\da-f-]{36}$/);
	});
});

test.describe('an address as long as the API takes, on a phone', () => {
	test.use({ viewport: { width: 320, height: 640 } });

	test('does not push the project and its button away', async ({ page }) => {
		await mockAbuseAdminApi(page);
		const long = capturedAbuse<{ data: { report: { target_url: string } } }>('report');
		long.body.data.report.target_url = `https://bank-masuk.sakala.app/?q=${'x'.repeat(2010)}`;
		await page.route(/\/admin\/abuse-reports\/[^/?]+$/, (route) =>
			route.fulfill({ contentType: 'application/json', body: JSON.stringify(long.body) })
		);
		await page.goto(reportUrl('report'));
		await expect(page.getByText('Host: bank-masuk.sakala.app')).toBeVisible();
		const button = page.getByRole('button', { name: 'Tangguhkan Bank Masuk' });
		await expect(button).toBeVisible();
		// Within a short flick of the first screen, where it was some three screens down.
		expect((await button.boundingBox())!.y).toBeLessThan(800);
	});
});

test.describe('hostile input', () => {
	test('stays text, and the address only opens after a warning', async ({ page, context }) => {
		await mockAbuseAdminApi(page);
		const outside: string[] = [];
		await context.route(/bank-masuk\.sakala\.app|jahat\.example/, (route) => {
			outside.push(route.request().headers().referer ?? '');
			return route.fulfill({ contentType: 'text/html', body: '<title>luar</title>' });
		});
		await page.goto(reportUrl('report'));
		await expect(page.getByTestId('report-description')).toContainText('<b>bank</b>');
		expect(
			await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)
		).toBeUndefined();
		await expect(
			page.locator('a[href*="bank-masuk.sakala.app"], a[href*="jahat.example"]')
		).toHaveCount(0);
		expect(outside).toEqual([]);

		await page.getByRole('button', { name: 'Buka...' }).click();
		await expect(page.getByRole('dialog')).toContainText('Jangan masuk ke akun');
		const [popup] = await Promise.all([
			context.waitForEvent('page'),
			page.getByRole('button', { name: 'Buka di tab baru' }).click()
		]);
		await popup.waitForLoadState();
		expect(await popup.evaluate(() => window.opener)).toBeNull();
		expect(outside[0]).toBe('');
	});

	test('the reporter stays out of the title, the URL, and the console', async ({ page }) => {
		const logs: string[] = [];
		page.on('console', (message) => logs.push(message.text()));
		await mockAbuseAdminApi(page, {
			action: (name) => (name === 'notes' ? { status: 500, body: {} } : undefined)
		});
		await page.goto(reportUrl('report'));
		await expect(page.getByTestId('reporter')).toContainText(REPORTER.email);
		await page.getByLabel('Catatan admin').fill('Sudah kutanya pelapornya.');
		await page.getByRole('button', { name: 'Tambah catatan' }).click();
		await expect(page.getByRole('alert')).toContainText('Cek riwayat laporan');
		for (const text of [await page.title(), page.url(), ...logs]) {
			expect(text).not.toMatch(/rani|pelapor@/i);
		}
		const stored = await page.evaluate(() =>
			JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])
		);
		expect(stored).not.toMatch(/rani/i);
	});
});

test.describe('what a detector found', () => {
	test('is drawn, and taking it again tells the API', async ({ page }) => {
		const calls = await mockAbuseAdminApi(page, { report: 'detector-scan-severe' });
		await page.goto(reportUrl('detector-scan-severe'));
		await expect(page.getByTestId('evidence-chart').locator('canvas')).toBeVisible();
		await expect(page.getByTestId('report-timeline')).toContainText('Proyek ditangguhkan otomatis');
		await page.getByRole('button', { name: 'Ambil laporan' }).click();
		await expect.poll(() => calls.some((call) => call.path.endsWith('/triage'))).toBe(true);
	});

	test('a project it suspended opens in the admin area', async ({ page }) => {
		await mockAdminApi(page, {
			override: (call) =>
				call.path.startsWith('projects/') ? capturedAbuse('detector-project') : undefined
		});
		await page.goto('/admin/projects/p');
		await expect(page.getByRole('cell', { name: 'Otomatis', exact: true })).toBeVisible();
	});
});

test.describe('triage and recording', () => {
	test('matches a project, sending only what changed', async ({ page }) => {
		const calls = await mockAbuseAdminApi(page, { report: 'report-unmatched' });
		await page.goto(reportUrl('report-unmatched'));
		await page.getByRole('button', { name: 'Pilih proyek' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Cari proyek').fill('toko');
		await dialog.getByRole('radio').first().check();
		await dialog.getByLabel('Keparahan').selectOption('high');
		await dialog.getByRole('button', { name: 'Simpan' }).click();
		await expect(dialog).toBeHidden();
		expect(calls.find((call) => call.path.endsWith('/triage'))?.body).toEqual({
			project_id: expect.any(String),
			severity: 'high'
		});
	});

	test('records a report from email and opens it', async ({ page }) => {
		const calls = await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse/new');
		await page.getByRole('button', { name: 'Simpan laporan' }).click();
		await expect(page.getByLabel('Alamat yang dilaporkan')).toBeFocused();
		await expect(page.getByText('Pilih kategorinya.')).toBeVisible();
		expect(calls.filter((call) => call.method === 'POST')).toEqual([]);

		await page.getByLabel('Alamat yang dilaporkan').fill('bank-verifikasi.sakala.app/masuk');
		await page.getByLabel('Kategori').selectOption('phishing');
		// "Go" on a phone's keyboard searches; it does not save a half-written report.
		await page.getByLabel('Cari proyek').press('Enter');
		expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
		await page.getByLabel(/Email pelapor/).fill('budi@example.test');
		await page.getByRole('button', { name: 'Simpan laporan' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/abuse/${reportId('report-recorded')}$`));
		const sent = calls.find((call) => call.method === 'POST')!;
		expect(sent.body).toEqual({
			source: 'email',
			category: 'phishing',
			target_url: 'bank-verifikasi.sakala.app/masuk',
			reporter_email: 'budi@example.test'
		});
		expect(sent.headers['idempotency-key']).toBeTruthy();
	});

	test('asks before a half-written report is lost', async ({ page }) => {
		await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse/new');
		await page.getByLabel('Isi laporan').fill('Dari kotak abuse.');
		await page.getByRole('link', { name: 'Batal' }).click();
		await expect(page.getByRole('dialog')).toContainText('akan hilang');
		await page.getByRole('button', { name: 'Tetap di sini' }).click();
		await expect(page.getByLabel('Isi laporan')).toHaveValue('Dari kotak abuse.');
	});
});

test.describe('the project side', () => {
	const card = (page: Page) => page.getByTestId('suspension-appeal');

	for (const feature of ['off', 'unknown'] as const) {
		test(`with the feature ${feature} a suspension looks as it did`, async ({ page }) => {
			const calls = await mockAppealApi(page, { feature });
			const limits = page.waitForResponse(/\/pilot-limits/);
			await page.goto(APPEAL_PROJECT_URL);
			await limits;
			await settled(page);
			await expect(page.getByTestId('suspension-reason')).toContainText('meniru layanan lain');
			await expect(page.getByText('kirim email ke')).toBeVisible();
			await expect(card(page)).toHaveCount(0);
			expect(calls).toEqual([]);
		});
	}

	test('sends an appeal, then waits for the answer', async ({ page }) => {
		const calls = await mockAppealApi(page);
		await page.goto(APPEAL_PROJECT_URL);
		await expect(page.getByTestId('suspension-reason')).toContainText('meniru layanan lain');
		await expect(page.getByText('kirim email ke')).toHaveCount(0);
		await card(page).getByRole('button', { name: 'Ajukan banding' }).click();
		await card(page).getByLabel('Pesan ke admin').fill('Halamannya sudah kuhapus.');
		await card(page).getByRole('button', { name: 'Kirim banding' }).click();
		await expect(card(page)).toContainText('Menunggu keputusan');
		await expect(card(page).getByRole('button', { name: /Ajukan/ })).toHaveCount(0);
		expect(calls.filter((call) => call.method === 'POST')).toEqual([
			{ method: 'POST', body: { message: 'Halamannya sudah kuhapus.' } }
		]);
	});

	test('keeps a draft across the tabs of the project and asks before leaving it', async ({
		page
	}) => {
		await mockAppealApi(page);
		await page.goto(APPEAL_PROJECT_URL);
		await card(page).getByRole('button', { name: 'Ajukan banding' }).click();
		await card(page).getByLabel('Pesan ke admin').fill('Belum selesai');
		await page
			.getByRole('navigation', { name: 'Bagian proyek' })
			.getByRole('link', { name: 'Riwayat' })
			.click();
		await expect(page).toHaveURL(/\/deployments$/);
		await expect(card(page).getByLabel('Pesan ke admin')).toHaveValue('Belum selesai');
		await page.getByRole('link', { name: 'Database' }).first().click();
		await expect(page.getByRole('dialog')).toContainText('belum dikirim akan hilang');
	});

	test('shows the answer and takes another appeal after an uphold', async ({ page }) => {
		await mockAppealApi(page, { project: 'project-upheld', appeals: 'appeals-upheld' });
		await page.goto(APPEAL_PROJECT_URL);
		await expect(card(page).getByTestId('appeal-answer')).toContainText('Hapus dulu');
		await expect(card(page).getByRole('button', { name: 'Ajukan lagi' })).toBeVisible();
	});

	test('a viewer reads who can appeal, and nothing is asked for them', async ({ page }) => {
		const calls = await mockAppealApi(page, { role: 'viewer' });
		await page.goto(APPEAL_PROJECT_URL);
		await expect(page.getByText('Owner atau anggota workspace ini')).toBeVisible();
		await expect(card(page)).toHaveCount(0);
		expect(calls).toEqual([]);
	});
});

const ADMIN_STATES: Record<string, (page: Page) => Promise<void>> = {
	queue: async (page) => {
		await mockAbuseAdminApi(page, { list: 'list-all' });
		await page.goto('/admin/abuse');
		await expect(page.getByTestId('abuse-report').first()).toBeVisible();
	},
	'queue-empty': async (page) => {
		await mockAbuseAdminApi(page, { list: 'list-empty' });
		await page.goto('/admin/abuse');
		await expect(page.getByText('Tidak ada laporan terbuka')).toBeVisible();
	},
	...Object.fromEntries(
		[
			'report',
			'report-unmatched',
			'report-valkey-locked',
			'report-suspended',
			'report-resolved',
			'appeal-report',
			'appeal-report-own',
			'appeal-report-upheld',
			'detector-scan-suspect',
			'detector-scan-severe',
			'detector-fanout',
			'detector-cpu',
			'detector-appeal'
		].map((name) => [
			name,
			async (page: Page) => {
				await mockAbuseAdminApi(page, { report: name });
				await page.goto(reportUrl(name));
				await expect(page.getByRole('heading', { name: 'Riwayat' })).toBeVisible();
			}
		])
	),
	'detector-queue': async (page) => {
		await mockAbuseAdminApi(page, { list: 'detector-list' });
		await page.goto('/admin/abuse');
		await expect(page.getByText('Mendesak').first()).toBeVisible();
	},
	'detector-minutes': async (page) => {
		await mockAbuseAdminApi(page, { report: 'detector-scan-suspect' });
		await page.goto(reportUrl('detector-scan-suspect'));
		await page.getByText('Angka per menit').click();
		await expect(page.getByText('diamati 38 detik')).toBeVisible();
	},
	'detector-days': async (page) => {
		// A finding that kept coming back for three days while its report stayed open.
		await mockAbuseAdminApi(page, { report: 'detector-scan-suspect' });
		const { status, body } = capturedAbuse<{
			data: { evidence: { minutes: { ended_at: string }[] } };
		}>('detector-scan-suspect');
		const [minute] = body.data.evidence.minutes;
		const start = Date.parse('2026-12-21T01:00:00Z');
		body.data.evidence.minutes = Array.from({ length: 60 }, (_, index) => ({
			...minute,
			ended_at: new Date(start + index * 73 * 60_000).toISOString()
		}));
		const id = reportId('detector-scan-suspect');
		await page.route(new RegExp(`/admin/abuse-reports/${id}$`), (route) =>
			route.fulfill({ status, json: body })
		);
		await page.goto(reportUrl('detector-scan-suspect'));
		await expect(page.getByTestId('evidence-chart')).toContainText('21 Des');
	},
	record: async (page) => {
		await mockAbuseAdminApi(page);
		await page.goto('/admin/abuse/new');
		await page.getByRole('button', { name: 'Simpan laporan' }).click();
		await expect(page.getByText('Pilih kategorinya.')).toBeVisible();
	},
	...Object.fromEntries(
		(
			[
				['suspend', 'report', 'Tangguhkan Bank Masuk'],
				['suspend-owner', 'report', /proyek milik/],
				['duplicate', 'report', 'Tandai duplikat'],
				['lock-bucket', 'report', 'Kunci bucket unggahan'],
				['triage', 'report', 'Ubah triase'],
				['open-address', 'report', 'Buka...'],
				['uphold', 'appeal-report-own', 'Kuatkan penangguhan']
			] as const
		).map(([name, report, button]) => [
			`dialog-${name}`,
			async (page: Page) => {
				await mockAbuseAdminApi(page, { report });
				await page.goto(reportUrl(report));
				await page.getByRole('button', { name: button }).click();
				await expect(page.getByRole('dialog')).toBeVisible();
			}
		])
	),
	'dialog-owner-results': async (page) => {
		await mockAbuseAdminApi(page);
		await page.goto(reportUrl('report'));
		await page.getByRole('button', { name: /proyek milik/ }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Tangguhkan 2 proyek' }).click();
		await expect(page.getByTestId('owner-suspension-results')).toBeVisible();
	},
	'dialog-match-changed': async (page) => {
		await mockAbuseAdminApi(page, { action: () => capturedAbuse('refused-match-changed') });
		await page.goto(reportUrl('report'));
		await page.getByRole('button', { name: 'Tangguhkan Bank Masuk' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Tangguhkan' }).click();
		await expect(page.getByTestId('report-action-stale')).toBeVisible();
	}
};

const PROJECT_STATES: Record<string, (page: Page) => Promise<void>> = {
	none: (page) => mockAppealApi(page).then(() => undefined),
	writing: (page) => mockAppealApi(page).then(() => undefined),
	waiting: (page) => mockAppealApi(page, { appeals: 'appeals-open' }).then(() => undefined),
	upheld: (page) =>
		mockAppealApi(page, { project: 'project-upheld', appeals: 'appeals-upheld' }).then(
			() => undefined
		),
	viewer: (page) => mockAppealApi(page, { role: 'viewer' }).then(() => undefined),
	off: (page) => mockAppealApi(page, { feature: 'off' }).then(() => undefined)
};

test.describe('every state meets the accessibility floor', () => {
	async function audit(page: Page, at: string, width: number) {
		const result = await auditDom(page, 24, width < 768 ? 44 : 24);
		expect.soft(result.overflow, `${at}: nothing past the viewport`).toEqual([]);
		expect.soft(result.contrast, `${at}: text contrast`).toEqual([]);
		expect.soft(result.controls, `${at}: edge of inputs`).toEqual([]);
		expect.soft(result.targets, `${at}: targets of at least 24 px`).toEqual([]);
		expect.soft(result.primaryTargets, `${at}: primary actions on touch`).toEqual([]);
		expect.soft(result.h1, `${at}: exactly one h1`).toBe(1);
		expect.soft(result.main, `${at}: exactly one main`).toBe(1);
	}

	for (const width of [320, 1280] as const) {
		for (const [name, open] of Object.entries(ADMIN_STATES)) {
			test(`admin ${name} at ${width} px`, async ({ page }) => {
				await page.setViewportSize({ width, height: 800 });
				await open(page);
				await settled(page);
				await audit(page, `${name} at ${width} px`, width);
				await shoot(page, `admin-${name}`);
			});
		}
		for (const [name, open] of Object.entries(PROJECT_STATES)) {
			test(`project ${name} at ${width} px`, async ({ page }) => {
				await page.setViewportSize({ width, height: 800 });
				await open(page);
				await page.goto(APPEAL_PROJECT_URL);
				await expect(page.getByTestId('suspension-reason')).toBeVisible();
				if (name === 'writing') {
					await page.getByRole('button', { name: 'Ajukan banding' }).click();
					await page.getByRole('button', { name: 'Kirim banding' }).click();
					await expect(page.getByText('Tulis dulu kenapa')).toBeVisible();
				}
				await settled(page);
				await audit(page, `${name} at ${width} px`, width);
				await shoot(page, `project-${name}`);
			});
		}
	}
});
