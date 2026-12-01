import { expect, test } from '@playwright/test';
import { LEARN_NOW, ROSTER_FILE, joinUrlOf, rosterClass } from './fixtures/learn-pages';
import {
	JOINED_CLASSROOM_ID,
	TOKEN,
	capturedParticipants,
	capturedStaff,
	classroom,
	mockStudentApi,
	mockTeacherApi
} from './fixtures/learn';

/*
 * Sakala Learn slice C2 (ADR-026): the roster, CSV imports, invitations, and staff, against
 * sakala-api's captured responses (tests/fixtures/learn, main 1692d7a).
 */

test.beforeEach(async ({ page }) => {
	await page.clock.setFixedTime(LEARN_NOW);
});

test.describe('the roster', () => {
	test('uploads a CSV, reads the preview, invites, and lists the rows as Diundang', async ({
		page
	}) => {
		const fresh = classroom();
		const { calls } = await mockTeacherApi(page, {
			classrooms: [fresh],
			participants: [],
			preview: 'roster-preview-mixed'
		});
		await page.goto(`/kelas/${fresh.id}/peserta`);
		await expect(page.getByText('Belum ada peserta')).toBeVisible();
		await page.getByTestId('import-roster').click();

		await expect(page).toHaveURL(`/kelas/${fresh.id}/peserta/impor`);
		await expect(page.getByTestId('roster-format')).toContainText('200 baris, 256 KB');
		await page.getByLabel('Pilih file CSV').setInputFiles(ROSTER_FILE);

		// The preview: three groups, line numbers, and a sentence per issue.
		const counts = page.getByTestId('roster-counts');
		await expect(counts).toContainText(/4\s*siap/);
		await expect(counts).toContainText(/1\s*dilewati/);
		await expect(counts).toContainText(/12\s*bermasalah/);
		const invalid = page.getByTestId('roster-invalid-rows');
		await expect(invalid.getByRole('row').filter({ hasText: 'Joko' })).toContainText(
			'Joko⟨U+202E⟩Susilo'
		);
		await expect(invalid.getByRole('row').filter({ hasText: 'Indah Sari' })).toContainText(
			'Email sama dengan baris 10'
		);
		await page.getByText('Dilewati (1)').click();
		await expect(page.getByTestId('roster-skipped-rows')).toContainText('Sudah diundang');
		expect(calls.filter((call) => call.path.endsWith('/roster/import'))).toEqual([]);

		await page.getByRole('button', { name: 'Undang 4 peserta' }).click();
		await expect(page).toHaveURL(`/kelas/${fresh.id}/peserta`);
		await expect(page.getByText('4 peserta diundang.')).toBeVisible();
		const rows = page.getByTestId('participant-row');
		await expect(rows).toHaveCount(4);
		for (const row of await rows.all()) await expect(row).toContainText('Diundang');
		await expect(rows.first()).toContainText('ani.lestari@mhs.kampus.ac.id');
		await expect(page.getByTestId('seat-usage')).toContainText('Tempat 4 dari 10');
		expect(calls.filter((call) => call.path.endsWith('/roster/import'))).toHaveLength(1);
	});

	test('says what remaining means when the daily email limit refuses the import', async ({
		page
	}) => {
		const current = rosterClass();
		await mockTeacherApi(page, {
			classrooms: [current],
			participants: capturedParticipants(),
			importRefusal: 'roster-import-rate-limited'
		});
		await page.goto(`/kelas/${current.id}/peserta/impor`);
		await page.getByLabel('Pilih file CSV').setInputFiles(ROSTER_FILE);
		await page.getByRole('button', { name: 'Undang 3 peserta' }).click();
		const error = page.getByTestId('roster-import-error');
		await expect(error).toContainText('hanya cukup untuk 2 dari 3 email');
		await expect(error).toContainText('tidak ada yang diundang');
		await expect(page).toHaveURL(`/kelas/${current.id}/peserta/impor`);
	});

	test('shows every status, the account that accepted, and never its email', async ({ page }) => {
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current], participants: capturedParticipants() });
		await page.goto(`/kelas/${current.id}/peserta`);

		const table = page.getByRole('table', { name: 'Daftar peserta kelas' });
		await expect(table.getByRole('columnheader')).toHaveText([
			'Nama',
			'Status',
			'Email undangan',
			'NIM',
			'Akun yang menerima',
			'Aksi'
		]);
		const citra = page.getByTestId('participant-row').filter({ hasText: 'Citra Maharani' });
		await expect(citra).toContainText('Aktif');
		await expect(citra).toContainText('@citradev · GitHub citra-dev');
		await expect(page.getByTestId('participant-row').filter({ hasText: 'Dewi' })).toContainText(
			'Lewat tautan'
		);
		await expect(page.locator('main')).not.toContainText('gmail');
		await expect(page.getByTestId('seat-usage')).toContainText('Tempat 4 dari 10');
	});

	test('sends an expired invitation again and revokes another', async ({ page }) => {
		const current = rosterClass();
		const { calls } = await mockTeacherApi(page, {
			classrooms: [current],
			participants: capturedParticipants()
		});
		await page.goto(`/kelas/${current.id}/peserta`);

		const gita = page.getByTestId('participant-row').filter({ hasText: 'Gita Permata' });
		await expect(gita).toContainText('Kedaluwarsa');
		await gita.getByRole('button', { name: /Kirim ulang/ }).click();
		await expect(gita).toContainText('Diundang');
		expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/resend'))).toBe(
			true
		);

		const budi = page.getByTestId('participant-row').filter({ hasText: 'Budi Hartono' });
		const revoke = budi.getByRole('button', { name: 'Cabut undangan untuk Budi Hartono' });
		await revoke.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Nama, email, dan NIM dari CSV ikut dihapus');
		await dialog.getByRole('button', { name: 'Cabut undangan' }).click();
		await expect(
			page.getByTestId('participant-row').filter({ hasText: 'Budi Hartono' })
		).toHaveCount(0);
	});

	test('says no email went out when a resend hits the daily limit', async ({ page }) => {
		const current = rosterClass();
		await mockTeacherApi(page, {
			classrooms: [current],
			participants: capturedParticipants(),
			resendRefusal: 'invitation-resend-rate-limited'
		});
		await page.goto(`/kelas/${current.id}/peserta`);
		await page.getByRole('button', { name: 'Kirim ulang undangan untuk Ani Lestari' }).click();
		await expect(page.getByTestId('roster-action-error')).toContainText(
			'tidak ada email yang dikirim'
		);
	});

	test('filters by status through the address', async ({ page }) => {
		const current = rosterClass();
		const many = Array.from({ length: 30 }, (_, index) => ({
			...capturedParticipants()[2],
			id: `01a22c67-0000-7000-8000-${String(index).padStart(12, '0')}`,
			invited_name: `Peserta ${index + 1}`
		}));
		await mockTeacherApi(page, {
			classrooms: [current],
			participants: [...capturedParticipants(), ...many]
		});
		await page.goto(`/kelas/${current.id}/peserta`);
		await expect(page.getByTestId('participant-count')).toHaveText('1–25 dari 36 baris');
		await page.getByTestId('participant-status-filter').selectOption('expired');
		await expect(page).toHaveURL(`/kelas/${current.id}/peserta?status=expired`);
		await expect(page.getByTestId('participant-row')).toHaveCount(1);
		await page.reload();
		await expect(page.getByTestId('participant-status-filter')).toHaveValue('expired');
		await expect(page.getByTestId('participant-row')).toHaveCount(1);
	});

	test('links the expired invitations from the class page to the filtered roster', async ({
		page
	}) => {
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current], participants: capturedParticipants() });
		await page.goto(`/kelas/${current.id}`);
		const expired = page.getByTestId('expired-invitations');
		await expect(expired).toHaveText(/1 undangan kedaluwarsa/);
		await expired.getByRole('link').click();
		await expect(page).toHaveURL(`/kelas/${current.id}/peserta?status=expired`);
		await expect(page.getByTestId('participant-row')).toHaveCount(1);
		await expect(page.getByTestId('participant-row')).toContainText('Kedaluwarsa');
	});

	test('a mentor reads the roster without any button', async ({ page }) => {
		const current = { ...rosterClass(), role: 'mentor' };
		await mockTeacherApi(page, { classrooms: [current], participants: capturedParticipants() });
		await page.goto(`/kelas/${current.id}/peserta`);
		await expect(page.getByTestId('participant-row')).toHaveCount(6);
		await expect(page.getByRole('button', { name: /Kirim ulang|Cabut/ })).toHaveCount(0);
		await expect(page.getByTestId('import-roster')).toHaveCount(0);
		await page.goto(`/kelas/${current.id}/peserta/impor`);
		await expect(page.getByTestId('roster-unavailable')).toContainText('Hanya pengajar');
	});
});

