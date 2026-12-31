import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import { mockEveryRoute, mockSignedOutRoutes } from './fixtures/all-routes';

/**
 * The pages behind the links in emails. Answers are captured from sakala-api
 * (tests/fixtures/email-links). With `EMAIL_LINK_SCREENSHOTS=folder` the screens are saved there.
 */
const SHOTS_DIR = process.env.EMAIL_LINK_SCREENSHOTS;
const SIGNATURE = 'ab%2fcd%2Fef';
const QUERY = `?expires=1798433894&hash=h%20h&user=7&signature=${SIGNATURE}`;
const CAMPUS_QUERY = QUERY.replace('?', '?campus=1&');

const PAGES = {
	verify: {
		path: '/verify-email',
		endpoint: '**/api/v1/public/email/verify**',
		button: 'Verifikasi email',
		done: 'Verifikasi email berhasil',
		dead: 'Tautan verifikasi tidak berlaku'
	},
	change: {
		path: '/confirm-email-change',
		endpoint: '**/api/v1/public/email/change**',
		button: 'Pakai email baru ini',
		done: 'Email berhasil diganti',
		dead: 'Tautan ganti email tidak berlaku'
	}
} as const;

const captured = (name: string) =>
	JSON.parse(
		readFileSync(new URL(`../fixtures/email-links/${name}.json`, import.meta.url), 'utf8')
	) as { status: number; body: unknown };

