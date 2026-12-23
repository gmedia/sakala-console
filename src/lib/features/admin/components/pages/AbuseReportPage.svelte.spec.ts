import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { NetworkError } from '$lib/api/errors';
import {
	disableReportedDomain,
	getAbuseReport,
	liftSuspension,
	listAbuseReports,
	lockReportedBucket,
	markAbuseReportDuplicate,
	noteAbuseReport,
	parseAbuseReport,
	parseAbuseReports,
	parseOwnerSuspensions,
	resolveAbuseReport,
	suspendOwnerProjects,
	suspendReportedProject,
	triageAbuseReport,
	upholdSuspension
} from '$lib/api/resources/admin/abuse-reports';
import { getPilotLimits, parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import AbuseReportPage from './AbuseReportPage.svelte';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('$lib/api/resources/pilot-limits', async (original) => ({
	...(await original<typeof import('$lib/api/resources/pilot-limits')>()),
	getPilotLimits: vi.fn()
}));
vi.mock('$lib/api/resources/auth', async (original) => ({
	...(await original<Record<string, unknown>>()),
	getCurrentUser: vi.fn(() => Promise.resolve({ id: 2, name: 'Citra Admin' }))
}));
vi.mock('$lib/api/resources/admin/abuse-reports', async (original) => {
	const actual = await original<Record<string, unknown>>();
	return Object.fromEntries(
		Object.entries(actual).map(([name, value]) => [
			name,
			typeof value === 'function' && !name.startsWith('parse') ? vi.fn() : value
		])
	);
});

const detail = (name: string) => parseAbuseReport(getAbuseFixture(name).body);
const show = (name: string) => {
	vi.mocked(getAbuseReport).mockResolvedValue(detail(name));
	render(QueryTestHost, { props: { component: AbuseReportPage, props: { id: 'r' } } });
	return detail(name);
};
const dialog = () => page.getByRole('dialog');

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getPilotLimits).mockResolvedValue(
		parsePilotLimitsResponse(getAbuseFixture('pilot-limits-on').body)
	);
	vi.mocked(listAbuseReports).mockResolvedValue(
		parseAbuseReports(getAbuseFixture('list-all').body)
	);
});

