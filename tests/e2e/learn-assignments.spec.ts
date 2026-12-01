import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
	AFTER_FIRST_DUE,
	AFTER_SECOND_DUE,
	ASSIGNMENT,
	ASSIGNMENT_CLASSROOM_ID,
	ASSIGNMENT_PAGES,
	ASSIGNMENT_SEAT,
	BEFORE_DUE,
	LAST_ASSIGNMENT,
	NO_LATE_ASSIGNMENT,
	mockAssignmentStudentApi,
	mockAssignmentTeacherApi,
	openStudentAssignment,
	openSummary,
	participantNamed
} from './fixtures/learn-assignments';
import { switcher } from './fixtures/learn-pages';

/*
 * Sakala Learn slices C3 and C4 (ADR-026): assignments for teachers, mentors, and participants,
 * against sakala-api's captured responses (tests/fixtures/learn, main 1c825f9).
 */

const CLASS = `/kelas/${ASSIGNMENT_CLASSROOM_ID}`;

test.describe('teachers and mentors', () => {
	test.beforeEach(async ({ page }) => {
		await page.clock.setFixedTime(BEFORE_DUE);
	});

	test('creates an assignment: the check path is refused before sending, then it opens its summary', async ({
		page
	}) => {
		const { calls } = await mockAssignmentTeacherApi(page, { assignments: [] });
		await page.goto(`${CLASS}/penugasan`);
		await expect(page.getByRole('navigation', { name: 'Bagian kelas' })).toContainText('Penugasan');
		await page.getByTestId('create-assignment').first().click();
		await expect(page).toHaveURL(`${CLASS}/penugasan/baru`);

		await page.getByLabel('Judul').fill('Deploy halaman profil');
		await page.getByLabel(/Deskripsi/).fill('Baris satu\nBaris dua');
		await page
			.getByLabel('Template GitHub (opsional)')
			.fill('https://github.com/gmedia/sakala-examples/tree/main');
		await expect(page.getByText('Dipakai: gmedia/sakala-examples')).toBeVisible();
		await page.getByLabel('Path cek').fill('/health?x=1');
		await page.getByRole('button', { name: 'Buat penugasan' }).click();
		await expect(page.getByLabel('Path cek')).toBeFocused();
		await expect(page.getByLabel('Path cek')).toHaveAccessibleDescription(/query string/);
		expect(calls.filter((call) => call.method === 'POST')).toEqual([]);

		await page.getByLabel('Path cek').fill('/health');
		await page.getByLabel('Terima pengumpulan terlambat').uncheck();
		await page.getByRole('button', { name: 'Buat penugasan' }).click();
		await expect(page.getByTestId('status-counts')).toBeVisible();
		const post = calls.find((call) => call.method === 'POST');
		expect(post?.body).toMatchObject({
			title: 'Deploy halaman profil',
			description: 'Baris satu\nBaris dua',
			template_repository: 'gmedia/sakala-examples',
			check_path: '/health',
			allows_late: false
		});
		await expect(page.getByRole('heading', { name: 'Deploy halaman profil' })).toBeVisible();
	});

	test('says the class limit of 50 from ASSIGNMENT_LIMIT_REACHED', async ({ page }) => {
		await mockAssignmentTeacherApi(page, { createRefusal: 'assignment-create-limit' });
		await page.goto(`${CLASS}/penugasan/baru`);
		await page.getByLabel('Judul').fill('Latihan 51');
		await page.getByRole('button', { name: 'Buat penugasan' }).click();
		await expect(page.getByTestId('assignment-form-error')).toContainText(
			'Kelas ini sudah punya 50 penugasan'
		);
	});

	test('says CLASSROOM_ARCHIVED when creating or changing in a class that just ended', async ({
		page
	}) => {
		await mockAssignmentTeacherApi(page, {
			createRefusal: 'assignment-create-archived',
			updateRefusal: 'assignment-update-archived'
		});
		await page.goto(`${CLASS}/penugasan/baru`);
		await page.getByLabel('Judul').fill('Latihan akhir');
		await page.getByRole('button', { name: 'Buat penugasan' }).click();
		await expect(page.getByTestId('assignment-form-error')).toHaveText(
			'Kelas ini sudah selesai, jadi penugasan tidak bisa ditambah, diubah, atau diurutkan lagi.'
		);
		await page.goto(`${CLASS}/penugasan/${ASSIGNMENT.id}/ubah`);
		await page.getByLabel('Judul').fill('Deploy halaman profil (revisi)');
		await page.getByRole('button', { name: 'Simpan perubahan' }).click();
		await expect(page.getByTestId('assignment-form-error')).toContainText(
			'Kelas ini sudah selesai'
		);
	});

	test('lists assignments with a summary line, and moves one up', async ({ page }) => {
		const { calls } = await mockAssignmentTeacherApi(page);
		await page.goto(`${CLASS}/penugasan`);
		const rows = page.getByTestId('assignment-row');
		await expect(rows).toHaveCount(3);
		await expect(rows.first()).toContainText('4 dari 12 sehat · 5 dikumpulkan · 1 terlambat');
		await expect(page.getByTestId('assignment-quota')).toHaveText('Penugasan 3 dari 50');

		await page.getByRole('button', { name: `Naikkan ${NO_LATE_ASSIGNMENT.title}` }).click();
		await expect(rows.first()).toContainText(NO_LATE_ASSIGNMENT.title);
		expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
			assignment_ids: [NO_LATE_ASSIGNMENT.id, ASSIGNMENT.id, LAST_ASSIGNMENT.id]
		});
		await expect(
			page.getByRole('button', { name: `Turunkan ${NO_LATE_ASSIGNMENT.title}` })
		).toBeFocused();
	});

	test('the summary counts six statuses, shows the top failure large, and filters by badge', async ({
		page
	}) => {
		await mockAssignmentTeacherApi(page);
		await openSummary(page);
		const counts = page.getByTestId('status-counts');
		for (const text of [
			'12 peserta',
			'4 sehat',
			'2 tidak sehat',
			'3 gagal build',
			'1 men-deploy',
			'1 belum dicek',
			'1 belum mulai'
		]) {
			await expect(counts).toContainText(text);
		}
		await expect(page.getByTestId('submission-counts')).toContainText('5 dikumpulkan');
		await expect(page.getByTestId('submission-counts')).toContainText('1 terlambat');
		const figures = page.getByTestId('failure-figures');
		await expect(figures).toContainText(/Deployment gagal saat build\s*2/);
		await expect(figures).toContainText(/Cek gagal, deploy berhasil\s*2/);

		const table = page.getByRole('table', { name: 'Peserta penugasan ini' });
		await expect(table.getByRole('columnheader')).toHaveText([
			'Nama',
			'NIM',
			'Status',
			'URL proyek',
			'Deployment terakhir',
			'Dikumpulkan',
			'Terlambat',
			'Aksi'
		]);
		await counts.getByRole('link', { name: '3 gagal build' }).click();
		await expect(page).toHaveURL(`${CLASS}/penugasan/${ASSIGNMENT.id}?status=failed`);
		await expect(page.getByTestId('assignment-participant-row')).toHaveCount(3);
		await expect(counts.getByRole('link', { name: '3 gagal build' })).toHaveAttribute(
			'aria-current',
			'true'
		);
		await expect(page.getByRole('heading', { name: 'Peserta: Gagal build' })).toBeVisible();
		await expect(page.locator('main')).not.toContainText(/\bnilai\b|\bskor\b/i);
	});

	test('"Periksa ulang" for one participant and for the class, with both limits', async ({
		page
	}) => {
		const { calls } = await mockAssignmentTeacherApi(page);
		await openSummary(page);
		const eko = participantNamed('eko');

		await page.getByRole('button', { name: 'Periksa ulang Eko Saputra' }).click();
		await expect(page.getByTestId('check-message')).toHaveText(
			'Cek untuk Eko Saputra diantrekan. Hasilnya muncul dalam beberapa detik.'
		);
		expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
			enrollment_id: eko.enrollment_id
		});
		await page.getByRole('button', { name: 'Periksa ulang Eko Saputra' }).click();
		await expect(page.getByTestId('check-message')).toHaveText(
			'Proyek ini baru saja dicek. Coba lagi dalam 1 menit.'
		);
		await expect(page.getByTestId('check-message')).toHaveAttribute('role', 'alert');

		await page.getByTestId('recheck-all').click();
		await expect(page.getByTestId('check-message')).toHaveText(
			'Cek diantrekan untuk 5 peserta. Dilewati: 1 tidur, 1 baru saja dicek, 4 tidak berjalan, 1 belum menautkan proyek.'
		);
		await page.getByTestId('recheck-all').click();
		await expect(page.getByTestId('check-message')).toContainText(
			'Satu putaran per 10 menit untuk satu kelas.'
		);
	});

	test('a mentor reads and asks for checks, without creating, changing, or ordering', async ({
		page
	}) => {
		await mockAssignmentTeacherApi(page, { role: 'mentor' });
		await page.goto(`${CLASS}/penugasan`);
		await expect(page.getByTestId('assignment-row')).toHaveCount(3);
		await expect(page.getByTestId('create-assignment')).toHaveCount(0);
		await expect(page.getByRole('button', { name: /^Naikkan/ })).toHaveCount(0);
		await page.getByRole('link', { name: /Deploy halaman profil/ }).click();
		await expect(page.getByTestId('status-counts')).toBeVisible();
		await expect(page.getByTestId('edit-assignment')).toHaveCount(0);
		await expect(page.getByTestId('recheck-all')).toBeVisible();
	});

	test('one participant: facts, submitted against running commit, and the check history as technical states', async ({
		page
	}) => {
		await mockAssignmentTeacherApi(page);
		const projectReads: string[] = [];
		page.on('request', (request) => {
			if (/\/api\/v1\/app\/projects\/[^/?]+$/.test(new URL(request.url()).pathname)) {
				projectReads.push(request.url());
			}
		});
		await openSummary(page);
		await page.getByRole('link', { name: 'Eko Saputra' }).click();
		await expect(page).toHaveURL(
			`${CLASS}/penugasan/${ASSIGNMENT.id}/peserta/${participantNamed('eko').enrollment_id}`
		);
		await expect(page.getByTestId('participant-badges')).toContainText('Tidak sehat');
		await expect(page.getByTestId('participant-badges')).toContainText('Dikumpulkan');
		const facts = page.getByTestId('participant-facts');
		await expect(facts).toContainText('profil-eko.sakala.app');
		await expect(facts).toContainText('Tidak bisa dijangkau di /health');
		// Repository and branch come with the progress; the project itself is not read.
		await expect(facts.getByRole('link', { name: /eko\/profil-eko/ })).toHaveAttribute(
			'href',
			'https://github.com/eko/profil-eko'
		);
		await expect(facts).toContainText('branch main');
		expect(projectReads).toEqual([]);
		await expect(page.getByTestId('check-row')).toHaveText([
			/Tidak bisa dijangkau.*Periksa ulang/,
			/Menjawab 500.*Setelah deploy/,
			/Menjawab 200.*Setelah deploy/
		]);
		await expect(facts.getByRole('link', { name: /^#2 · Berhasil/ })).toHaveAttribute(
			'href',
			/\/projects\/[^/]+\/deployments\/[^/]+$/
		);

		await page.goto(
			`${CLASS}/penugasan/${ASSIGNMENT.id}/peserta/${participantNamed('fajar').enrollment_id}`
		);
		await expect(page.getByTestId('check-row').first()).toContainText('Redirect 302 tidak diikuti');
	});

	test('changes and deletes an assignment', async ({ page }) => {
		const { calls } = await mockAssignmentTeacherApi(page);
		await openSummary(page);
		await page.getByTestId('edit-assignment').click();
		await expect(page.getByLabel('Judul')).toHaveValue(ASSIGNMENT.title);
		await expect(page.getByLabel('Path cek')).toHaveValue('/health');
		await page.getByLabel('Judul').fill('Deploy halaman profil (revisi)');
		await page.getByRole('button', { name: 'Simpan perubahan' }).click();
		await expect(
			page.getByRole('heading', { name: 'Deploy halaman profil (revisi)' })
		).toBeVisible();
		expect(calls.find((call) => call.method === 'PATCH')?.body).toMatchObject({
			title: 'Deploy halaman profil (revisi)'
		});

		await page.getByTestId('edit-assignment').click();
		await page.getByTestId('delete-assignment').click();
		await expect(page.getByTestId('delete-assignment-dialog')).toContainText(
			'Proyek peserta tetap ada'
		);
		await page.getByRole('dialog').getByRole('button', { name: 'Hapus penugasan' }).click();
		await expect(page).toHaveURL(`${CLASS}/penugasan`);
		await expect(page.getByTestId('assignment-row')).toHaveCount(2);
	});
});

