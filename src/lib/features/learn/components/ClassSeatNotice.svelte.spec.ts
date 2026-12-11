import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { parseWorkspaceList } from '$lib/api/resources/workspaces';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import ClassSeatNotice from './ClassSeatNotice.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));

const seats = (name: string) =>
	parseWorkspaceList(getLearnFixture(name).body).filter(
		(workspace) => workspace.type === 'class_seat'
	);

describe('ClassSeatNotice', () => {
	it('says the class ended, when the seat goes, and how to move a project', async () => {
		const ended = seats('workspaces-student-ended').find(
			(workspace) => workspace.classroom?.status === 'archived'
		);
		render(ClassSeatNotice, { classroom: ended?.classroom ?? null });
		const notice = page.getByTestId('class-seat-notice');
		await expect.element(notice).toHaveAttribute('data-kind', 'ended');
		await expect.element(notice.getByRole('heading', { name: 'Kelas selesai' })).toBeVisible();
		await expect.element(notice).toHaveTextContent('dihapus 5 Januari 2027');
		await page.getByText('Cara memindahkan proyek').click();
		await expect.element(notice).toHaveTextContent('Pindahkan ke workspace pribadi');
	});

	it('tells a removed participant, with the date of their seat', async () => {
		const [removed] = seats('workspaces-student-removed');
		render(ClassSeatNotice, { classroom: removed.classroom });
		await expect
			.element(page.getByRole('heading', { name: 'Kamu dikeluarkan dari kelas ini' }))
			.toBeVisible();
		await expect
			.element(page.getByTestId('class-seat-notice'))
			.toHaveTextContent('dihapus 16 Desember 2026');
	});

	it('stays away from a seat whose class runs on', async () => {
		render(ClassSeatNotice, {
			classroom: {
				id: 'c',
				name: 'Kelas',
				status: 'active',
				ends_at: '2099-01-01T00:00:00Z',
				purge_at: null,
				seat_status: 'active',
				seat_deletes_at: null
			}
		});
		await expect.element(page.getByTestId('class-seat-notice')).not.toBeInTheDocument();
	});
});
