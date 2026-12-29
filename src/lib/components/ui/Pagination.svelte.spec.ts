import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Pagination from './Pagination.svelte';

function renderedPages(): string[] {
	return Array.from(document.querySelectorAll('nav[aria-label="Navigasi halaman"] > *')).map(
		(element) => {
			const label = element.getAttribute('aria-label');
			if (label?.startsWith('Halaman ')) return label.replace('Halaman ', '');
			return element.textContent?.trim() ?? '';
		}
	);
}

describe('Pagination', () => {
	it('tidak merender apa pun saat hanya ada satu halaman', async () => {
		await render(Pagination, { currentPage: 1, totalPages: 1, onPageChange: vi.fn() });

		await expect
			.element(page.getByRole('navigation', { name: 'Navigasi halaman' }))
			.not.toBeInTheDocument();
	});

	it('menampilkan semua halaman saat totalPages lima atau kurang', async () => {
		await render(Pagination, { currentPage: 3, totalPages: 5, onPageChange: vi.fn() });

		expect(renderedPages()).toEqual(
			['Halaman sebelumnya', '1', '2', '3', '4', '5', 'Halaman berikutnya'].map((label) =>
				label.replace('Halaman ', '')
			)
		);
		await expect
			.element(page.getByRole('button', { name: 'Halaman 3', exact: true }))
			.toHaveAttribute('aria-current', 'page');
	});

	it.each<[number, string[]]>([
		[1, ['1', '2', '3', '...', '10']],
		[3, ['1', '2', '3', '...', '10']],
		[5, ['1', '...', '5', '...', '10']],
		[9, ['1', '...', '8', '9', '10']],
		[10, ['1', '...', '8', '9', '10']]
	])('urutan halaman untuk currentPage %i dari 10 halaman', async (currentPage, expected) => {
		await render(Pagination, { currentPage, totalPages: 10, onPageChange: vi.fn() });

		expect(renderedPages().slice(1, -1)).toEqual(expected);
		await expect
			.element(page.getByRole('button', { name: `Halaman ${currentPage}`, exact: true }))
			.toHaveAttribute('aria-current', 'page');
	});

	it('menyembunyikan titik-titik dari accessibility tree', async () => {
		await render(Pagination, { currentPage: 5, totalPages: 10, onPageChange: vi.fn() });

		const ellipses = Array.from(document.querySelectorAll('span')).filter(
			(element) => element.textContent?.trim() === '...'
		);
		expect(ellipses).toHaveLength(2);
		for (const ellipsis of ellipses) {
			expect(ellipsis.getAttribute('aria-hidden')).toBe('true');
		}
	});

	it('menonaktifkan tombol sebelumnya di halaman pertama dan berikutnya di halaman terakhir', async () => {
		await render(Pagination, { currentPage: 1, totalPages: 10, onPageChange: vi.fn() });
		await expect.element(page.getByRole('button', { name: 'Halaman sebelumnya' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Halaman berikutnya' })).toBeEnabled();
	});

	it('menonaktifkan tombol berikutnya di halaman terakhir', async () => {
		await render(Pagination, { currentPage: 10, totalPages: 10, onPageChange: vi.fn() });
		await expect.element(page.getByRole('button', { name: 'Halaman sebelumnya' })).toBeEnabled();
		await expect.element(page.getByRole('button', { name: 'Halaman berikutnya' })).toBeDisabled();
	});

	it('memanggil onPageChange dengan nomor yang benar saat tombol diklik', async () => {
		const onPageChange = vi.fn();
		await render(Pagination, { currentPage: 5, totalPages: 10, onPageChange });

		await page.getByRole('button', { name: 'Halaman 10', exact: true }).click();
		await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
		await page.getByRole('button', { name: 'Halaman sebelumnya' }).click();

		expect(onPageChange.mock.calls).toEqual([[10], [6], [4]]);
	});
});
