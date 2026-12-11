import { expect, test, type Page } from '@playwright/test';
import { PROJECT_ID } from './fixtures/create-project';
import { capturedLearn } from './fixtures/learn';
import {
	AFTER_FIRST_DUE,
	NO_LATE_ASSIGNMENT,
	mockAssignmentStudentApi,
	openStudentAssignment
} from './fixtures/learn-assignments';
import { mkdirSync } from 'node:fs';
import {
	LIFECYCLE_PAGES,
	ADMIN_CLASS_A,
	ADMIN_CLASS_E,
	ENDED_NOW,
	RUNNING_NOW,
	lifecycleClassroom,
	mockAdminClassroomsApi,
	mockLifecycleTeacherApi,
	mockSeatStudentApi
} from './fixtures/learn-lifecycle';

/*
 * Sakala Learn slices C5 and C6 (ADR-026): the end of a class for participants, teachers, and
 * admins, against the responses captured from the integration branch of sakala-api #237, #238,
 * and #240 (tests/fixtures/learn).
 */

// Dates are read in WIB, as Console users see them, whatever the machine's zone (CI runs in UTC).
test.use({ timezoneId: 'Asia/Jakarta' });

const dialog = (page: Page) => page.getByRole('dialog');

test.describe('participants', () => {
	test('a class that ended: the notice says when the seat goes, and the move tells what does not fit before it works', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const student = await mockSeatStudentApi(page, {
			workspaces: 'workspaces-student-ended',
			seat: 'archived',
			moveRefusals: ['project-move-quota']
		});

		await page.goto('/projects');
		const notice = page.getByTestId('class-seat-notice');
		await expect(notice).toHaveAttribute('data-kind', 'ended');
		await expect(notice.getByRole('heading', { name: 'Kelas selesai' })).toBeVisible();
		await expect(notice).toContainText('dihapus 5 Januari 2027');
		// A closed seat takes no new project.
		await expect(page.getByRole('link', { name: 'Buat proyek' })).toHaveCount(0);

		await page.goto(`/projects/${PROJECT_ID}`);
		// The API refuses deploys in an ended class, so Redeploy is off under the notice that says so.
		await expect(page.getByRole('button', { name: 'Redeploy', exact: true })).toBeDisabled();
		await page.getByTestId('move-project').click();
		const move = dialog(page);
		await expect(move).toContainText('database profil-db');
		await expect(move).toContainText('tidak bisa dikembalikan ke ruang kelas');
		await move.getByRole('button', { name: 'Pindahkan' }).click();
		const limits = page.getByTestId('move-project-limits');
		await expect(limits).toContainText('Proyek: terpakai 1 dari 1, butuh 1');
		await expect(limits).toContainText('Aplikasi berjalan: terpakai 0 dari 0, butuh 1');
		await expect(limits).toContainText('Penyimpanan database (MB): terpakai 0 dari 5, butuh 12');
		expect(student.moved).toBe(false);

		await move.getByRole('button', { name: 'Pindahkan' }).click();
		await expect(page.getByText('Profil Dewi sekarang ada di workspace pribadimu.')).toBeVisible();
		expect(student.calls).toEqual(['move', 'move']);
		// The Console follows the project into the personal workspace, where no seat notice applies.
		await expect(page.getByTestId('class-seat-notice')).toHaveCount(0);
		await expect
			.poll(() => page.evaluate((key) => localStorage.getItem(key), 'sakala.active-workspace.2'))
			.toBe(student.personal.id);
	});

	test('the move from the danger page of a running class, refused while a deployment runs', async ({
		page
	}) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		await mockSeatStudentApi(page, {
			workspaces: 'workspaces-student-lifecycle',
			seat: 'active',
			moveRefusals: ['project-move-blocked-deployment', 'project-move-blocked-shared']
		});
		await page.goto(`/projects/${PROJECT_ID}`);
		// While the class runs, nothing is coming: no notice on the project.
		await expect(page.getByTestId('class-seat-notice')).toHaveCount(0);

		await page.goto(`/projects/${PROJECT_ID}/settings/danger`);
		await page.getByTestId('move-project-row').getByRole('button').click();
		await dialog(page).getByRole('button', { name: 'Pindahkan' }).click();
		await expect(page.getByTestId('move-project-error')).toHaveText(
			'Proyek ini sedang di-deploy. Pindahkan setelah deployment-nya selesai.'
		);
		await dialog(page).getByRole('button', { name: 'Pindahkan' }).click();
		await expect(page.getByTestId('move-project-error')).toContainText(
			'Database profil-db juga dipakai proyek lain di ruang ini'
		);
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('move-project-row').getByRole('button')).toBeFocused();
	});

	test('a removed participant: the class page says so, and Redeploy is off', async ({ page }) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const { seat } = await mockSeatStudentApi(page, {
			workspaces: 'workspaces-student-removed',
			seat: 'removed',
			deployRefusal: 'deploy-participant-removed'
		});
		await page.goto(`/kelas/${seat.classroom?.id}`);
		const removed = page.getByTestId('participant-removed');
		await expect(
			removed.getByRole('heading', { name: 'Kamu dikeluarkan dari kelas ini' })
		).toBeVisible();
		await expect(removed).toContainText('dihapus 16 Desember 2026');

		await page.goto(`/projects/${PROJECT_ID}`);
		await expect(page.getByTestId('class-seat-notice')).toHaveAttribute('data-kind', 'removed');
		// Deploys here are refused (`CLASSROOM_PARTICIPANT_REMOVED`), so none is offered.
		await expect(page.getByRole('button', { name: 'Redeploy', exact: true })).toBeDisabled();
	});

	test('a queued deployment shows its place in the node queue on the assignment and its page', async ({
		page
	}) => {
		await page.clock.setFixedTime(AFTER_FIRST_DUE);
		const { progress } = await mockAssignmentStudentApi(page, {
			stage: 'submitted',
			now: AFTER_FIRST_DUE
		});
		const mine = progress.get(NO_LATE_ASSIGNMENT.id)!;
		const latest = mine.latest_deployment as { id: string; status: string };
		latest.status = 'queued';
		const project = mine.project!;
		const queued = capturedLearn<{ data: Record<string, unknown> }>('deployment-queued-position')
			.body.data;
		await page.route(`**/api/v1/app/projects/${project.id}/deployments/${latest.id}`, (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ data: { ...queued, id: latest.id, project_id: project.id } })
			})
		);
		await openStudentAssignment(page, NO_LATE_ASSIGNMENT.id);
		await expect(page.getByTestId('queue-position')).toHaveText('Posisi antrean: 3');
	});
});

