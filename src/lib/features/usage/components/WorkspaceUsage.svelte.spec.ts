import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getWorkspaceQuotas, getWorkspaceUsage } from '$lib/api/resources/usage';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import {
	errorFromUsageFixture,
	quotasFixture,
	usageFixture,
	usageLimitsFixture
} from '$lib/testing/usage-fixtures';
import WorkspaceUsage from './WorkspaceUsage.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/api/resources/usage', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/usage')>()),
	getWorkspaceQuotas: vi.fn(),
	getWorkspaceUsage: vi.fn()
}));

const show = (props: Record<string, unknown> = {}) =>
	render(QueryTestHost, {
		props: {
			component: WorkspaceUsage,
			props: {
				workspaceId: 'w1',
				scope: 'app',
				limits: usageLimitsFixture(),
				period: 30,
				canAct: true,
				projectHref: (id: string) => `/projects/${id}`,
				...props
			}
		}
	});
const history = () => page.getByTestId('usage-history');
const chart = (id: string) => page.getByTestId(`usage-chart-${id}`);

beforeEach(() => {
	vi.mocked(getWorkspaceQuotas).mockReset().mockResolvedValue(quotasFixture());
	vi.mocked(getWorkspaceUsage).mockReset().mockResolvedValue(usageFixture());
});

describe('limits', () => {
	it('leads with whether anything needs attention, then says what stops where', async () => {
		await show({ advice: { text: 'Butuh lebih?' } });
		await expect
			.element(page.getByTestId('usage-quotas-summary'))
			.toHaveTextContent('3 batas sudah penuh, 2 hampir penuh.');
		await expect.element(page.getByTestId('usage-quotas-advice')).toHaveTextContent('Butuh lebih?');
		await expect
			.element(page.getByTestId('quota-projects'))
			.toHaveTextContent(
				/4 dari 5\s+hampir penuh\s+Kalau penuh: proyek baru tidak bisa dibuat\.\s+Hapus proyek/
			);
		await expect
			.element(page.getByRole('meter', { name: 'Isi bucket foto-produk' }))
			.toHaveAttribute('aria-valuetext', '231 MB dari 256 MB, 90%');
	});

	it('tells a class seat that its class limits builds too', async () => {
		vi.mocked(getWorkspaceQuotas).mockResolvedValue(quotasFixture('quotas-class-seat'));
		await show({ isSeat: true });
		await expect
			.element(page.getByTestId('quota-builds_per_hour'))
			.toHaveTextContent('Kelas punya batas build sendiri');
	});

	it('links a bucket to its page in this workspace', async () => {
		await show();
		await expect
			.element(page.getByRole('link', { name: 'foto-produk' }))
			.toHaveAttribute('href', expect.stringMatching(/\/buckets\/[^?]+\?workspace=w1$/));
	});

	it('tells a viewer what stops, not to go and delete something', async () => {
		await show({ canAct: false });
		await expect
			.element(page.getByTestId('quota-projects'))
			.toHaveTextContent('proyek baru tidak bisa dibuat');
		await expect.element(page.getByTestId('quota-projects')).not.toHaveTextContent('Hapus proyek');
	});

	it('stays calm in a workspace with room, without the advice', async () => {
		vi.mocked(getWorkspaceQuotas).mockResolvedValue(quotasFixture('quotas-unused'));
		await show({ advice: { text: 'Butuh lebih?' } });
		await expect
			.element(page.getByTestId('usage-quotas-summary'))
			.toHaveTextContent('Semua masih di bawah batas.');
		await expect.element(page.getByTestId('usage-quotas-advice')).not.toBeInTheDocument();
	});

	it('offers another try when they cannot be read, and still shows the days', async () => {
		vi.mocked(getWorkspaceQuotas).mockRejectedValueOnce(errorFromUsageFixture('usage-forbidden'));
		await show();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Batas workspace belum bisa');
		await expect.element(history()).toBeVisible();
		await page.getByRole('button', { name: 'Coba lagi' }).click();
		await expect.element(page.getByTestId('usage-quotas')).toBeVisible();
	});
});