describe('a new report', () => {
	it('suspends the matched project with the edited template and a key', async () => {
		const report = show('report');
		vi.mocked(suspendReportedProject).mockResolvedValue(detail('report-suspended'));
		await page.getByRole('button', { name: 'Tangguhkan Bank Masuk' }).click();
		await expect.element(dialog()).toHaveTextContent('Bank Masuk (bank-masuk)');
		await expect.element(dialog()).toHaveTextContent('berhenti melayani');
		await expect
			.element(page.getByRole('textbox', { name: /Alasan/ }))
			.toHaveValue(report.reason_template);
		await userEvent.fill(
			page.getByRole('textbox', { name: /Alasan/ }),
			'Meniru halaman masuk bank.'
		);
		await dialog().getByRole('button', { name: 'Tangguhkan' }).click();
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(suspendReportedProject).toHaveBeenCalledExactlyOnceWith(
			report.report.id,
			{ project_id: report.report.project!.id, reason: 'Meniru halaman masuk bank.' },
			expect.stringMatching(/^[\da-f-]{36}$/)
		);
	});

	it('keeps the project that was shown when the report is matched elsewhere behind the dialog', async () => {
		const report = show('report');
		vi.mocked(suspendReportedProject).mockRejectedValue(
			errorFromAbuseFixture('refused-match-changed')
		);
		await page.getByRole('button', { name: 'Tangguhkan Bank Masuk' }).click();
		await dialog().getByRole('button', { name: 'Tangguhkan' }).click();
		await expect
			.element(page.getByTestId('report-action-stale'))
			.toHaveTextContent('Tidak ada yang dijalankan');
		await expect
			.element(dialog().getByRole('button', { name: 'Tangguhkan' }))
			.not.toBeInTheDocument();
		expect(vi.mocked(suspendReportedProject).mock.calls[0][1].project_id).toBe(
			report.report.project!.id
		);
		await page.getByRole('button', { name: 'Muat ulang laporan' }).last().click();
		await expect.element(dialog()).not.toBeInTheDocument();
	});

	it('puts a reason that names the reporter back on the field, with the text kept', async () => {
		show('report');
		vi.mocked(suspendReportedProject).mockRejectedValue(
			errorFromAbuseFixture('refused-names-reporter')
		);
		await page.getByRole('button', { name: 'Tangguhkan Bank Masuk' }).click();
		const reason = page.getByRole('textbox', { name: /Alasan/ });
		await userEvent.fill(reason, 'Kata Rani ini phishing.');
		await dialog().getByRole('button', { name: 'Tangguhkan' }).click();
		await expect.element(reason).toHaveAttribute('aria-invalid', 'true');
		await expect.element(reason).toHaveAccessibleDescription(/nama atau email pelapor/);
		await expect.element(reason).toHaveValue('Kata Rani ini phishing.');
	});

	it('repeats the same key after a lost answer, and only then', async () => {
		show('report');
		vi.mocked(suspendReportedProject)
			.mockRejectedValueOnce(new NetworkError())
			.mockResolvedValueOnce(detail('report-suspended'));
		await page.getByRole('button', { name: 'Tangguhkan Bank Masuk' }).click();
		const confirm = dialog().getByRole('button', { name: 'Tangguhkan' });
		await confirm.click();
		await expect.element(dialog()).toHaveTextContent('tidak dijalankan dua kali');
		await confirm.click();
		await expect.element(dialog()).not.toBeInTheDocument();
		const [first, second] = vi.mocked(suspendReportedProject).mock.calls;
		expect(second[2]).toBe(first[2]);
	});

	it('shows what was reported as text only, and keeps the reporter off the title', async () => {
		show('report');
		const description = page.getByTestId('report-description');
		await expect.element(description).toHaveTextContent('<script>window.__pwned=1</script>');
		await expect.element(page.getByTestId('reported-address')).toHaveTextContent(/bank-masuk/);
		expect(description.element().querySelectorAll('a, img, script, b')).toHaveLength(0);
		expect(page.getByTestId('reported-address').element().querySelector('a')).toBeNull();
		expect(document.querySelector('a[href*="bank-masuk.sakala.app"]')).toBeNull();
		expect(document.title).toContain('Laporan LP-7KQ2M9XWTB');
		expect(document.title).not.toMatch(/Rani|bank/i);
		await expect.element(page.getByTestId('reporter')).toHaveTextContent('Rani Pelapor');
	});

	it('warns before it opens the address, without telling the page where from', async () => {
		show('report');
		const open = vi.spyOn(window, 'open').mockReturnValue(null);
		await page.getByRole('button', { name: 'Buka...' }).click();
		expect(open).not.toHaveBeenCalled();
		await expect.element(dialog()).toHaveTextContent('bank-masuk.sakala.app');
		await expect.element(dialog()).toHaveTextContent('Jangan masuk ke akun');
		await dialog().getByRole('button', { name: 'Buka di tab baru' }).click();
		expect(open).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/^https:\/\/bank-masuk\.sakala\.app\/login/),
			'_blank',
			'noopener,noreferrer'
		);
		open.mockRestore();
	});
});

describe('the owner and their projects', () => {
	it('lists them before, says how each went, and tries the failed ones again', async () => {
		show('report');
		vi.mocked(suspendOwnerProjects).mockResolvedValue(
			parseOwnerSuspensions(getAbuseFixture('owner-suspended').body)
		);
		await page.getByRole('button', { name: /Tangguhkan 2 proyek milik Dimas/ }).click();
		await expect.element(dialog()).toHaveTextContent('Blog Dimas');
		await expect.element(dialog()).toHaveTextContent('Proyek tim ikut ditangguhkan');
		await dialog().getByRole('button', { name: 'Tangguhkan 2 proyek' }).click();
		const results = page.getByTestId('owner-suspension-results');
		await expect.element(results).toHaveTextContent('1 dari 3 proyek belum ditangguhkan');
		await expect.element(results).toHaveTextContent(/bank-verifikasi\s*Gagal/);
		await results.getByRole('button', { name: 'Coba lagi yang gagal' }).click();
		await vi.waitFor(() => expect(suspendOwnerProjects).toHaveBeenCalledTimes(2));
		const [first, second] = vi.mocked(suspendOwnerProjects).mock.calls;
		expect(second).toEqual(first);
	});
});