test.describe('finding the class (sakala-api #236)', () => {
	test('a fresh browser, with nothing stored, still finds the class from the class seat', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, {
			stage: 'submitted',
			now: BEFORE_DUE,
			freshBrowser: true
		});
		await page.goto('/projects');
		await expect(page.getByRole('link', { name: 'Kelas', exact: true })).toHaveCount(0);
		await switcher(page).click();
		await page.getByRole('menuitemradio', { name: new RegExp(ASSIGNMENT_SEAT.name) }).click();
		await page.getByRole('link', { name: 'Kelas', exact: true }).first().click();
		await expect(page).toHaveURL(CLASS);
		await expect(page.getByTestId('participant-classroom-title')).toHaveText('Pemrograman Web A');
		await expect(page.getByTestId('my-assignment-row')).toHaveCount(3);
	});

	test('the class address opens in a fresh browser too, and the old stored key is removed', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { now: BEFORE_DUE, freshBrowser: true });
		await page.addInitScript(() =>
			localStorage.setItem('sakala.class-seats.2', '{"old-seat":"old-class"}')
		);
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByLabel('Proyek di ruang kelas')).toBeVisible();
		expect(await page.evaluate(() => localStorage.getItem('sakala.class-seats.2'))).toBeNull();
	});

	test('the header names the class once on its own pages, and the seat badge elsewhere', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { now: BEFORE_DUE });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Pemrograman Web A');
		await expect(page.getByTestId('class-seat-badge')).toHaveCount(0);
		await page.goto('/projects');
		await expect(page.getByTestId('class-seat-badge')).toContainText('Pemrograman Web A');
	});

	test('a class that ended closes linking and submitting, with one sentence each', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		const { calls } = await mockAssignmentStudentApi(page, {
			stage: 'unhealthy',
			now: BEFORE_DUE,
			classEnded: true
		});
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('change-project')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Kumpulkan' })).toBeDisabled();
		await expect(page.getByTestId('submit-note')).toHaveText(
			'Kelas ini sudah selesai, jadi proyek tidak bisa ditautkan atau dikumpulkan lagi.'
		);
		await expect(page.getByRole('button', { name: 'Kumpulkan' })).toHaveAccessibleDescription(
			/Kelas ini sudah selesai/
		);
		await page.goto(`${CLASS}/penugasan/${LAST_ASSIGNMENT.id}`);
		await expect(page.getByRole('button', { name: 'Tautkan' })).toBeDisabled();
		await expect(page.getByRole('button', { name: 'Buat proyek baru' })).toBeDisabled();
		await expect(page.getByTestId('link-closed-note')).toBeVisible();
		expect(calls.filter((call) => call.method !== 'GET')).toEqual([]);
	});
});