async function mockButton(page: Page, endpoint: string, name: string) {
	const requests: Request[] = [];
	const { status, body } = captured(name);
	await page.route(endpoint, (route) => {
		requests.push(route.request());
		return route.fulfill({ status, json: body });
	});
	return requests;
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

for (const [kind, { path, endpoint, button, done, dead }] of Object.entries(PAGES)) {
	test.describe(path, () => {
		test('changes nothing until its button is pressed', async ({ page }) => {
			await mockSignedOutRoutes(page);
			const writes: string[] = [];
			page.on('request', (request) => {
				if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`);
			});
			const requests = await mockButton(page, endpoint, kind);

			await page.goto(path + QUERY);
			await page.waitForLoadState('networkidle');
			await page.getByRole('button', { name: button }).hover();
			await page.getByRole('button', { name: button }).focus();
			await page.reload();
			await page.waitForLoadState('networkidle');

			await expect(page.getByText('Bukan kamu yang', { exact: false })).toContainText(
				'Tutup halaman ini'
			);
			expect(requests).toHaveLength(0);
			expect(writes).toEqual([]);
		});

		for (const [who, mock] of [
			['signed out', mockSignedOutRoutes],
			['signed in', mockEveryRoute]
		] as const) {
			test(`${who}, sends the query as received and shows the result`, async ({
				page,
				context
			}) => {
				await mock(page);
				await context.addCookies([
					{
						name: 'XSRF-TOKEN',
						value: 'should-not-travel',
						url: 'http://api.sakala.localhost:8000'
					}
				]);
				const requests = await mockButton(page, endpoint, kind);

				await page.goto(path + QUERY);
				await page.getByRole('button', { name: button }).dblclick();

				await expect(heading(page, done)).toBeVisible();
				expect(requests).toHaveLength(1);
				expect(requests[0].method()).toBe('POST');
				expect(new URL(requests[0].url()).search).toBe(QUERY);
				expect(requests[0].postData()).toBeNull();
				const headers = await requests[0].allHeaders();
				for (const name of ['cookie', 'x-xsrf-token', 'referer', 'content-type']) {
					expect(headers[name], name).toBeUndefined();
				}
			});
		}

		test('keeps the signed link to itself', async ({ page }) => {
			await mockSignedOutRoutes(page);
			await mockButton(page, endpoint, kind);
			const leaks: string[] = [];
			const checks: Promise<void>[] = [];
			page.on('request', (request) => {
				const url = request.url();
				const expected = request.isNavigationRequest() || url.includes('/api/v1/public/email/');
				if (url.includes(SIGNATURE) && !expected) leaks.push(`url ${url}`);
				checks.push(
					request.allHeaders().then(
						(headers) => {
							if (headers.referer?.includes('signature')) leaks.push(`referer to ${url}`);
						},
						() => undefined
					)
				);
			});
			page.on('console', (message) => {
				if (message.text().includes('signature=')) leaks.push(`console ${message.text()}`);
			});

			const response = await page.goto(path + QUERY);
			expect(response?.headers()['referrer-policy']).toBe('no-referrer');
			await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
			await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
			const entries = await page.evaluate(() => history.length);
			await page.getByRole('button', { name: button }).click();
			await expect(heading(page, done)).toBeVisible();

			// The result page replaced the entry, so the query is gone from address and history.
			expect(new URL(page.url()).search).toBe('?status=success');
			expect(await page.evaluate(() => history.length)).toBe(entries);
			const stored = await page.evaluate(() =>
				JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state])
			);
			expect(stored).not.toContain('signature');
			expect(stored).not.toContain(SIGNATURE);
			await Promise.all(checks);
			expect(leaks).toEqual([]);
		});

		test('a link that no longer works leads to a new one', async ({ page }) => {
			await mockSignedOutRoutes(page);
			await mockButton(page, endpoint, `${kind}-invalid`);
			await page.goto(path + QUERY);
			await page.getByRole('button', { name: button }).click();

			await expect(heading(page, dead)).toBeVisible();
			await expect(
				kind === 'verify'
					? page.getByRole('button', { name: 'Kirim ulang email verifikasi' })
					: page.getByRole('link', { name: 'Buka pengaturan' })
			).toBeVisible();
		});

		test('a link without its signature is refused without asking the API', async ({ page }) => {
			await mockSignedOutRoutes(page);
			const requests = await mockButton(page, endpoint, kind);
			await page.goto(`${path}?user=7`);
			await expect(heading(page, dead)).toBeVisible();
			expect(requests).toHaveLength(0);
		});

		test('can be tried again after a rate limit and without a connection', async ({ page }) => {
			await mockSignedOutRoutes(page);
			await page.goto(path + QUERY);
			await mockButton(page, endpoint, 'rate-limited');
			await page.getByRole('button', { name: button }).click();
			await expect(heading(page, 'Terlalu banyak permintaan')).toBeVisible();

			await page.route(endpoint, (route) => route.abort('connectionfailed'));
			await page.getByRole('button', { name: 'Coba lagi' }).click();
			await expect(heading(page, 'Sakala tidak bisa dihubungi')).toBeVisible();
			// The press may have been applied: nothing on the page may say otherwise.
			await expect(page.getByText(/ada yang berubah/)).toHaveCount(0);

			const requests = await mockButton(page, endpoint, kind);
			await page.getByRole('button', { name: 'Coba lagi' }).click();
			await expect(heading(page, done)).toBeVisible();
			expect(new URL(requests[0].url()).search).toBe(QUERY);
		});
	});
}

test.describe('/verify-email for a campus address', () => {
	const campusButton = (page: Page) =>
		page.getByRole('button', { name: 'Verifikasi email dan kampus' });

	test('says so next to the button, in one phone screen with it', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await mockSignedOutRoutes(page);
		await page.goto(`/verify-email${CAMPUS_QUERY}`);

		await expect(page.getByText('Tombol ini juga menyalakan verifikasi kampus')).toBeInViewport({
			ratio: 1
		});
		await expect(page.getByText('Bukan kamu yang mendaftar? Tutup halaman ini.')).toBeInViewport({
			ratio: 1
		});
		await expect(campusButton(page)).toBeInViewport({ ratio: 1 });
		await expect(campusButton(page)).toHaveAccessibleDescription(
			/workspace pribadi.*Pengaturan, tab Kampus.*Bukan kamu yang mendaftar\?/
		);
	});

	test('says nothing about a campus for any other link', async ({ page }) => {
		await mockSignedOutRoutes(page);
		await page.goto(`/verify-email${QUERY}`);
		await expect(page.getByRole('button', { name: 'Verifikasi email' })).toBeVisible();
		await expect(page.getByText(/kampus/i)).toHaveCount(0);
	});

	for (const [name, title, text] of [
		['verified', 'Email dan kampus terverifikasi', 'bisa kamu lepas kapan saja'],
		['refused', 'Email terverifikasi, kampus belum', 'minta kode verifikasi di Pengaturan']
	] as const) {
		test(`tells a ${name} campus`, async ({ page }) => {
			await mockSignedOutRoutes(page);
			await mockButton(page, PAGES.verify.endpoint, `verify-campus-${name}`);
			await page.goto(`/verify-email${CAMPUS_QUERY}`);
			await campusButton(page).click();

			await expect(heading(page, title)).toBeVisible();
			await expect(page.getByText(text)).toBeVisible();
			await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/login');
		});
	}
});

test.describe('screenshots', () => {
	test.skip(!SHOTS_DIR, 'Only when EMAIL_LINK_SCREENSHOTS names a folder.');

	for (const width of [320, 1280]) {
		for (const [name, url] of [
			['verify', `/verify-email${QUERY}`],
			['verify-campus', `/verify-email${CAMPUS_QUERY}`],
			['change', `/confirm-email-change${QUERY}`],
			['done-campus', '/email-verified?status=success&campus=verified'],
			['done-campus-refused', '/email-verified?status=success&campus=refused']
		] as const) {
			test(`${name} at ${width} px`, async ({ page }) => {
				await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
				await mockSignedOutRoutes(page);
				await page.goto(url);
				await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
				await page.screenshot({ path: `${SHOTS_DIR}/${name}-${width}.png` });
			});
		}

		test(`offline at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
			await mockSignedOutRoutes(page);
			await page.route(PAGES.verify.endpoint, (route) => route.abort('connectionfailed'));
			await page.goto(`/verify-email${CAMPUS_QUERY}`);
			await page.getByRole('button', { name: 'Verifikasi email dan kampus' }).click();
			await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();
			await page.screenshot({ path: `${SHOTS_DIR}/offline-campus-${width}.png` });
		});
	}
});