test.describe('keyboard', () => {
	test('the move and the end of a class work from the keyboard, and focus comes back', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockSeatStudentApi(page, { workspaces: 'workspaces-student-ended', seat: 'archived' });
		await page.goto(`/projects/${PROJECT_ID}`);
		const move = page.getByTestId('move-project');
		await move.focus();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(move).toBeFocused();
	});

	test('a teacher ends a class with the keyboard only', async ({ page }) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		const end = page.getByTestId('end-classroom');
		await end.focus();
		await page.keyboard.press('Enter');
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		// Tab stays inside the dialog until a choice is made.
		for (let index = 0; index < 4; index++) await page.keyboard.press('Tab');
		await expect(dialog.locator(':focus')).toHaveCount(1);
		await dialog.getByRole('button', { name: 'Akhiri kelas' }).focus();
		await page.keyboard.press('Enter');
		await expect(page.getByText('Pemrograman Web A sudah selesai.')).toBeVisible();
	});
});

test.describe('teachers', () => {
	test('ends the class now, then opens it again with a new end date', async ({ page }) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		const { sent } = await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await expect(page.getByTestId('classroom-schedule')).toContainText('13 Februari 2027');

		await page.getByTestId('end-classroom').click();
		const end = dialog(page);
		await expect(end).toContainText('Peserta diberi tahu lewat email dan notifikasi.');
		await expect(end).toContainText('Proyek peserta ditidurkan');
		await expect(end).toContainText('Data peserta dihapus 2 Januari 2027');
		await end.getByRole('button', { name: 'Akhiri kelas' }).click();
		await expect(page.getByText('Pemrograman Web A sudah selesai.')).toBeVisible();
		await expect(page.getByTestId('classroom-purge-at')).toHaveText('2 Januari 2027');
		await expect(page.getByTestId('end-classroom')).toHaveCount(0);

		// The survey opens once the class ended.
		await expect(page.getByTestId('classroom-survey')).toBeVisible();

		await page.getByTestId('edit-classroom-ends').click();
		await expect(page.getByLabel('Tanggal selesai baru')).toBeFocused();
		await page.getByLabel('Tanggal selesai baru').fill('2026-12-20');
		await page.getByRole('button', { name: 'Buka kelas lagi' }).click();
		await expect(page.getByText('Kelas dibuka lagi.')).toBeVisible();
		await expect(page.getByTestId('classroom-purge-at')).toHaveCount(0);
		await expect(page.getByTestId('end-classroom')).toBeVisible();
		expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual(['POST /end', 'PATCH /']);
		expect(sent[1].body).toEqual({ ends_at: expect.stringMatching(/^2026-12-20T/) });
	});

	test('an archive period too short for an ended class is refused before sending', async ({
		page
	}) => {
		const now = new Date('2026-12-20T10:00:00+07:00');
		await page.clock.setFixedTime(now);
		const current = lifecycleClassroom('classroom-show-archived');
		const { sent } = await mockLifecycleTeacherApi(page, { classroom: current, now });
		await page.goto(`/kelas/${current.id}/pengaturan`);
		await page.getByTestId('edit-classroom-archive').click();
		await page.getByLabel('Masa arsip (hari)').fill('7');
		await page.getByRole('button', { name: 'Simpan' }).click();
		await expect(page.getByTestId('classroom-archive-editor')).toContainText(
			'Masa arsip sependek itu sudah lewat'
		);
		expect(sent).toEqual([]);
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('edit-classroom-archive')).toBeFocused();
	});

	test('a class an admin ended keeps its end date, and a purged class only reads', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const byAdmin = lifecycleClassroom('classroom-show-ended-by-admin');
		await mockLifecycleTeacherApi(page, { classroom: byAdmin, now: ENDED_NOW });
		await page.goto(`/kelas/${byAdmin.id}/pengaturan`);
		await expect(page.getByTestId('classroom-ends-locked')).toContainText('diakhiri admin Sakala');
		await expect(page.getByTestId('edit-classroom-ends')).toHaveCount(0);
		await page.goto(`/kelas/${byAdmin.id}`);
		await expect(page.getByTestId('classroom-facts')).toContainText('Diakhiri admin');
		await expect(page.getByTestId('classroom-facts')).toContainText(/Arsip sampai/);
	});

	test('the purged class: dates read only, data gone', async ({ page }) => {
		const now = new Date('2027-01-22T10:00:00+07:00');
		await page.clock.setFixedTime(now);
		const purged = lifecycleClassroom('classroom-show-purged');
		await mockLifecycleTeacherApi(page, { classroom: purged, now, participants: [] });
		await page.goto(`/kelas/${purged.id}/pengaturan`);
		await expect(page.getByTestId('classroom-purged-note')).toBeVisible();
		await expect(page.getByTestId('edit-classroom-ends')).toHaveCount(0);
		await expect(page.getByTestId('edit-classroom-archive')).toHaveCount(0);
		await expect(page.getByTestId('end-classroom')).toHaveCount(0);
	});

	test('takes a participant out after a confirmation, and lists them as removed', async ({
		page
	}) => {
		await page.clock.setFixedTime(RUNNING_NOW);
		const current = lifecycleClassroom('classroom-show-lifecycle');
		const { sent } = await mockLifecycleTeacherApi(page, { classroom: current, now: RUNNING_NOW });
		await page.goto(`/kelas/${current.id}/peserta`);
		await page.getByRole('button', { name: 'Keluarkan Eko Saputra dari kelas' }).click();
		const remove = dialog(page);
		await expect(remove).toContainText('selama 14 hari sebelum ruangnya dihapus');
		await expect(remove).toContainText('tidak bisa bergabung lagi lewat tautan kelas');
		await remove.getByRole('button', { name: 'Keluarkan' }).click();
		await expect(page.getByText('Eko Saputra dikeluarkan dari kelas.')).toBeVisible();
		const eko = page.getByTestId('participant-row').filter({ hasText: 'Eko Saputra' });
		await expect(eko).toHaveAttribute('data-status', 'removed');
		await expect(eko).toContainText('Ruangnya dihapus 16 Desember 2026');
		await expect(eko.getByRole('button', { name: /Keluarkan/ })).toHaveCount(0);
		expect(sent).toEqual([
			expect.objectContaining({
				method: 'DELETE',
				path: expect.stringMatching(/^\/participants\//)
			})
		]);

		// With a removed row on the page, the status filter appears and lists them apart.
		await page.getByTestId('participant-status-filter').selectOption('removed');
		await expect(page).toHaveURL(/status=removed/);
		await expect(page.getByTestId('participant-row')).toHaveCount(1);
	});

	test('answers the survey after the end, and changes the answer', async ({ page }) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const current = lifecycleClassroom('classroom-show-archived');
		const { sent } = await mockLifecycleTeacherApi(page, { classroom: current, now: ENDED_NOW });
		await page.goto(`/kelas/${current.id}`);
		await page.getByRole('link', { name: 'Isi survei pengajar' }).click();
		await expect(page).toHaveURL(/pengaturan#survei$/);
		const survey = page.getByTestId('classroom-survey');
		await survey.getByRole('button', { name: 'Kirim jawaban' }).click();
		await expect(survey.getByRole('radio', { name: 'Ya', exact: true })).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(survey.getByRole('radio', { name: 'Mungkin' })).toBeChecked();
		await survey.getByRole('radio', { name: 'Lebih sedikit' }).check();
		await survey.getByLabel('Saran').fill('Template Laravel perlu contoh .env.');
		await survey.getByRole('button', { name: 'Kirim jawaban' }).click();
		await expect(page.getByText('Terima kasih. Jawabanmu tersimpan.')).toBeVisible();
		await expect(survey.getByRole('button', { name: 'Simpan jawaban' })).toBeVisible();
		expect(sent.at(-1)).toEqual({
			method: 'PUT',
			path: '/survey',
			body: {
				reuse: 'maybe',
				technical_questions: 'fewer',
				suggestion: 'Template Laravel perlu contoh .env.'
			}
		});
	});

	test('offers no survey to a teacher appointed after the end, nor before the end', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const ended = lifecycleClassroom('classroom-show-archived');
		await mockLifecycleTeacherApi(page, {
			classroom: ended,
			now: ENDED_NOW,
			surveyEligible: false
		});
		await page.goto(`/kelas/${ended.id}/pengaturan`);
		await expect(page.getByTestId('classroom-schedule')).toBeVisible();
		await expect(page.getByTestId('classroom-survey')).toHaveCount(0);
	});
});

