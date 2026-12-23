import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { usageFixture } from '$lib/testing/usage-fixtures';
import { computeDays, readWeb, readWorker, recordedDays } from '../days';
import { DURATION_AXIS_STEPS, formatAxisDuration, formatUsageTime } from '../format';
import DailyChart from './DailyChart.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));

const days = computeDays(recordedDays(usageFixture()), [readWeb, readWorker]);

const renderChart = (shown = days) =>
	render(DailyChart, {
		props: {
			label: 'Container menyala',
			days: shown,
			series: [{ label: 'Web' }, { label: 'Worker' }],
			formatValue: formatUsageTime,
			formatAxis: formatAxisDuration,
			increments: DURATION_AXIS_STEPS
		}
	});
const chart = () => page.getByRole('slider', { name: 'Container menyala, pilih hari' });

/** The ink in one day's column, as the share of its pixels that are drawn on. */
function inkOf(day: string): number {
	const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="daily-chart"] canvas');
	const over = document.querySelector<HTMLElement>('[data-testid="daily-chart"] .u-over');
	if (!canvas || !over) throw new Error('The chart is not drawn');
	const ratio = devicePixelRatio;
	const slot = over.offsetWidth / days.length;
	const left = over.offsetLeft + days.findIndex((item) => item.day === day) * slot;
	// The upper half of the plot, above every trace on the baseline.
	const { data } = canvas
		.getContext('2d')!
		.getImageData(
			Math.ceil(left * ratio) + 1,
			Math.ceil(over.offsetTop * ratio),
			Math.max(1, Math.floor(slot * ratio) - 2),
			Math.floor((over.offsetHeight / 2) * ratio)
		);
	let drawn = 0;
	for (let i = 3; i < data.length; i += 4) if (data[i] > 0) drawn++;
	return drawn / (data.length / 4);
}

describe('DailyChart', () => {
	it('opens on the newest day with a value, not on today, which has none', async () => {
		await renderChart();
		await expect
			.element(chart())
			.toHaveAttribute(
				'aria-valuetext',
				'Senin, 1 Februari 2027: Web 57 jam 55 menit, Worker 23 jam 58 menit, masih bisa berubah.'
			);
	});

	it('walks the days with the keyboard, and stops at both ends', async () => {
		await renderChart();
		chart().element().focus();

		await userEvent.keyboard('{ArrowRight}');
		await expect
			.element(chart())
			.toHaveAttribute('aria-valuetext', expect.stringMatching(/2 Februari 2027: belum dihitung/));
		await userEvent.keyboard('{Home}{ArrowLeft}');
		await expect.element(chart()).toHaveAttribute('aria-valuenow', '1');
		await expect
			.element(chart())
			.toHaveAttribute('aria-valuetext', expect.stringMatching(/9 Januari 2027.*kurang lengkap/));
		await userEvent.keyboard('{End}{ArrowRight}');
		await expect.element(chart()).toHaveAttribute('aria-valuenow', String(days.length));
	});

	it('picks the day under the pointer, and says it below the chart', async () => {
		await renderChart();
		const over = document.querySelector<HTMLElement>('[data-testid="daily-chart"] .u-over')!;
		const box = over.getBoundingClientRect();
		const missed = days.findIndex((day) => day.day === '2027-01-17');
		over.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				clientX: box.left + ((missed + 0.5) * box.width) / days.length,
				clientY: box.top + 20
			})
		);
		await expect
			.element(page.getByTestId('daily-chart-readout'))
			.toHaveTextContent('Minggu, 17 Januari 2027: tidak tercatat.');
	});

	it('fills a day without a value to the top, and leaves a real zero empty', async () => {
		await renderChart();
		await expect.element(chart()).toBeVisible();
		await vi.waitFor(() => expect(inkOf('2027-01-17')).toBeGreaterThan(0.05));
		expect(inkOf('2027-02-02')).toBeGreaterThan(0.02);
		// 22 January had nothing running: counted, so no pattern, only its trace on the baseline.
		expect(inkOf('2027-01-22')).toBeLessThan(0.05);
	});

	it('explains only the marks it draws', async () => {
		await renderChart();
		const legend = page.getByRole('list', { name: 'Arti gambar' });
		await expect
			.element(legend)
			.toHaveTextContent('Web Worker Kurang lengkap Tidak tercatat Belum dihitung');

		await renderChart(days.filter((day) => day.day >= '2027-01-26' && day.day <= '2027-01-31'));
		await expect.element(legend.last()).toHaveTextContent(/^\s*Web\s+Worker\s*$/);
	});
});