test.describe('the staff', () => {
	test('adds a mentor from the team, and keeps a viewer of the team from teaching', async ({
		page
	}) => {
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current] });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await expect(page.getByTestId('staff-row')).toHaveCount(1);

		await page.getByTestId('add-staff').click();
		const dialog = page.getByRole('dialog');
		await dialog
			.getByLabel('Anggota tim')
			.selectOption({ label: 'Sari Puspita (@sari) · viewer tim' });
		await expect(dialog.getByRole('radio', { name: /Pengajar/ })).toBeDisabled();
		await expect(dialog).toContainText('Viewer di tim hanya bisa menjadi mentor');
		await dialog.getByRole('button', { name: 'Tambah staf' }).click();

		await expect(page.getByTestId('staff-row')).toHaveCount(2);
		await expect(page.getByTestId('staff-row').filter({ hasText: 'Sari Puspita' })).toContainText(
			'Mentor'
		);
	});

	test('the only teacher cannot leave or become a mentor', async ({ page }) => {
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current] });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		const me = page.getByTestId('staff-row').filter({ hasText: '(kamu)' });
		await expect(me.getByTestId('remove-staff')).toBeDisabled();
		await expect(me.getByTestId('remove-staff')).toHaveAccessibleDescription(
			'Kelas harus punya setidaknya satu pengajar. Tambahkan pengajar lain dulu.'
		);
		await me.getByTestId('change-staff-role').click();
		await expect(page.getByRole('dialog').getByRole('radio', { name: /Mentor/ })).toBeDisabled();
	});

	test('explains CLASSROOM_LAST_TEACHER from the API when another teacher left meanwhile', async ({
		page
	}) => {
		const current = rosterClass();
		const staff = capturedStaff('staff');
		await mockTeacherApi(page, { classrooms: [current], staff });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await expect(page.getByTestId('staff-row')).toHaveCount(4);
		// Budi leaves on his own while this page is open.
		staff.splice(
			staff.findIndex((row) => row.user.username === 'budi'),
			1
		);
		await page
			.getByTestId('staff-row')
			.filter({ hasText: '(kamu)' })
			.getByTestId('remove-staff')
			.click();
		await page.getByRole('dialog').getByRole('button', { name: 'Keluar dari staf' }).click();
		await expect(page.getByTestId('remove-staff-dialog').getByRole('alert')).toHaveText(
			'Kelas harus punya setidaknya satu pengajar. Tambahkan pengajar lain dulu.'
		);
	});

	test('a mentor reads the staff without buttons', async ({ page }) => {
		const current = { ...rosterClass(), role: 'mentor' };
		await mockTeacherApi(page, { classrooms: [current], staff: capturedStaff('staff') });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await expect(page.getByTestId('staff-row')).toHaveCount(4);
		await expect(page.getByTestId('add-staff')).toHaveCount(0);
		await expect(page.getByTestId('change-staff-role')).toHaveCount(0);
		await expect(page.getByTestId('staff-read-only')).toBeVisible();
	});
});

