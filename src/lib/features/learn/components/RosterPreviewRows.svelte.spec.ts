import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { parseRosterPreview } from '$lib/api/resources/classroom-roster';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import { groupRosterRows } from '../roster';
import RosterPreviewRows from './RosterPreviewRows.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
const preview = parseRosterPreview(getLearnFixture('roster-preview-mixed').body);
const groups = groupRosterRows(preview);
const table = (name: string) => page.getByRole('table', { name });

describe('RosterPreviewRows', () => {
	it('numbers rows like the spreadsheet and says why each has a problem', async () => {
		render(RosterPreviewRows, {
			rows: groups.invalid,
			allRows: preview.rows,
			caption: 'Baris bermasalah',
			showStudentNumber: true,
			showIssues: true
		});
		const invalid = table('Baris bermasalah');
		await expect.element(invalid.getByRole('columnheader', { name: 'Alasan' })).toBeVisible();
		await expect
			.element(invalid.getByRole('row').filter({ hasText: 'Eko Prasetyo' }))
			.toHaveTextContent('Alamat email tidak valid');
		await expect
			.element(invalid.getByRole('row').filter({ hasText: 'Indah Sari' }))
			.toHaveTextContent('Email sama dengan baris 10');
		await expect
			.element(invalid.getByRole('row').filter({ hasText: 'Kartika Dewi' }))
			.toHaveTextContent('NIM ini sudah dipakai peserta lain');
		await expect
			.element(invalid.getByRole('row').filter({ hasText: 'fani@mhs.kampus.ac.id' }))
			.toHaveTextContent(/Baris\s*7.*\(kosong\).*Nama kosong/);
	});

	it('shows an invisible mark instead of letting it reverse the name', async () => {
		render(RosterPreviewRows, {
			rows: groups.invalid,
			allRows: preview.rows,
			caption: 'Baris bermasalah',
			showStudentNumber: true,
			showIssues: true
		});
		const joko = table('Baris bermasalah').getByRole('row').filter({ hasText: 'Joko' });
		await expect.element(joko).toHaveTextContent('Joko⟨U+202E⟩Susilo');
		await expect.element(joko).toHaveTextContent('karakter tak terlihat');
	});

	it('lists ready rows without a reason column', async () => {
		render(RosterPreviewRows, {
			rows: groups.ready,
			allRows: preview.rows,
			caption: 'Baris siap diundang',
			showStudentNumber: false,
			showIssues: false
		});
		const ready = table('Baris siap diundang');
		await expect
			.element(ready.getByRole('columnheader', { name: 'Alasan' }))
			.not.toBeInTheDocument();
		await expect.element(ready.getByRole('columnheader', { name: 'NIM' })).not.toBeInTheDocument();
		expect(ready.getByRole('row').elements()).toHaveLength(groups.ready.length + 1);
		await expect.element(ready).toHaveTextContent('ani.lestari@mhs.kampus.ac.id');
	});
});