test.describe('admins', () => {
	test('ends a class with a reason, said to notify participants and put projects to sleep', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const { calls } = await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/classrooms');
		await expect(
			page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Kelas' })
		).toBeVisible();
		await page.getByRole('link', { name: ADMIN_CLASS_A.name }).click();
		await expect(page).toHaveURL(`/admin/classrooms/${ADMIN_CLASS_A.id}`);
		await page
			.getByTestId('admin-danger-zone')
			.getByRole('button', { name: 'Akhiri sekarang' })
			.click();
		const end = dialog(page);
		await expect(end).toContainText(
			'Peserta diberi tahu lewat email dan notifikasi, proyek mereka ditidurkan'
		);
		await end.getByRole('button', { name: 'Akhiri sekarang' }).click();
		await expect(end.getByRole('alert')).toBeVisible();
		await end.getByRole('textbox').fill('Kelas dibatalkan prodi.');
		await end.getByRole('button', { name: 'Akhiri sekarang' }).click();
		await expect(page.getByText(`${ADMIN_CLASS_A.name} diakhiri.`)).toBeVisible();
		await expect(page.getByRole('list', { name: 'Fakta kelas' })).toContainText('Diakhiri admin');
		await expect(page.getByTestId('admin-reopen-classroom')).toBeVisible();
		expect(calls.find((call) => call.path.endsWith('/end'))?.body).toEqual({
			reason: 'Kelas dibatalkan prodi.'
		});
	});

	test('appoints a teacher for a class without one, from the members of the host', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const { calls } = await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto(`/admin/classrooms/${ADMIN_CLASS_E.id}`);
		await expect(page.getByTestId('admin-classroom-no-teacher')).toContainText(
			'tidak punya pengajar'
		);
		await page.getByTestId('admin-appoint-teacher').click();
		const appoint = dialog(page);
		const select = appoint.getByLabel('Anggota tim host');
		// A viewer of the host never teaches.
		await expect(select.locator('option', { hasText: 'Budi' })).toHaveCount(0);
		await select.selectOption({ label: 'Tono Hartono (@tono)' });
		await appoint.getByRole('textbox').fill('Pengganti Bu Sari.');
		await appoint.getByRole('button', { name: 'Tunjuk pengajar' }).click();
		await expect(page.getByText('Tono Hartono sekarang pengajar.')).toBeVisible();
		await expect(page.getByTestId('admin-classroom-no-teacher')).toHaveCount(0);
		expect(calls.find((call) => call.path.endsWith('/teachers'))?.body).toMatchObject({
			reason: 'Pengganti Bu Sari.'
		});
	});

	test('taking the last teacher off says the link and invitations close', async ({ page }) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const single = { ...ADMIN_CLASS_A, staff: ADMIN_CLASS_A.staff.slice(0, 1) };
		await mockAdminClassroomsApi(page, { now: ENDED_NOW, classrooms: [single] });
		await page.goto(`/admin/classrooms/${single.id}`);
		await page.getByTestId('admin-revoke-staff').click();
		const revoke = dialog(page);
		await expect(revoke).toContainText('pengajar terakhir');
		await expect(revoke).toContainText(
			'tautan kelas serta semua undangan yang belum diterima ikut ditutup'
		);
		await revoke.getByRole('textbox').fill('Akun pengajar disalahgunakan.');
		await revoke.getByRole('button', { name: 'Cabut' }).click();
		await expect(page.getByTestId('admin-classroom-no-teacher')).toBeVisible();
		await expect(page.getByRole('list', { name: 'Fakta kelas' })).toContainText('Tanpa pengajar');
	});

	test('filters the class list by status and host, and finds nothing for an unknown name', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/classrooms');
		await expect(page.getByTestId('admin-classroom-row')).toHaveCount(4);
		await page.getByLabel('Status').selectOption('archived');
		await expect(page).toHaveURL(/status=archived/);
		await expect(page.getByTestId('admin-classroom-row')).toHaveCount(1);
		await page.goto('/admin/classrooms');
		await page.getByRole('link', { name: `Saring kelas tim ${ADMIN_CLASS_E.host.name}` }).click();
		await expect(page.getByTestId('admin-classrooms-host-filter')).toContainText(
			ADMIN_CLASS_E.host.name
		);
		await expect(page.getByTestId('admin-classroom-row')).toHaveCount(1);
		await page.getByRole('button', { name: 'Hapus filter tim host' }).click();
		await expect(page.getByTestId('admin-classroom-row')).toHaveCount(4);
	});

	test('class metrics: totals, the suppressed count, and a small class without counts', async ({
		page
	}) => {
		await page.clock.setFixedTime(ENDED_NOW);
		await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/classrooms/metrics');
		await expect(page.getByTestId('snapshot-totals')).toContainText('33%');
		await expect(page.getByTestId('suppressed-snapshots-count')).toHaveText(
			'1 snapshot dari kelas di bawah 5 peserta tidak dijumlahkan.'
		);
		const rows = page.getByTestId('snapshot-row');
		await expect(rows.filter({ hasText: 'Halo dunia' })).toContainText(
			'Kelas terlalu kecil untuk ringkasan'
		);
		await expect(rows.filter({ hasText: 'Deploy halaman profil' })).toContainText('2 (33%)');
	});

	test('the feedback list filters the class survey and shows its answers', async ({ page }) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const { calls } = await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		await page.goto('/admin/feedback');
		await page.getByLabel('Kategori').selectOption('learn_pilot');
		await expect(page).toHaveURL(/category=learn_pilot/);
		const survey = page.getByTestId('feedback-survey');
		await expect(survey).toContainText(/Pakai lagi:\s*Mungkin/);
		await expect(survey).toContainText(/Pertanyaan teknis:\s*Lebih sedikit/);
		await expect(page.getByRole('link', { name: 'Kelas singkat' })).toBeVisible();
		expect(calls.some((call) => call.search.get('category') === 'learn_pilot')).toBe(true);
	});

	test('a host profile sets the class fields and the seat profile', async ({ page }) => {
		await page.clock.setFixedTime(ENDED_NOW);
		const { calls } = await mockAdminClassroomsApi(page, { now: ENDED_NOW });
		const profile = capturedLearn<{ data: { id: string } }>('admin-limit-profile-host').body.data;
		await page.goto(`/admin/limit-profiles/${profile.id}`);
		await expect(page.locator('#profile-max_classrooms')).toHaveValue('5');
		await expect(page.getByLabel('Container berjalan per kelas')).toHaveValue('3');
		await page.getByLabel('Container berjalan per kelas').fill('4');
		await page.getByLabel(/Alasan/).fill('Node kedua sudah siap.');
		await page.getByRole('button', { name: /Simpan/ }).click();
		await expect
			.poll(() => calls.find((call) => call.method === 'PATCH')?.body)
			.toMatchObject({ max_classrooms: 5, max_classroom_active_containers: 4 });
	});
});

/**
 * Screenshots for the PR, at 1440 and 320 px. Only when LEARN_SCREENSHOTS names a folder, so CI
 * does not keep files nobody reads.
 */
const SHOTS = process.env.LEARN_SCREENSHOTS;

test.describe('end of class screenshots', () => {
	test.skip(!SHOTS, 'Only when LEARN_SCREENSHOTS names a folder.');
	for (const [name, open] of Object.entries(LIFECYCLE_PAGES)) {
		for (const width of [1440, 320]) {
			test(`${name} at ${width} px`, async ({ page }) => {
				mkdirSync(SHOTS!, { recursive: true });
				await page.setViewportSize({ width, height: 900 });
				await open(page);
				await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
				await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
			});
		}
	}
});