describe('domains, buckets, and Valkey', () => {
	it('disables the domain that was named', async () => {
		const report = show('report');
		vi.mocked(disableReportedDomain).mockRejectedValue(
			errorFromAbuseFixture('refused-domain-state')
		);
		await page.getByRole('button', { name: /Nonaktifkan domain/ }).click();
		await expect.element(dialog()).toHaveTextContent(report.domains[0].hostname);
		await dialog().getByRole('button', { name: 'Nonaktifkan' }).click();
		await expect
			.element(page.getByTestId('report-action-stale'))
			.toHaveTextContent('menjadi "Nonaktif"');
	});

	it('says that unlocking a bucket needs the server, and does not promise a lost answer', async () => {
		show('report');
		vi.mocked(lockReportedBucket).mockRejectedValue(new NetworkError());
		await page.getByRole('button', { name: 'Kunci bucket unggahan' }).click();
		await expect.element(dialog()).toHaveTextContent('php artisan buckets:unlock');
		await dialog().getByRole('button', { name: 'Kunci bucket' }).click();
		await expect.element(dialog()).toHaveTextContent('Cek riwayat laporan sebelum mengirim lagi');
	});

	it('shows a lock that was asked for while the node still says ready', async () => {
		show('report-bucket-locked');
		await expect.element(page.getByText('Kunci diminta')).toBeVisible();
		await expect.element(page.getByText('Dinonaktifkan admin')).toBeVisible();
	});
});

describe('the other states', () => {
	it('asks for a project first when none is matched', async () => {
		show('report-unmatched');
		await expect.element(page.getByRole('button', { name: 'Pilih proyek' })).toBeVisible();
		await expect.element(page.getByText(/belum ada yang bisa ditindak/)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Tangguhkan/ })).not.toBeInTheDocument();
	});

	it('takes a report with one press, once', async () => {
		const report = show('report');
		let finish: (report: ReturnType<typeof detail>) => void = () => {};
		vi.mocked(triageAbuseReport).mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const button = page.getByRole('button', { name: 'Ambil laporan' });
		await expect.element(button).toBeVisible();
		(button.element() as HTMLButtonElement).click();
		(button.element() as HTMLButtonElement).click();
		await expect.element(page.getByRole('button', { name: 'Mengambil...' })).toBeDisabled();
		expect(triageAbuseReport).toHaveBeenCalledExactlyOnceWith(report.report.id, {});
		finish(detail('report-triaged'));
	});

	it('leads to closing it once the project is suspended', async () => {
		show('report-suspended');
		vi.mocked(resolveAbuseReport).mockRejectedValue(errorFromAbuseFixture('refused-closed'));
		await page.getByRole('button', { name: 'Selesaikan laporan' }).click();
		await dialog().getByRole('button', { name: 'Selesaikan' }).click();
		await expect.element(dialog()).toHaveTextContent('Isi catatan dulu');
		expect(resolveAbuseReport).not.toHaveBeenCalled();
		await userEvent.fill(page.getByRole('textbox', { name: 'Catatan (wajib)' }), 'Beres.');
		await dialog().getByRole('button', { name: 'Selesaikan' }).click();
		await expect
			.element(page.getByTestId('report-action-stale'))
			.toHaveTextContent('sudah ditutup dengan status "Selesai"');
	});

	it('picks the original of a duplicate, leaving out itself, appeals, and duplicates', async () => {
		const report = show('report');
		vi.mocked(markAbuseReportDuplicate).mockResolvedValue(detail('report-duplicate'));
		await page.getByRole('button', { name: 'Tandai duplikat' }).click();
		const options = dialog().getByRole('radio');
		await expect.element(options.first()).toBeVisible();
		for (const option of options.elements()) {
			expect((option as HTMLInputElement).value).not.toBe(report.report.id);
		}
		await dialog().getByRole('button', { name: 'Tandai duplikat' }).click();
		await expect.element(dialog()).toHaveTextContent('Pilih laporan aslinya');
		await options.first().click();
		await dialog().getByRole('button', { name: 'Tandai duplikat' }).click();
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(vi.mocked(markAbuseReportDuplicate).mock.calls[0][1]).toEqual({
			duplicate_of: expect.any(String),
			note: undefined
		});
	});

	it('offers nothing but notes on a closed one', async () => {
		show('report-resolved');
		await expect
			.element(page.getByTestId('report-outcome'))
			.toHaveTextContent('Proyek ditangguhkan.');
		for (const name of [/^Tangguhkan/, /^Kunci/, /Ambil laporan/, /Tolak laporan/, /Ubah triase/]) {
			await expect.element(page.getByRole('button', { name })).not.toBeInTheDocument();
		}
		vi.mocked(noteAbuseReport).mockResolvedValue(detail('report-noted'));
		await userEvent.fill(page.getByLabelText('Catatan admin'), 'Bank sudah dihubungi.');
		await page.getByRole('button', { name: 'Tambah catatan' }).click();
		await expect.element(page.getByLabelText('Catatan admin')).toHaveValue('');
	});

	it('keeps a note whose answer was lost, and says to look before sending again', async () => {
		show('report');
		vi.mocked(noteAbuseReport).mockRejectedValue(new NetworkError());
		await userEvent.fill(page.getByLabelText('Catatan admin'), 'Bank sudah dihubungi.');
		await page.getByRole('button', { name: 'Tambah catatan' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Cek riwayat laporan');
		await expect.element(page.getByLabelText('Catatan admin')).toHaveValue('Bank sudah dihubungi.');
	});

	it('links a duplicate to its original', async () => {
		show('report-duplicate');
		await expect
			.element(page.getByRole('link', { name: 'LP-7KQ2M9XWTB' }))
			.toHaveAttribute('href', expect.stringMatching(/^\/admin\/abuse\/[\da-f-]{36}$/));
	});

	it('says that the feature is off, and asks for nothing', async () => {
		vi.mocked(getPilotLimits).mockResolvedValue(
			parsePilotLimitsResponse(getAbuseFixture('pilot-limits-off').body)
		);
		show('report');
		await expect.element(page.getByText('Laporan penyalahgunaan tidak aktif')).toBeVisible();
		expect(getAbuseReport).not.toHaveBeenCalled();
	});
});

