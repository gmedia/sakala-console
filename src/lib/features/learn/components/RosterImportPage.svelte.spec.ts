import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import { parseClassroom } from '$lib/api/resources/classrooms';
import {
	importClassroomRoster,
	parseRosterImport,
	parseRosterPreview,
	previewClassroomRoster
} from '$lib/api/resources/classroom-roster';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import RosterImportPage from './RosterImportPage.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn().mockResolvedValue(undefined) }));
vi.mock('$lib/api/resources/classroom-roster', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/classroom-roster')>()),
	previewClassroomRoster: vi.fn(),
	importClassroomRoster: vi.fn()
}));

const classroom = parseClassroom(getLearnFixture('classroom-show-invited').body);
const preview = (name: string) => parseRosterPreview(getLearnFixture(name).body);
const csv = () =>
	new File(['nama;email;nim\nAni;ani@x.test;1\n'], 'siakad.csv', { type: 'text/csv' });

const open = () =>
	render(QueryTestHost, { props: { component: RosterImportPage, props: { classroom } } });
const upload = async (file = csv()) => {
	await userEvent.upload(page.getByLabelText('Pilih file CSV'), file);
};
const confirm = () => page.getByRole('button', { name: /^Undang \d+ peserta$/ });

beforeEach(() => {
	vi.mocked(previewClassroomRoster).mockReset();
	vi.mocked(importClassroomRoster).mockReset();
	vi.mocked(goto).mockClear();
});

describe('RosterImportPage', () => {
	it('states the format before asking for a file', async () => {
		open();
		const format = page.getByTestId('roster-format');
		await expect.element(format).toHaveTextContent('nama, email, nim');
		await expect.element(format).toHaveTextContent('Koma atau titik koma');
		await expect.element(format).toHaveTextContent('UTF-8');
		await expect.element(format).toHaveTextContent('200 baris, 256 KB');
		await expect.element(page.getByRole('button', { name: 'Unduh contoh CSV' })).toBeVisible();
	});

	it('checks the file, then splits the rows into ready, skipped, and with problems', async () => {
		vi.mocked(previewClassroomRoster).mockResolvedValue(preview('roster-preview-mixed'));
		open();
		await upload();
		await expect.element(page.getByTestId('roster-counts')).toHaveTextContent(/4\s*siap/);
		await expect.element(page.getByTestId('roster-counts')).toHaveTextContent(/1\s*dilewati/);
		await expect.element(page.getByTestId('roster-counts')).toHaveTextContent(/12\s*bermasalah/);
		await expect.element(page.getByRole('heading', { name: 'Hasil pemeriksaan' })).toHaveFocus();
		await expect
			.element(page.getByText('siakad.csv · 17 baris · pemisah titik koma'))
			.toBeVisible();
		await expect.element(page.getByRole('table', { name: 'Baris bermasalah' })).toBeVisible();
		await expect.element(page.getByRole('table', { name: 'Baris siap diundang' })).toBeVisible();
		await expect.element(confirm()).toHaveTextContent('Undang 4 peserta');
	});

	it('sends the same file again to invite, then opens the roster', async () => {
		vi.mocked(previewClassroomRoster).mockResolvedValue(preview('roster-preview'));
		vi.mocked(importClassroomRoster).mockResolvedValue(
			parseRosterImport(getLearnFixture('roster-import').body)
		);
		open();
		const file = csv();
		await upload(file);
		await confirm().click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/kelas/${classroom.id}/peserta`));
		expect(importClassroomRoster).toHaveBeenCalledTimes(1);
		expect(vi.mocked(importClassroomRoster).mock.calls[0]).toEqual([classroom.id, file]);
	});

	it('explains the daily email limit, with what remaining means, and invites nobody', async () => {
		vi.mocked(previewClassroomRoster).mockResolvedValue(preview('roster-preview'));
		vi.mocked(importClassroomRoster).mockRejectedValue(
			errorFromLearnFixture('roster-import-rate-limited')
		);
		open();
		await upload();
		await confirm().click();
		const error = page.getByTestId('roster-import-error');
		await expect.element(error).toHaveTextContent('hanya cukup untuk 2 dari 3 email');
		await expect.element(error).toHaveTextContent('tidak ada yang diundang');
		expect(goto).not.toHaveBeenCalled();
	});

	it('holds the import when the ready rows do not fit, and says why', async () => {
		vi.mocked(previewClassroomRoster).mockResolvedValue(preview('roster-preview-not-fit'));
		open();
		await upload();
		await expect.element(confirm()).toBeDisabled();
		await expect
			.element(page.getByTestId('roster-cannot-import'))
			.toHaveTextContent('1 tempat lagi untuk 2 baris siap');
	});

	it('says what is wrong with a file the API cannot read, and stays on the upload', async () => {
		vi.mocked(previewClassroomRoster).mockRejectedValue(
			errorFromLearnFixture('roster-invalid-encoding')
		);
		open();
		await upload();
		await expect.element(page.getByTestId('roster-file-error')).toHaveTextContent('CSV UTF-8');
		await expect.element(page.getByTestId('roster-file-error')).toHaveTextContent('siakad.csv');
		await expect.element(page.getByLabelText('Pilih file CSV')).toBeInTheDocument();
	});

	it('refuses an empty file without sending it', async () => {
		open();
		await upload(new File([], 'kosong.csv', { type: 'text/csv' }));
		await expect.element(page.getByTestId('roster-file-error')).toHaveTextContent('kosong');
		expect(previewClassroomRoster).not.toHaveBeenCalled();
	});
});