describe('while metering is off', () => {
	it('shows the limits only, and does not ask for days', async () => {
		await show({ limits: usageLimitsFixture('pilot-limits-off') });
		await expect.element(page.getByTestId('usage-quotas')).toBeVisible();
		await expect.element(history()).not.toBeInTheDocument();
		expect(getWorkspaceUsage).not.toHaveBeenCalled();
	});

	it('drops the days without an error when it was turned off a moment ago', async () => {
		vi.mocked(getWorkspaceUsage).mockRejectedValue(errorFromUsageFixture('usage-off'));
		await show();
		await expect.element(page.getByTestId('usage-quotas')).toBeVisible();
		await expect.element(page.getByText('Memuat pemakaian per hari')).not.toBeInTheDocument();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});
});

describe('days', () => {
	it('sums the period in hours and minutes, as a lower bound when days are incomplete', async () => {
		await show();
		await expect
			.element(page.getByTestId('usage-totals'))
			.toHaveTextContent(
				/Container web\s*paling sedikit\s*1\.025 jam\s*Container worker\s*paling sedikit\s*374 jam\s*Job terjadwal\s*paling sedikit\s*5 jam 44 menit\s*Build\s*paling sedikit\s*1 jam 3 menit/
			);
		await expect
			.element(page.getByTestId('usage-counted'))
			.toHaveTextContent('22 hari tercatat dari 26 hari sejak 9 Jan.');
	});

	it('says which days are missing or uncertain, and that it is not zero', async () => {
		await show();
		await expect
			.element(page.getByTestId('usage-note-missed'))
			.toHaveTextContent(/Tidak tercatat: 17–18 Jan.*bukan nol/);
		await expect
			.element(page.getByTestId('usage-note-pending'))
			.toHaveTextContent(/Belum dihitung: 2–3 Feb.*00\.30 WIB/);
		await expect
			.element(page.getByTestId('usage-note-incomplete'))
			.toHaveTextContent(/9 Jan dan 25 Jan.*bisa lebih besar/);
	});

	it('shows one chart per thing the workspace had', async () => {
		await show();
		for (const id of ['containers', 'work', 'database', 'bucket', 'valkey']) {
			await expect.element(chart(id)).toBeVisible();
		}
		await expect
			.element(chart('containers'))
			.toHaveAccessibleDescription(
				'Paling banyak 83 jam 53 menit pada 30 Jan, setara 3,5 container menyala seharian.'
			);
		await expect
			.element(chart('database'))
			.toHaveAccessibleDescription('Terakhir 372 MB pada 1 Feb, paling besar di rentang ini.');
	});

	it('has every day as a table row, where a missing figure is a dash and not a zero', async () => {
		await show();
		await chart('bucket').getByText('Lihat sebagai tabel').click();
		const row = (day: string) => chart('bucket').getByRole('row', { name: new RegExp(`^${day}`) });

		await expect.element(row('22 Jan')).toHaveTextContent(/22 Jan\s*0 B\s*$/);
		await expect.element(row('19 Jan')).toHaveTextContent(/–\s*tidak ada angka\s*Tidak ada bucket/);
		await expect.element(row('17 Jan')).toHaveTextContent(/–\s*tidak ada angka\s*Tidak tercatat/);
		await expect.element(row('3 Feb')).toHaveTextContent(/–\s*tidak ada angka\s*Belum dihitung/);
		await expect.element(row('9 Jan')).toHaveTextContent('Tidak diketahui');
	});

	it('explains an empty first day', async () => {
		vi.mocked(getWorkspaceUsage).mockResolvedValue(usageFixture('usage-nothing-counted'));
		await show();
		await expect.element(history()).toHaveTextContent('Belum ada hari yang selesai dihitung');
		await expect.element(page.getByTestId('usage-totals')).not.toBeInTheDocument();
	});

	it('says that nothing is known, not that nothing was used, when every day was missed', async () => {
		const usage = usageFixture('usage-nothing-counted');
		usage.days = usage.days.map((day) => ({ ...day, state: 'missed' }));
		usage.period = { ...usage.period, missed_days: 30, pending_days: 0, unavailable_days: 0 };
		vi.mocked(getWorkspaceUsage).mockResolvedValue(usage);
		await show();
		await expect.element(history()).toHaveTextContent('Tidak ada data di rentang ini');
		await expect.element(history()).toHaveTextContent('Itu tidak berarti nol.');
	});

	it('says in one line that a counted period had no use', async () => {
		vi.mocked(getWorkspaceUsage).mockResolvedValue(usageFixture('usage-unused'));
		await show();
		await expect
			.element(page.getByTestId('usage-unused'))
			.toHaveTextContent('Tidak ada container, job, atau build yang berjalan');
		await expect.element(chart('containers')).not.toBeInTheDocument();
		await expect.element(page.getByTestId('usage-projects')).toHaveTextContent('Tidak ada proyek');
	});

	it('never says nothing ran when nobody was watching', async () => {
		// A live project on a silent node: counted, zero minutes, coverage 0 (docs/USAGE_METERING.md).
		const unseen = { coverage_ratio: 0, is_complete: false };
		const usage = usageFixture('usage-unused');
		usage.totals.compute = { ...usage.totals.compute!, ...unseen, incomplete_days: 2 };
		usage.days = usage.days.map((day) =>
			day.compute ? { ...day, compute: { ...day.compute, ...unseen } } : day
		);
		vi.mocked(getWorkspaceUsage).mockResolvedValue(usage);
		await show();
		await expect.element(page.getByTestId('usage-totals')).toHaveTextContent('paling sedikit');
		await expect.element(page.getByTestId('usage-unused')).not.toBeInTheDocument();
		await expect.element(chart('containers')).toHaveTextContent('Itu tidak berarti nol.');
	});

	it('keeps the limits on screen when the days cannot be read', async () => {
		vi.mocked(getWorkspaceUsage).mockRejectedValueOnce(errorFromUsageFixture('usage-forbidden'));
		await show();
		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('Pemakaian per hari belum bisa');
		await expect.element(page.getByTestId('usage-quotas')).toBeVisible();
		// Another period stays one step away.
		await expect.element(page.getByRole('radio', { name: '7 hari' })).toBeVisible();
		await page.getByRole('button', { name: 'Coba lagi' }).click();
		await expect.element(page.getByTestId('usage-totals')).toBeVisible();
	});

	it('asks for a shorter period from its first WIB day', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-03T03:00:00Z') });
		await show({ period: 7 });
		await vi.waitFor(() =>
			expect(getWorkspaceUsage).toHaveBeenCalledWith('app', 'w1', '2027-01-28')
		);
		vi.useRealTimers();
	});

	it('reads the admin route for an admin, and links to no member page', async () => {
		await show({ scope: 'admin', canAct: false });
		await expect.element(history()).toBeVisible();
		expect(getWorkspaceUsage).toHaveBeenCalledWith('admin', 'w1', undefined);
		expect(getWorkspaceQuotas).toHaveBeenCalledWith('admin', 'w1');
		await expect.element(page.getByRole('link', { name: 'foto-produk' })).not.toBeInTheDocument();
	});
});

