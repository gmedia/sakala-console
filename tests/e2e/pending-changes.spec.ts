import { expect, test, type Page } from '@playwright/test';
import { auditDom } from './fixtures/dom-audit';
import {
	baseProject,
	mockProjectApi,
	NEW_DEPLOYMENT_ID,
	PROJECT_ID
} from './fixtures/project-detail';

const ENV_URL = `/projects/${PROJECT_ID}/environments`;
const BUILD_URL = `/projects/${PROJECT_ID}/settings/build`;

const vars = [
	{ id: 1, key: 'MAIL_FROM', is_secret: false, created_at: '2026-01-01T00:00:00Z' },
	{ id: 2, key: 'STRIPE_SECRET_KEY', is_secret: true, created_at: '2026-01-01T00:00:00Z' }
];

/** What sakala-api sends after a variable was added, one changed, and a database attached. */
const pendingChanges = {
	deployment_id: '01a0cd92-b2e0-7327-97a1-d688062f30fa',
	deployment_sequence: 6,
	variables: { added: ['MAIL_FROM'], changed: ['STRIPE_SECRET_KEY'], removed: [] },
	settings: ['build_command'],
	processes: { added: [], changed: [], removed: [] },
	resources: [{ type: 'database', change: 'attached' }]
};

const SUMMARY =
	'2 variabel berubah, build command diubah, dan database dipasang sejak deployment #6.';

async function openWith(page: Page, url: string, pending: unknown) {
	await mockProjectApi(page, {
		project: () => ({ ...baseProject, redeploy_required: true, pending_changes: pending }),
		envList: () => vars
	});
	await page.goto(url);
}

test.describe('pending changes in the redeploy notice', () => {
	test('the Variabel tab says what changed, with the names behind "Lihat perubahan"', async ({
		page
	}) => {
		await openWith(page, ENV_URL, pendingChanges);

		const notice = page.getByRole('status').filter({ hasText: 'sejak deployment #6' });
		await expect(notice.getByTestId('redeploy-required-message')).toHaveText(SUMMARY);
		await expect(notice.getByText('STRIPE_SECRET_KEY')).toBeHidden();

		await notice.getByText('Lihat perubahan').click();
		await expect(notice.getByTestId('pending-change-variables-added')).toHaveText('MAIL_FROM');
		await expect(notice.getByTestId('pending-change-variables-changed')).toHaveText(
			'STRIPE_SECRET_KEY'
		);
		await expect(notice.getByTestId('pending-change-settings')).toHaveText('Build command');
		await expect(notice.getByTestId('pending-change-resource-database')).toHaveText('Dipasang');
		await expect(notice.getByRole('button')).toHaveCount(1);
	});

	test('the disclosure works by keyboard, and Redeploy is the one action', async ({ page }) => {
		await openWith(page, ENV_URL, pendingChanges);

		const notice = page.getByRole('status').filter({ hasText: 'sejak deployment #6' });
		const summary = notice.getByText('Lihat perubahan');
		await summary.focus();
		await page.keyboard.press('Enter');
		await expect(notice.getByTestId('pending-changes')).toHaveAttribute('open', '');
		await page.keyboard.press('Tab');
		await expect(notice.getByRole('button', { name: 'Redeploy sekarang' })).toBeFocused();
		await page.keyboard.press('Enter');

		await expect(page).toHaveURL(new RegExp(`/deployments/${NEW_DEPLOYMENT_ID}$`));
	});

	test('the settings pages show the same summary', async ({ page }) => {
		await openWith(page, BUILD_URL, pendingChanges);

		await expect(page.getByTestId('redeploy-required-message')).toHaveText(SUMMARY);
	});

	test('without pending_changes, the notice keeps its plain sentence and no list', async ({
		page
	}) => {
		await openWith(page, ENV_URL, null);

		await expect(page.getByTestId('redeploy-required-message')).toContainText(
			'belum dipakai aplikasi yang sedang berjalan'
		);
		await expect(page.getByText('Lihat perubahan')).toHaveCount(0);
	});

	for (const width of [320, 1440]) {
		test(`the open list fits and passes the floor at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await openWith(page, ENV_URL, {
				...pendingChanges,
				variables: {
					added: ['A_VERY_LONG_VARIABLE_NAME_THAT_KEEPS_GOING_AND_GOING', 'MAIL_FROM'],
					changed: ['STRIPE_SECRET_KEY'],
					removed: ['OLD_TOKEN']
				}
			});
			await page.getByText('Lihat perubahan').click();

			const audit = await auditDom(page, 24, width < 768 ? 44 : 24);
			expect(audit.overflow).toEqual([]);
			expect(audit.contrast).toEqual([]);
			expect(audit.targets).toEqual([]);
		});
	}
});
