import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { parseParticipantPage } from '$lib/api/resources/classroom-roster';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import ParticipantsTable from './ParticipantsTable.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
const rows = parseParticipantPage(getLearnFixture('participants').body).data;
const table = () => page.getByRole('table', { name: 'Daftar peserta kelas' });
const rowOf = (name: string) => table().getByRole('row').filter({ hasText: name });

describe('ParticipantsTable', () => {
	it('lists every row with its status in words, and the NIM when the class asks', async () => {
		render(ParticipantsTable, { rows, showStudentNumber: true, canManage: false });
		await expect.element(table().getByRole('columnheader', { name: 'NIM' })).toBeVisible();
		await expect.element(rowOf('Gita Permata')).toHaveTextContent('Kedaluwarsa');
		await expect.element(rowOf('Dewi Anggraini')).toHaveTextContent('Aktif');
		await expect.element(rowOf('Ani Lestari')).toHaveTextContent('Diundang');
		await expect.element(rowOf('Akun dihapus')).toHaveTextContent('Keluar');
		await expect.element(rowOf('Ani Lestari')).toHaveTextContent('2207411002');
	});

	it('shows the CSV address only on CSV rows, and the accepting account without its email', async () => {
		render(ParticipantsTable, { rows, showStudentNumber: false, canManage: false });
		await expect
			.element(table().getByRole('columnheader', { name: 'NIM' }))
			.not.toBeInTheDocument();
		await expect.element(rowOf('Dewi Anggraini')).toHaveTextContent('Lewat tautan');
		const citra = rowOf('Citra Maharani');
		await expect.element(citra).toHaveTextContent('citra.m@mhs.kampus.ac.id');
		await expect.element(citra).toHaveTextContent('Citra M.');
		await expect.element(citra).toHaveTextContent('@citradev · GitHub citra-dev');
		await expect.element(citra).not.toHaveTextContent('gmail');
		await expect.element(rowOf('Ani Lestari')).toHaveTextContent('Belum diterima');
	});

	it('gives teachers send again and revoke on open invitations only', async () => {
		const onResend = vi.fn();
		const onRevoke = vi.fn();
		render(ParticipantsTable, {
			rows,
			showStudentNumber: true,
			canManage: true,
			onResend,
			onRevoke
		});
		await expect
			.element(page.getByRole('button', { name: /^Kirim ulang undangan/ }).first())
			.toBeVisible();
		expect(page.getByRole('button', { name: /^Kirim ulang undangan/ }).elements()).toHaveLength(3);
		expect(page.getByRole('button', { name: /^Cabut undangan/ }).elements()).toHaveLength(3);
		await expect
			.element(rowOf('Dewi Anggraini').getByRole('button', { name: /Kirim ulang/ }))
			.not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Kirim ulang undangan untuk Gita Permata' }).click();
		expect(onResend).toHaveBeenCalledWith(expect.objectContaining({ status: 'expired' }));
		await page.getByRole('button', { name: 'Cabut undangan untuk Ani Lestari' }).click();
		expect(onRevoke).toHaveBeenCalledWith(
			expect.objectContaining({ invited_name: 'Ani Lestari' }),
			expect.any(HTMLElement)
		);
	});

	it('shows no management buttons to a mentor', async () => {
		render(ParticipantsTable, { rows, showStudentNumber: true, canManage: false });
		await expect.element(rowOf('Ani Lestari')).toBeVisible();
		expect(page.getByRole('button', { name: /Kirim ulang|Cabut/ }).elements()).toHaveLength(0);
	});

	it('holds the buttons of the row with a request on its way', async () => {
		const [gita] = rows;
		render(ParticipantsTable, {
			rows,
			showStudentNumber: true,
			canManage: true,
			busyId: gita.id
		});
		await expect
			.element(page.getByRole('button', { name: 'Kirim ulang undangan untuk Gita Permata' }))
			.toBeDisabled();
		await expect
			.element(page.getByRole('button', { name: 'Kirim ulang undangan untuk Ani Lestari' }))
			.toBeEnabled();
	});

	it('opens the class seat of an active participant', async () => {
		const onOpenSeat = vi.fn();
		render(ParticipantsTable, { rows, showStudentNumber: true, canManage: false, onOpenSeat });
		await page.getByRole('button', { name: 'Buka ruang Dewi Anggraini' }).click();
		expect(onOpenSeat).toHaveBeenCalledWith(
			expect.objectContaining({ seat_workspace_id: rows[1].seat_workspace_id })
		);
	});

	it('lets a teacher take an active participant out, and marks a removed one with its date', async () => {
		const withRemoved = parseParticipantPage(
			getLearnFixture('participants-with-removed').body
		).data;
		const onRemove = vi.fn();
		const onOpenSeat = vi.fn();
		render(ParticipantsTable, {
			rows: withRemoved,
			showStudentNumber: true,
			canManage: false,
			canRemove: true,
			onRemove,
			onOpenSeat
		});
		const eko = rowOf('Eko Saputra');
		await expect.element(eko).toHaveTextContent('Dikeluarkan');
		await expect.element(eko).toHaveTextContent(/Ruangnya dihapus 16 Desember 2026/);
		// A removed seat is still open to its staff until it is deleted; nobody is taken out twice.
		await expect.element(eko.getByRole('button', { name: 'Buka ruang Eko Saputra' })).toBeVisible();
		await expect.element(eko.getByRole('button', { name: /Keluarkan/ })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Keluarkan Dewi Anggraini dari kelas' }).click();
		expect(onRemove).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'active' }),
			expect.any(HTMLElement)
		);
	});

	it('offers no Keluarkan to a mentor', async () => {
		const withRemoved = parseParticipantPage(
			getLearnFixture('participants-with-removed').body
		).data;
		render(ParticipantsTable, { rows: withRemoved, showStudentNumber: true, canManage: false });
		await expect.element(rowOf('Dewi Anggraini')).toBeVisible();
		expect(page.getByRole('button', { name: /^Keluarkan/ }).elements()).toHaveLength(0);
	});
});