test.describe('participants', () => {
	test('see their assignments on the class page, from the menu of their class seat', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { stage: 'submitted', now: BEFORE_DUE });
		await page.goto('/projects');
		await page.getByRole('link', { name: 'Kelas', exact: true }).first().click();
		await expect(page).toHaveURL(CLASS);
		await expect(page.getByTestId('participant-classroom-title')).toHaveText('Pemrograman Web A');
		const rows = page.getByTestId('my-assignment-row');
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(0)).toContainText('Sehat');
		await expect(rows.nth(0)).toContainText('Dikumpulkan');
		await expect(rows.nth(1)).toContainText('Men-deploy');
		await expect(rows.nth(2)).toContainText('Belum mulai');
		await expect(page.getByTestId('classroom-tabs')).toHaveCount(0);
	});

	test('link a project and submit while the check is still pending', async ({ page }) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		const { calls } = await mockAssignmentStudentApi(page, { now: BEFORE_DUE });
		await page.goto(CLASS);
		await page.getByRole('link', { name: ASSIGNMENT.title }).click();
		await expect(page.getByTestId('step-template')).toHaveAttribute('aria-current', 'step');
		await expect(page.getByRole('link', { name: /Buka template di GitHub/ })).toHaveAttribute(
			'href',
			'https://github.com/gmedia/sakala-examples/generate'
		);
		// The description is text: its line breaks stay, nothing in it is parsed.
		await expect(page.getByTestId('assignment-description')).toHaveCSS('white-space', 'pre-line');

		await page.getByLabel('Proyek di ruang kelas').selectOption({ label: 'Profil Dewi' });
		await page.getByRole('button', { name: 'Tautkan' }).click();
		await expect(page.getByTestId('linked-project')).toContainText('Profil Dewi');
		await expect(page.getByTestId('step-deploy')).toContainText('Belum dicek');
		await expect(page.getByTestId('submit-note')).toHaveText(
			'Cek belum selesai. Hasilnya menyusul setelah dikumpulkan.'
		);
		await page.getByRole('button', { name: 'Kumpulkan' }).click();
		await expect(page.getByTestId('submitted-info')).toContainText('commit 4b1e8d2');
		await expect(page.getByTestId('step-submit')).toHaveAttribute('data-state', 'done');
		expect(
			calls
				.filter((call) => call.method !== 'GET')
				.map((call) => `${call.method} ${call.path.split('/').at(-1)}`)
		).toEqual(['PUT project', 'POST submission']);
	});

	test('keep "Kumpulkan" open while the check fails, with one sentence', async ({ page }) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { stage: 'unhealthy', now: BEFORE_DUE });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('last-check')).toHaveText('Menjawab 500 di /health');
		await expect(page.getByTestId('submit-note')).toContainText('Cek terakhir gagal');
		await expect(page.getByRole('button', { name: 'Kumpulkan' })).toBeEnabled();
	});

	test('submit late after the due date, marked Terlambat', async ({ page }) => {
		await page.clock.setFixedTime(AFTER_FIRST_DUE);
		await mockAssignmentStudentApi(page, { stage: 'submitted', now: AFTER_FIRST_DUE });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await expect(page.getByTestId('submit-note')).toHaveText(
			'Tenggat sudah lewat, jadi pengumpulan ini ditandai terlambat.'
		);
		await page.getByRole('button', { name: 'Kumpulkan lagi' }).click();
		await expect(page.getByTestId('submitted-info')).toContainText('Terlambat');
	});

	test('past a due date that takes no late work: the button closes, and ASSIGNMENT_PAST_DUE is explained', async ({
		page
	}) => {
		await page.clock.setFixedTime(AFTER_SECOND_DUE);
		await mockAssignmentStudentApi(page, { stage: 'submitted', now: AFTER_SECOND_DUE });
		await openStudentAssignment(page, NO_LATE_ASSIGNMENT.id);
		await expect(page.getByRole('button', { name: 'Kumpulkan' })).toBeDisabled();
		await expect(page.getByTestId('submit-note')).toContainText(
			'tidak menerima pengumpulan terlambat'
		);
	});

	test('a server clock past the due date answers ASSIGNMENT_PAST_DUE, said in Console words', async ({
		page
	}) => {
		// The page still thinks it is before the due date; the API already passed it.
		await page.clock.setFixedTime(new Date('2026-12-15T23:59:00+07:00'));
		await mockAssignmentStudentApi(page, { stage: 'submitted', now: AFTER_SECOND_DUE });
		await openStudentAssignment(page, NO_LATE_ASSIGNMENT.id);
		await page.getByRole('button', { name: 'Kumpulkan' }).click();
		await expect(page.getByTestId('submit-error')).toContainText(
			'sudah lewat, dan pengajar tidak menerima pengumpulan terlambat. Pengumpulan sebelumnya tetap tersimpan.'
		);
	});

	test('a project linked elsewhere names the other assignment (ASSIGNMENT_PROJECT_TAKEN)', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { stage: 'submitted', now: BEFORE_DUE });
		await page.goto(CLASS);
		await page.getByRole('link', { name: LAST_ASSIGNMENT.title }).click();
		await page.getByLabel('Proyek di ruang kelas').selectOption({ label: 'Profil Dewi' });
		await page.getByRole('button', { name: 'Tautkan' }).click();
		await expect(page.getByTestId('link-error')).toContainText(
			'Proyek ini sudah ditautkan ke penugasan "Deploy halaman profil".'
		);
	});

	test('an ended class refuses linking and submitting with CLASSROOM_ARCHIVED', async ({
		page
	}) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, { now: BEFORE_DUE, ended: true });
		await openStudentAssignment(page, ASSIGNMENT.id);
		await page.getByRole('button', { name: 'Tautkan' }).click();
		await expect(page.getByTestId('link-error')).toContainText('Kelas ini sudah selesai');
	});

	test('render a description with markup as text', async ({ page }) => {
		await page.clock.setFixedTime(BEFORE_DUE);
		await mockAssignmentStudentApi(page, {
			now: BEFORE_DUE,
			first: { description: '<img src=x onerror="alert(1)">\nBaris kedua' }
		});
		await openStudentAssignment(page, ASSIGNMENT.id);
		const description = page.getByTestId('assignment-description');
		await expect(description).toContainText('<img src=x onerror="alert(1)">');
		await expect(description.locator('img')).toHaveCount(0);
	});
});