test.describe('an invitation email', () => {
	test('opens the same join page, says it is an invitation, and does not ask again for a NIM the CSV holds', async ({
		page
	}) => {
		const student = await mockStudentApi(page, { signedIn: true, invite: 'invite-invitation' });
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByTestId('join-kind')).toHaveText('Undangan lewat email');
		await expect(page.getByTestId('join-facts')).toContainText('Undangan berlaku sampai');
		await expect(page.getByTestId('join-invitation-note')).toContainText('akun beremail lain');
		await expect(page.getByTestId('join-nim-fact')).toHaveText('Sudah dicatat pengajar');
		await expect(page.getByLabel('NIM')).toHaveCount(0);
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page).toHaveURL(`/kelas/${JOINED_CLASSROOM_ID}`);
		const accept = student.calls.find((call) => call.method === 'POST');
		expect(accept?.body).toEqual({ student_number: null });
	});

	test('asks for the NIM when the CSV row has none', async ({ page }) => {
		const student = await mockStudentApi(page, {
			signedIn: true,
			invite: 'invite-invitation-no-nim'
		});
		await page.goto(joinUrlOf(TOKEN));
		await expect(page.getByTestId('join-nim-fact')).toHaveText('Diminta saat bergabung');
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page.getByLabel('NIM')).toBeFocused();
		await expect(page.getByLabel('NIM')).toHaveAccessibleDescription(
			'Isi NIM kamu. Kelas ini memintanya.'
		);
		expect(student.calls.filter((call) => call.method === 'POST')).toEqual([]);
		await page.getByLabel('NIM').fill('2207411030');
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page).toHaveURL(`/kelas/${JOINED_CLASSROOM_ID}`);
		expect(student.calls.find((call) => call.method === 'POST')?.body).toEqual({
			student_number: '2207411030'
		});
	});

	test('already in the class opens the seat the account holds', async ({ page }) => {
		await mockStudentApi(page, { signedIn: true, joined: true, invite: 'invite-invitation' });
		await page.goto(joinUrlOf(TOKEN));
		await page.getByRole('button', { name: 'Gabung' }).click();
		await expect(page.getByTestId('join-error')).toContainText('Kamu sudah bergabung');
		await expect(page.getByTestId('open-joined-seat')).toBeVisible();
	});
});

