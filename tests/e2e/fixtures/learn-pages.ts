import { expect, type Page } from '@playwright/test';
import { SEAT, STALE_TOKEN, TOKEN, classroom, mockStudentApi, mockTeacherApi } from './learn';

export const switcher = (page: Page) => page.getByTestId('workspace-switcher').first();
export const joinUrlOf = (token: string) => `/kelas/gabung/${token}`;
/** The captured class ends 12 February 2027 and its link runs to 14 December 2026. */
export const LEARN_NOW = new Date('2026-11-30T10:00:00+07:00');

/**
 * Every new Learn page and state, opened the way a person would. The screenshots in learn.spec.ts
 * and the accessibility floor in page-templates.spec.ts both walk this list.
 */
const PAGES: Record<string, (page: Page) => Promise<void>> = {
	'kelas-empty': async (page) => {
		await mockTeacherApi(page);
		await page.goto('/kelas');
		await expect(page.getByText('Belum ada kelas')).toBeVisible();
	},
	'kelas-list': async (page) => {
		await mockTeacherApi(page, {
			classrooms: [
				classroom({ id: '01a22bcb-0000-7000-8000-000000000001', name: 'Basis Data B' }),
				classroom({ id: '01a22bcb-0000-7000-8000-000000000002', participants_count: 1 })
			]
		});
		await page.goto('/kelas');
		await expect(page.getByTestId('staff-seats')).toBeVisible();
	},
	'kelas-baru': async (page) => {
		await mockTeacherApi(page);
		await page.goto('/kelas/baru');
		await expect(page.getByLabel('Nama kelas')).toBeVisible();
	},
	'kelas-detail': async (page) => {
		const linked = classroom({ join_link_expires_at: '2026-12-14T03:00:00+00:00' });
		await mockTeacherApi(page, { classrooms: [linked] });
		await page.goto(`/kelas/${linked.id}`);
		await expect(page.getByTestId('join-link-url')).toBeVisible();
	},
	'kelas-detail-new': async (page) => {
		const fresh = classroom();
		await mockTeacherApi(page, { classrooms: [fresh] });
		await page.goto(`/kelas/${fresh.id}`);
		await expect(page.getByTestId('create-join-link')).toBeVisible();
	},
	'gabung-signed-out': async (page) => {
		await mockStudentApi(page);
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByRole('button', { name: 'Masuk untuk bergabung' })).toBeVisible();
	},
	'gabung-nim': async (page) => {
		await mockStudentApi(page, { signedIn: true });
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByLabel('NIM')).toBeVisible();
	},
	'gabung-full': async (page) => {
		await mockStudentApi(page, { signedIn: true, refuse: 'accept-full', invite: 'invite-no-nim' });
		await page.goto(joinUrlOf(TOKEN));
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page.getByTestId('join-error')).toBeVisible();
	},
	'gabung-invalid': async (page) => {
		await mockStudentApi(page);
		await page.goto(joinUrlOf(STALE_TOKEN));
		await expect(page.getByTestId('join-problem')).toBeVisible();
	},
	'ruang-peserta': async (page) => {
		await mockStudentApi(page, { signedIn: true, joined: true });
		await page.addInitScript(
			([key, id]) => localStorage.setItem(key, id),
			['sakala.active-workspace.2', SEAT.id]
		);
		await page.goto('/projects');
		await expect(page.getByTestId('class-seat-badge')).toBeVisible();
	},
	'ruang-peserta-anggota': async (page) => {
		await mockStudentApi(page, { signedIn: true, joined: true });
		await page.goto(`/workspaces/${SEAT.id}`);
		await expect(page.getByTestId('seat-managed-note')).toBeVisible();
	}
};

export const LEARN_PAGES: Record<string, (page: Page) => Promise<void>> = Object.fromEntries(
	Object.entries(PAGES).map(([name, open]) => [
		name,
		async (page: Page) => {
			await page.clock.setFixedTime(LEARN_NOW);
			await open(page);
		}
	])
);