describe('an appeal', () => {
	it('shows the suspension and the appeal, and warns whoever suspended', async () => {
		show('appeal-report-own');
		await expect
			.element(page.getByTestId('appeal-suspension-reason'))
			.toHaveTextContent('Halaman di proyek ini meniru layanan lain.');
		await expect
			.element(page.getByTestId('appeal-message-text'))
			.toHaveTextContent('Ini tugas kuliah keamanan.');
		await expect
			.element(page.getByTestId('appeal-conflict'))
			.toHaveTextContent('Sebaiknya admin lain yang memutuskan');
		vi.mocked(upholdSuspension).mockResolvedValue(detail('appeal-report-upheld'));
		await page.getByRole('button', { name: 'Kuatkan penangguhan' }).click();
		await expect.element(dialog()).toHaveTextContent('Kamu sendiri yang menangguhkan');
	});

	it('lifts with a message and a key, without closing actions of a report', async () => {
		const appeal = show('appeal-report');
		await expect.element(page.getByTestId('appeal-conflict')).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Tolak laporan' }))
			.not.toBeInTheDocument();
		vi.mocked(liftSuspension).mockResolvedValue(detail('appeal-report-lifted'));
		await page.getByRole('button', { name: 'Buka penangguhan' }).click();
		await userEvent.fill(page.getByRole('textbox', { name: 'Pesan (wajib)' }), 'Sudah bersih.');
		await dialog().getByRole('button', { name: 'Buka penangguhan' }).click();
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(liftSuspension).toHaveBeenCalledExactlyOnceWith(
			appeal.report.id,
			'Sudah bersih.',
			expect.stringMatching(/^[\da-f-]{36}$/)
		);
	});

	it('shows the decision once made', async () => {
		show('appeal-report-upheld');
		await expect.element(page.getByText('Penangguhan dikuatkan').first()).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Kuatkan penangguhan' }))
			.not.toBeInTheDocument();
	});
});

describe('after a review', () => {
	it('still offers the one other project of an owner', async () => {
		show('report-suspended');
		await page.getByRole('button', { name: 'Tangguhkan 1 proyek milik Dimas Pemilik' }).click();
		await expect.element(dialog()).toHaveTextContent('Tangguhkan 1 proyek?');
	});

	it('cuts a long address, but never its host', async () => {
		const report = detail('report');
		report.report.target_url = `https://bank.example${'a'.repeat(1900)}@jahat.example/`;
		vi.mocked(getAbuseReport).mockResolvedValue(report);
		render(QueryTestHost, { props: { component: AbuseReportPage, props: { id: 'r' } } });
		await expect.element(page.getByText('Host: jahat.example')).toBeVisible();
		const address = page.getByTestId('reported-address');
		expect(address.element().textContent?.trim().length).toBeLessThan(150);
		await page.getByRole('button', { name: 'Tampilkan semua' }).click();
		await expect.element(address).toHaveTextContent(report.report.target_url);
	});

	it('takes a target that is no longer part of the report as an old page', async () => {
		show('report');
		vi.mocked(suspendOwnerProjects).mockRejectedValue(errorFromAbuseFixture('refused-owner'));
		await page.getByRole('button', { name: /proyek milik/ }).click();
		await dialog().getByRole('button', { name: 'Tangguhkan 2 proyek' }).click();
		await expect
			.element(page.getByRole('button', { name: 'Muat ulang laporan' }).last())
			.toBeVisible();
		await expect.element(page.getByTestId('report-action-stale')).toBeVisible();
	});
});
