import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { parseAssignmentParticipantPage } from '$lib/api/resources/assignments';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import AssignmentParticipantsTable from './AssignmentParticipantsTable.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
const rows = parseAssignmentParticipantPage(getLearnFixture('assignment-participants').body).data;
const table = () => page.getByRole('table', { name: 'Peserta penugasan ini' });
const rowOf = (name: string) => table().getByRole('row').filter({ hasText: name });
const hrefOf = (row: { enrollment_id: string }) => `/peserta/${row.enrollment_id}`;

describe('AssignmentParticipantsTable', () => {
	it('shows every column of design §7, the NIM when the class asks, and statuses in words', async () => {
		render(AssignmentParticipantsTable, { rows, showStudentNumber: true, hrefOf });
		await expect.element(table().getByRole('columnheader').first()).toHaveTextContent('Nama');
		expect(
			table()
				.getByRole('columnheader')
				.elements()
				.map((cell) => cell.textContent?.trim())
		).toEqual([
			'Nama',
			'NIM',
			'Status',
			'URL proyek',
			'Deployment terakhir',
			'Dikumpulkan',
			'Terlambat'
		]);
		await expect.element(rowOf('Dewi Anggraini')).toHaveTextContent('Sehat');
		await expect.element(rowOf('Dewi Anggraini')).toHaveTextContent('Terlambat');
		await expect.element(rowOf('Dewi Anggraini')).toHaveTextContent('profil-dewi.sakala.app');
		await expect.element(rowOf('Eko Saputra')).toHaveTextContent('Tidak sehat');
		await expect.element(rowOf('Indah Sari')).toHaveTextContent('Gagal build · Timeout');
		await expect.element(rowOf('Joko Susilo')).toHaveTextContent('Men-deploy');
		await expect.element(rowOf('Kartika Dewi')).toHaveTextContent('Belum dicek');
		await expect.element(rowOf('Lukman Hakim')).toHaveTextContent('Belum mulai');
		await expect.element(rowOf('Lukman Hakim')).toHaveTextContent('Belum ada proyek');
		await expect.element(rowOf('Ani Lestari')).toHaveTextContent('2207411002');
	});

	it('links each name to the participant page, and never shows a grade', async () => {
		render(AssignmentParticipantsTable, { rows, showStudentNumber: false, hrefOf });
		await expect
			.element(table().getByRole('columnheader', { name: 'NIM' }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('link', { name: 'Eko Saputra' }))
			.toHaveAttribute('href', hrefOf(rows.find((row) => row.account?.username === 'eko')!));
		await expect.element(table()).not.toHaveTextContent(/nilai|skor/i);
	});

	it('asks for one check per row, and not for a participant without a project', async () => {
		const onRecheck = vi.fn();
		render(AssignmentParticipantsTable, { rows, showStudentNumber: true, hrefOf, onRecheck });
		await page.getByRole('button', { name: 'Periksa ulang Eko Saputra' }).click();
		expect(onRecheck).toHaveBeenCalledWith(
			expect.objectContaining({ account: expect.objectContaining({ username: 'eko' }) })
		);
		await expect
			.element(page.getByRole('button', { name: 'Periksa ulang Lukman Hakim' }))
			.toBeDisabled();
	});

	it('shows the asking row as busy', async () => {
		const eko = rows.find((row) => row.account?.username === 'eko')!;
		render(AssignmentParticipantsTable, {
			rows,
			showStudentNumber: true,
			hrefOf,
			onRecheck: vi.fn(),
			busyId: eko.enrollment_id
		});
		await expect.element(rowOf('Eko Saputra').getByRole('button')).toHaveTextContent('Meminta...');
	});
});