test.describe('by keyboard', () => {
	/** Tabs forward until the focused element matches, so the test follows the real tab order. */
	async function tabTo(page: import('@playwright/test').Page, name: RegExp, limit = 40) {
		for (let step = 0; step < limit; step++) {
			await page.keyboard.press('Tab');
			const label = await page.evaluate(() => {
				const active = document.activeElement as HTMLElement | null;
				if (!active) return '';
				const labelled = active.id ? document.querySelector(`label[for="${active.id}"]`) : null;
				return (
					active.getAttribute('aria-label') ??
					labelled?.textContent ??
					active.textContent ??
					''
				).trim();
			});
			if (name.test(label)) return;
		}
		throw new Error(`Never reached ${name} by Tab`);
	}

	for (const width of [320, 1280]) {
		test(`uploads, checks, and invites a roster without a mouse at ${width} px`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 900 });
			const fresh = classroom();
			await mockTeacherApi(page, { classrooms: [fresh], participants: [] });
			await page.goto(`/kelas/${fresh.id}/peserta`);
			await expect(page.getByText('Belum ada peserta')).toBeVisible();

			await tabTo(page, /^Unggah CSV$/);
			await page.keyboard.press('Enter');
			await expect(page).toHaveURL(`/kelas/${fresh.id}/peserta/impor`);

			await tabTo(page, /^Pilih file CSV$/);
			// The file input itself takes focus, with a visible ring on its label.
			await expect(page.getByLabel('Pilih file CSV')).toBeFocused();
			const ring = await page
				.locator('label[for="roster-file"]')
				.evaluate((label) => getComputedStyle(label).boxShadow);
			expect(ring).not.toBe('none');
			const chooser = page.waitForEvent('filechooser');
			await page.keyboard.press('Space');
			await (await chooser).setFiles(ROSTER_FILE);

			await expect(page.getByRole('heading', { name: 'Hasil pemeriksaan' })).toBeFocused();
			await tabTo(page, /^Undang \d+ peserta$/);
			await page.keyboard.press('Enter');
			await expect(page).toHaveURL(`/kelas/${fresh.id}/peserta`);
			await expect(page.getByTestId('participant-row')).toHaveCount(3);
		});
	}

	test('adds a mentor and revokes an invitation without a mouse', async ({ page }) => {
		const current = rosterClass();
		await mockTeacherApi(page, { classrooms: [current], participants: capturedParticipants() });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await expect(page.getByTestId('staff-row')).toHaveCount(1);

		await tabTo(page, /^Tambah staf$/);
		await page.keyboard.press('Enter');
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		await tabTo(page, /^Anggota tim$/);
		await page.getByLabel('Anggota tim').selectOption({ label: 'Yoga Pratama (@yoga)' });
		await tabTo(page, /^Tambah staf$/);
		await page.keyboard.press('Enter');
		await expect(dialog).toBeHidden();
		await expect(page.getByTestId('staff-row')).toHaveCount(2);

		await page.goto(`/kelas/${current.id}/peserta`);
		await tabTo(page, /^Cabut undangan untuk Ani Lestari$/, 80);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('dialog')).toBeVisible();
		// A destructive confirm never takes focus first.
		await expect(page.getByRole('dialog').getByRole('button', { name: 'Batal' })).toBeFocused();
		await tabTo(page, /^Cabut undangan$/);
		await page.keyboard.press('Enter');
		await expect(
			page.getByTestId('participant-row').filter({ hasText: 'Ani Lestari' })
		).toHaveCount(0);
		// The row and its button are gone: focus lands on the list's heading, not the page's top.
		await expect(page.getByRole('heading', { name: 'Daftar peserta' })).toBeFocused();
	});
});