test.describe('by keyboard', () => {
	async function tabTo(page: Page, name: RegExp, limit = 60) {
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
		test(`a teacher filters the summary and asks a check without a mouse at ${width} px`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 900 });
			await page.clock.setFixedTime(BEFORE_DUE);
			await mockAssignmentTeacherApi(page);
			await openSummary(page);
			await tabTo(page, /^2\s*tidak sehat$/);
			await page.keyboard.press('Enter');
			await expect(page).toHaveURL(/status=unhealthy$/);
			await expect(page.getByTestId('assignment-participant-row')).toHaveCount(2);
			await tabTo(page, /^Periksa ulang Eko Saputra$/);
			await page.keyboard.press('Enter');
			await expect(page.getByTestId('check-message')).toContainText('diantrekan');
		});

		test(`a participant links and submits without a mouse at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.clock.setFixedTime(BEFORE_DUE);
			await mockAssignmentStudentApi(page, { now: BEFORE_DUE });
			await openStudentAssignment(page, ASSIGNMENT.id);
			await tabTo(page, /^Proyek di ruang kelas$/);
			// Typing picks an option of a closed select, as on every desktop browser.
			await page.keyboard.type('Profil');
			await tabTo(page, /^Tautkan$/);
			await page.keyboard.press('Enter');
			await expect(page.getByTestId('linked-project')).toContainText('Profil Dewi');
			await tabTo(page, /^Kumpulkan$/);
			await page.keyboard.press('Enter');
			await expect(page.getByTestId('submitted-info')).toBeVisible();
		});
	}
});

/**
 * Screenshots for the pull request, with the rendered HTML of each, written only when
 * LEARN_SCREENSHOTS names a folder, so CI does not keep files nobody reads.
 */
const SHOTS = process.env.LEARN_SCREENSHOTS;

test.describe('assignment screenshots', () => {
	test.skip(!SHOTS, 'Only when LEARN_SCREENSHOTS names a folder.');

	for (const [name, open] of Object.entries(ASSIGNMENT_PAGES)) {
		for (const width of [1440, 320]) {
			test(`${name} at ${width} px`, async ({ page }) => {
				mkdirSync(`${SHOTS}/html`, { recursive: true });
				await page.setViewportSize({ width, height: 900 });
				await open(page);
				await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
				const height = await page.evaluate(() =>
					Math.max(
						document.documentElement.scrollHeight,
						(document.querySelector('main')?.scrollHeight ?? 0) + 120
					)
				);
				await page.setViewportSize({ width, height: Math.min(Math.max(height, 900), 6000) });
				await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
				writeFileSync(`${SHOTS}/html/${name}-${width}.html`, await page.content());
			});
		}
	}
});
