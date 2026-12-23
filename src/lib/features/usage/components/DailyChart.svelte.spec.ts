import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { usageFixture } from '$lib/testing/usage-fixtures';
import { computeDays, readWeb, readWorker, recordedDays, type ChartDay } from '../days';
import { DURATION_AXIS_STEPS, formatAxisDuration, formatUsageTime } from '../format';
import DailyChart from './DailyChart.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));

const days = computeDays(recordedDays(usageFixture()), [readWeb, readWorker]);

/** Ninety recorded days in the narrowest card, the last one not counted yet. */
const ninety: ChartDay[] = Array.from({ length: 90 }, (_, i) => ({
	day: new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10),
	mark: i === 89 ? 'pending' : i === 40 ? 'missed' : i === 60 ? 'unknown' : 'counted',
	values: [40, 60, 89].includes(i) ? [] : [60, 0],
	provisional: false
}));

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
function inkOf(day: string, shown = days): number {
	const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="daily-chart"] canvas');
	const over = document.querySelector<HTMLElement>('[data-testid="daily-chart"] .u-over');
	if (!canvas || !over) throw new Error('The chart is not drawn');
	const ratio = devicePixelRatio;
	const slot = over.offsetWidth / shown.length;
	const left = over.offsetLeft + shown.findIndex((item) => item.day === day) * slot;
	// The upper half of the plot, above every trace on the baseline.
	const { data } = canvas
		.getContext('2d')!
		.getImageData(
			Math.round(left * ratio),
			Math.ceil(over.offsetTop * ratio),
			Math.max(1, Math.round(slot * ratio)),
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

	it('never leaves a day without a value blank, however narrow', async () => {
		document.body.style.width = '240px';
		const missing = [ninety[89].day, ninety[60].day, ninety[40].day];
		// Every width a card may have here: a pattern's own grid must not decide what is seen.
		for (const width of [240, 251, 263, 277, 290]) {
			document.body.style.width = `${width}px`;
			const screen = await renderChart(ninety);
			await vi.waitFor(() => {
				for (const day of missing) expect(inkOf(day, ninety), day).toBeGreaterThan(0.05);
			});
			// A dashed line for unknown, a full one for missed.
			expect(inkOf(ninety[60].day, ninety)).toBeLessThan(0.8 * inkOf(ninety[40].day, ninety));
			await screen.unmount();
		}
		document.body.style.width = '';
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
