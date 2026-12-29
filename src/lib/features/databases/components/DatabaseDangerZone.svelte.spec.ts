import { apiErrorFromResponse } from '$lib/api/errors';
import { QueryClient } from '@tanstack/svelte-query';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { goto } from '$app/navigation';
import {
	deleteDatabase,
	parseDatabase,
	parseDatabaseList,
	type Database
} from '$lib/api/resources/databases';
import {
	getDatabaseExportState,
	parseDatabaseExportState
} from '$lib/api/resources/database-exports';
import { getExportFixture } from '$lib/testing/database-export-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { errorFromDatabaseFixture, getDatabaseFixture } from '$lib/testing/database-fixtures';
import DatabaseDangerZone from './DatabaseDangerZone.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn().mockResolvedValue(undefined) }));
vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/api/resources/database-exports', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/database-exports')>()),
	getDatabaseExportState: vi.fn()
}));
vi.mock('$lib/api/resources/databases', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/databases')>()),
	deleteDatabase: vi.fn()
}));

const all = parseDatabaseList(getDatabaseFixture('databases').body);
const attached = all.find((database) => database.projects.length > 0)!;
const free = all.find((database) => database.name === 'analitik')!;
const deleting = parseDatabase(getDatabaseFixture('database-delete').body);

const renderCard = (database: Database, showsExport?: boolean, client?: QueryClient) =>
	render(QueryTestHost, {
		props: {
			component: DatabaseDangerZone,
			props: { database, workspaceId: 'ws-1', showsExport },
			client
		}
	});

beforeEach(() => {
	vi.mocked(deleteDatabase).mockReset();
	vi.mocked(getDatabaseExportState).mockReset();
	vi.mocked(goto).mockClear();
});

describe('DatabaseDangerZone', () => {
	it('blocks deleting while projects are attached, and says which', async () => {
		renderCard(attached);
		await expect.element(page.getByTestId('delete-database')).toBeDisabled();
		await expect
			.element(page.getByTestId('delete-blocked'))
			.toHaveTextContent(
				`Masih dipasang ke ${attached.projects[0].name}. Lepas dari semua proyek dulu`
			);
	});

	it('deletes only after the name is typed, then returns to the list', async () => {
		vi.mocked(deleteDatabase).mockResolvedValue(deleting);
		renderCard(free);
		await page.getByTestId('delete-database').click();

		const dialog = page.getByRole('dialog', { name: `Hapus ${free.name}?` });
		const confirm = dialog.getByRole('button', { name: 'Hapus database ini' });
		await expect.element(confirm).toBeDisabled();
		await expect.element(dialog.getByLabelText(/untuk konfirmasi/)).toHaveFocus();
		await dialog.getByLabelText(/untuk konfirmasi/).fill(free.name);
		await confirm.click();

		expect(deleteDatabase).toHaveBeenCalledWith('ws-1', free.id);
		expect(goto).toHaveBeenCalledWith('/databases');
	});

	it('explains a refusal from the API in the dialog', async () => {
		vi.mocked(deleteDatabase).mockRejectedValue(errorFromDatabaseFixture('database-delete-in-use'));
		renderCard(free);
		await page.getByTestId('delete-database').click();
		const dialog = page.getByRole('dialog', { name: `Hapus ${free.name}?` });
		await dialog.getByLabelText(/untuk konfirmasi/).fill(free.name);
		await dialog.getByRole('button', { name: 'Hapus database ini' }).click();
		await expect
			.element(dialog.getByRole('alert'))
			.toHaveTextContent(/Lepas dulu dari semua proyek/);
	});
});

describe('the way to the contents before deleting', () => {
	const answer = (name: string) =>
		vi
			.mocked(getDatabaseExportState)
			.mockResolvedValue(parseDatabaseExportState(getExportFixture(name).body));
	const pointer = () => page.getByTestId('delete-export-pointer');

	it('closes the dialog and moves the focus to the export section', async () => {
		answer('status-none');
		// Stands in for the section's heading, which another component draws.
		const heading = document.createElement('h2');
		heading.id = 'database-export-title';
		heading.tabIndex = -1;
		document.body.append(heading);

		renderCard(free, true);
		await page.getByTestId('delete-database').click();
		await expect.element(pointer()).toHaveTextContent(/ikut terhapus bersama database/);
		await pointer().getByRole('button', { name: 'Unduh isi database dulu' }).click();

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await expect.element(heading).toHaveFocus();
		expect(deleteDatabase).not.toHaveBeenCalled();
		heading.remove();
	});

	it('only says what goes to someone who may not ask for an export', async () => {
		answer('status-member');
		renderCard(free, true);
		await vi.waitFor(() => expect(getDatabaseExportState).toHaveBeenCalled());
		await page.getByTestId('delete-database').click();
		await expect.element(page.getByTestId('delete-dialog')).toBeVisible();
		await expect.element(pointer()).toHaveTextContent(/Ekspor terakhir diminta .*\(siap\)\./);
		await expect.element(pointer()).toHaveTextContent(/ikut terhapus bersama database/);
		await expect.element(pointer().getByRole('button')).not.toBeInTheDocument();
	});

	it('goes away when exports went off after the page was read', async () => {
		answer('status-none');
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		renderCard(free, true, client);
		await page.getByTestId('delete-database').click();
		await expect.element(pointer()).toBeVisible();
		vi.mocked(getDatabaseExportState).mockRejectedValue(apiErrorFromResponse(404));
		await client.invalidateQueries();
		await expect.element(pointer()).not.toBeInTheDocument();
	});

	it('asks nothing and offers nothing while exports are off', async () => {
		renderCard(free);
		await page.getByTestId('delete-database').click();
		await expect.element(page.getByTestId('delete-dialog')).toBeVisible();
		await expect.element(pointer()).not.toBeInTheDocument();
		expect(getDatabaseExportState).not.toHaveBeenCalled();
	});
});