describe('projects', () => {
	const projects = () => page.getByTestId('usage-project');

	it('splits the period per project, with a purged one left without a name', async () => {
		await show();
		await expect.element(projects()).toHaveLength(5);
		await expect.element(projects().nth(0)).toHaveTextContent(/Toko Kue.*759 jam/);
		await expect
			.element(projects().nth(1))
			.toHaveTextContent(/Facility Reporting.*575 jam.*termasuk worker\s*374 jam/);
		await expect.element(projects().nth(2)).toHaveTextContent(/Blog Lama\s*Dihapus/);
		await expect.element(projects().nth(3)).toHaveTextContent(/Proyek tanpa nama\s*…c3d4/);
		await expect
			.element(projects().nth(4))
			.toHaveTextContent(/Landing Page.*tidak ada yang berjalan/);
		await expect
			.element(page.getByTestId('usage-projects-gone'))
			.toHaveTextContent('dihapus permanen');
		await expect.element(page.getByRole('link', { name: 'Toko Kue' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Blog Lama' })).not.toBeInTheDocument();
	});

	it('opens a long list on request, and says when the API cut it', async () => {
		vi.mocked(getWorkspaceUsage).mockResolvedValue(usageFixture('usage-many-projects'));
		await show();
		await expect.element(projects()).toHaveLength(10);
		await page.getByRole('button', { name: 'Tampilkan semua 100 proyek' }).click();
		await expect.element(projects()).toHaveLength(100);
		await expect
			.element(page.getByTestId('usage-projects-cut'))
			.toHaveTextContent(
				'Hanya 100 proyek dengan jam container terbanyak yang ditampilkan, dari 103.'
			);
	});
});
