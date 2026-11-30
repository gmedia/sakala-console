import { expect, type Page } from '@playwright/test';
import {
	SEAT,
	STALE_TOKEN,
	TOKEN,
	capturedParticipants,
	capturedStaff,
	classroom,
	mockStudentApi,
	mockTeacherApi,
	type TeacherOptions
} from './learn';

export const switcher = (page: Page) => page.getByTestId('workspace-switcher').first();
export const joinUrlOf = (token: string) => `/kelas/gabung/${token}`;
/** The captured class ends 12 February 2027 and its link runs to 14 December 2026. */
export const LEARN_NOW = new Date('2026-11-30T10:00:00+07:00');

/** A class with the captured roster: two active, two invited, one expired, one ended. */
export const rosterClass = () =>
	classroom({
		participants_count: 2,
		invitations_count: 2,
		expired_invitations_count: 1,
		join_link_expires_at: '2026-12-14T03:00:00+00:00'
	});

/** A CSV as a teacher picks it; the mock answers with the captured preview whatever it holds. */
export const ROSTER_FILE = {
	name: 'peserta-siakad.csv',
	mimeType: 'text/csv',
	buffer: Buffer.from('nama;email;nim\nAni Lestari;ani.lestari@mhs.kampus.ac.id;2207411002\n')
};

async function openRoster(page: Page, options: TeacherOptions = {}) {
	const current = options.classrooms?.[0] ?? rosterClass();
	await mockTeacherApi(page, {
		participants: capturedParticipants(),
		...options,
		classrooms: [current]
	});
	await page.goto(`/kelas/${current.id}/peserta`);
	return current;
}

async function openImport(page: Page, options: TeacherOptions = {}) {
	const current = rosterClass();
	await mockTeacherApi(page, {
		participants: capturedParticipants(),
		...options,
		classrooms: [current]
	});
	await page.goto(`/kelas/${current.id}/peserta/impor`);
	await expect(page.getByTestId('roster-format')).toBeVisible();
}

async function uploadRoster(page: Page) {
	await page.getByLabel('Pilih file CSV').setInputFiles(ROSTER_FILE);
	await expect(page.getByTestId('roster-preview')).toBeVisible();
}

async function openSettings(page: Page, options: TeacherOptions = {}) {
	const current = options.classrooms?.[0] ?? rosterClass();
	await mockTeacherApi(page, { ...options, classrooms: [current] });
	await page.goto(`/kelas/${current.id}/pengaturan`);
	await expect(page.getByTestId('staff-row').first()).toBeVisible();
}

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
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current] });
		await page.goto(`/kelas/${current.id}`);
		await expect(page.getByTestId('seat-usage')).toBeVisible();
	},
	'kelas-detail-new': async (page) => {
		const fresh = classroom();
		await mockTeacherApi(page, { classrooms: [fresh] });
		await page.goto(`/kelas/${fresh.id}`);
		await expect(page.getByTestId('panel-next-steps')).toBeVisible();
	},
	'kelas-peserta': async (page) => {
		await openRoster(page);
		await expect(page.getByTestId('participant-row').first()).toBeVisible();
		await expect(page.getByTestId('join-link-url')).toBeVisible();
	},
	'kelas-peserta-kosong': async (page) => {
		const fresh = classroom();
		await openRoster(page, { classrooms: [fresh], participants: [] });
		await expect(page.getByText('Belum ada peserta')).toBeVisible();
	},
	'kelas-peserta-mentor': async (page) => {
		await openRoster(page, { classrooms: [{ ...rosterClass(), role: 'mentor' }] });
		await expect(page.getByTestId('participant-row').first()).toBeVisible();
	},
	'kelas-peserta-penuh': async (page) => {
		await openRoster(page, {
			classrooms: [{ ...rosterClass(), max_participants: 4 }]
		});
		await expect(page.getByTestId('seat-usage')).toContainText('penuh');
	},
	'kelas-peserta-batas-email': async (page) => {
		await openRoster(page, { resendRefusal: 'invitation-resend-rate-limited' });
		await page.getByRole('button', { name: 'Kirim ulang undangan untuk Ani Lestari' }).click();
		await expect(page.getByTestId('roster-action-error')).toBeVisible();
	},
	'kelas-impor': async (page) => {
		await openImport(page);
	},
	'kelas-impor-pratinjau': async (page) => {
		await openImport(page, { preview: 'roster-preview-mixed' });
		await uploadRoster(page);
		await expect(page.getByTestId('roster-invalid-rows')).toBeVisible();
	},
	'kelas-impor-tidak-muat': async (page) => {
		await openImport(page, { preview: 'roster-preview-not-fit' });
		await uploadRoster(page);
		await expect(page.getByTestId('roster-cannot-import')).toBeVisible();
	},
	'kelas-impor-batas-email': async (page) => {
		await openImport(page, { importRefusal: 'roster-import-rate-limited' });
		await uploadRoster(page);
		await page.getByTestId('confirm-roster-import').click();
		await expect(page.getByTestId('roster-import-error')).toBeVisible();
	},
	'kelas-impor-error': async (page) => {
		await openImport(page, { previewRefusal: 'roster-invalid-encoding' });
		await page.getByLabel('Pilih file CSV').setInputFiles(ROSTER_FILE);
		await expect(page.getByTestId('roster-file-error')).toBeVisible();
	},
	'kelas-pengaturan': async (page) => {
		await openSettings(page, { staff: capturedStaff('staff') });
	},
	'kelas-pengaturan-satu-pengajar': async (page) => {
		await openSettings(page);
		await expect(
			page.getByText('Kelas harus punya setidaknya satu pengajar').first()
		).toBeVisible();
	},
	'kelas-pengaturan-tambah': async (page) => {
		await openSettings(page);
		await page.getByTestId('add-staff').click();
		await expect(page.getByLabel('Anggota tim')).toBeVisible();
	},
	'kelas-pengaturan-mentor': async (page) => {
		await openSettings(page, {
			classrooms: [{ ...rosterClass(), role: 'mentor' }],
			staff: capturedStaff('staff')
		});
		await expect(page.getByTestId('staff-read-only')).toBeVisible();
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
	'gabung-undangan': async (page) => {
		await mockStudentApi(page, { signedIn: true, invite: 'invite-invitation' });
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByTestId('join-invitation-note')).toBeVisible();
	},
	'gabung-undangan-tanpa-nim': async (page) => {
		await mockStudentApi(page, { signedIn: true, invite: 'invite-invitation-no-nim' });
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByLabel('NIM')).toBeVisible();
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
