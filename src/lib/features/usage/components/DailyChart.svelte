<script lang="ts">
	import uPlot from 'uplot';
	import 'uplot/dist/uPlot.min.css';
	import { AXIS_FONT_SIZE_PX, axisSize } from '$lib/components/charts/axis';
	import {
		dayTotal,
		describeDay,
		hasValue,
		MARK_LABELS,
		type ChartDay,
		type DayMark,
		type SeriesText
	} from '../days';
	import { formatDay } from '../format';
	import { drawBar, drawGap, readInk } from '../marks';
	import InkSource from './InkSource.svelte';
	import Swatch from './Swatch.svelte';

	/**
	 * One bar per day, stacked when there are two series, on the uPlot setup of the Metrik tab. A day
	 * without a value is drawn as what it is, over the full height, and never as an empty slot that
	 * would read as zero. The chart is a slider over its days: hover, tap, or arrow keys pick one, and
	 * the line under it says that day in words.
	 */
	type Props = {
		/** Names the chart for a screen reader. */
		label: string;
		days: readonly ChartDay[];
		/** Bottom first, at most two. */
		series: readonly SeriesText[];
		formatValue: (value: number) => string;
		formatAxis?: (value: number) => string;
		/** The steps the value axis may tick at. */
		increments: readonly number[];
		/** What a `none` day means here: `Belum ada bucket`. */
		noneLabel?: string;
		height?: number;
	};

	let {
		label,
		days,
		series,
		formatValue,
		formatAxis = formatValue,
		increments,
		noneLabel = MARK_LABELS.none,
		height = 180
	}: Props = $props();

	/** Share of a day's slot, widest, and narrowest, in CSS px. */
	const BAR = { share: 0.7, max: 24, min: 1.5 } as const;
	/** Room for the dot of an incomplete day above the highest bar. */
	const HEADROOM = 1.18;
	/** Least room between two dates on the axis, in CSS px. */
	const DATE_SPACE_PX = 56;
	const VALUE_SPACE_PX = 32;
	/** Ticks and one line of dates; uPlot keeps nearly twice that. */
	const DATE_AXIS_PX = 30;
	const PAGE_STEP = 7;
	const GAP_ORDER = ['incomplete', 'missed', 'pending', 'unknown', 'none'] as const;

	let container: HTMLDivElement | undefined = $state();
	let source: HTMLElement | undefined = $state();
	/** Where the plot sits in the chart, for the highlight of the picked day. */
	let area = $state({ left: 0, top: 0, width: 0, height: 0 });
	let picked = $state<string | null>(null);

	const newestCounted = $derived(days.findLastIndex(hasValue));
	const index = $derived.by(() => {
		const found = days.findIndex((day) => day.day === picked);
		if (found !== -1) return found;
		return newestCounted === -1 ? days.length - 1 : newestCounted;
	});
	const sentence = $derived(
		days[index] ? describeDay(days[index], series, formatValue, noneLabel) : ''
	);
	const marks = $derived(
		GAP_ORDER.filter((mark) => days.some((day) => day.mark === mark)) as Exclude<
			DayMark,
			'counted'
		>[]
	);
	const markLabel = (mark: Exclude<DayMark, 'counted'>) =>
		mark === 'none' ? noneLabel : MARK_LABELS[mark];

	function pick(next: number) {
		picked = days[Math.min(Math.max(next, 0), days.length - 1)]?.day ?? null;
	}

	function pickAt(event: PointerEvent) {
		if (!container || area.width === 0) return;
		const x = event.clientX - container.getBoundingClientRect().left - area.left;
		pick(Math.floor((x / area.width) * days.length));
	}

	const KEYS: Record<string, () => number> = {
		ArrowLeft: () => index - 1,
		ArrowDown: () => index - 1,
		ArrowRight: () => index + 1,
		ArrowUp: () => index + 1,
		PageDown: () => index - PAGE_STEP,
		PageUp: () => index + PAGE_STEP,
		Home: () => 0,
		End: () => days.length - 1
	};

	function handleKey(event: KeyboardEvent) {
		if (!(event.key in KEYS)) return;
		event.preventDefault();
		pick(KEYS[event.key]());
	}

	function options(width: number, root: HTMLElement): uPlot.Options {
		const colour = (name: string) =>
			getComputedStyle(root.querySelector(`[data-tone="${name}"]`) as Element).color;
		const ink = readInk(root, series.length);
		const current = days;
		const axis = {
			stroke: colour('axis'),
			font: `${AXIS_FONT_SIZE_PX}px ${getComputedStyle(root.parentElement ?? root).fontFamily}`,
			grid: { stroke: colour('grid'), width: 1 },
			ticks: { stroke: colour('grid'), width: 1 }
		};

		function draw(plot: uPlot) {
			const scale = uPlot.pxRatio;
			const { ctx, bbox } = plot;
			const slot = bbox.width / current.length;
			const barWidth = Math.max(BAR.min * scale, Math.min(slot * BAR.share, BAR.max * scale));
			const baseline = plot.valToPos(0, 'y', true);
			current.forEach((day, i) => {
				const left = bbox.left + i * slot;
				if (!hasValue(day)) {
					// Neighbours with the same mark are one stretch, drawn at its first day. "Had none"
					// stays one dash per day.
					const alone = day.mark === 'none';
					if (!alone && current[i - 1]?.mark === day.mark) return;
					const next = current.findIndex((item, j) => j > i && item.mark !== day.mark);
					const length = alone ? 1 : (next === -1 ? current.length : next) - i;
					const box = { x: left, y: bbox.top, width: slot * length, height: bbox.height };
					return drawGap(ctx, day.mark, box, ink, scale);
				}
				const heights = day.values.map((value) => baseline - plot.valToPos(value, 'y', true));
				const bar = { x: left + (slot - barWidth) / 2, width: barWidth, baseline };
				drawBar(ctx, heights, bar, day.mark === 'incomplete', ink, scale);
			});
		}

		return {
			width,
			height,
			cursor: { show: false },
			legend: { show: false },
			scales: {
				x: { time: false, range: () => [-0.5, current.length - 0.5] },
				y: {
					range: () => {
						const top = Math.max(0, ...current.map(dayTotal)) * HEADROOM;
						return [0, top > 0 ? top : increments[0]];
					}
				}
			},
			axes: [
				{
					...axis,
					grid: { show: false },
					space: DATE_SPACE_PX,
					size: DATE_AXIS_PX,
					incrs: [1, 2, 3, 5, 7, 10, 14, 15, 30],
					values: (_plot, splits) =>
						splits.map((split) => (current[split] ? formatDay(current[split].day) : ''))
				},
				{
					...axis,
					space: VALUE_SPACE_PX,
					incrs: [...increments],
					size: axisSize,
					values: (_plot, splits) => splits.map((value) => formatAxis(value))
				}
			],
			// uPlot scales and labels; the bars are drawn in one pass below, because a day may be a
			// stack, a gap, or both kinds next to each other.
			series: [{}, { paths: () => null, points: { show: false } }],
			hooks: {
				draw: [draw],
				setSize: [measure],
				ready: [measure]
			}
		};
	}

	function measure(plot: uPlot) {
		const { left, top, width, height: plotHeight } = plot.bbox;
		const ratio = uPlot.pxRatio;
		area = {
			left: left / ratio,
			top: top / ratio,
			width: width / ratio,
			height: plotHeight / ratio
		};
	}

	$effect(() => {
		if (!container || !source || days.length === 0) return;
		const target = container;
		const columns: uPlot.AlignedData = [days.map((_day, i) => i), days.map(dayTotal)];
		const plot = new uPlot(options(target.clientWidth, source), columns, target);
		const observer = new ResizeObserver(() => plot.setSize({ width: target.clientWidth, height }));
		observer.observe(target);
		return () => {
			observer.disconnect();
			plot.destroy();
		};
	});
</script>

<div class="flex min-w-0 flex-col gap-2">
	<InkSource bind:ref={source} />
	<div
		class="relative min-w-0 cursor-crosshair touch-pan-y rounded-control"
		role="slider"
		tabindex="0"
		aria-label={`${label}, pilih hari`}
		aria-orientation="horizontal"
		aria-valuemin={1}
		aria-valuemax={days.length}
		aria-valuenow={index + 1}
		aria-valuetext={sentence}
		onpointermove={pickAt}
		onpointerdown={pickAt}
		onkeydown={handleKey}
		data-testid="daily-chart"
	>
		{#if area.width > 0}
			<div
				class="absolute bg-primary-50"
				style:left="{area.left + (index * area.width) / days.length}px"
				style:top="{area.top}px"
				style:width="{area.width / days.length}px"
				style:height="{area.height}px"
			></div>
		{/if}
		<div bind:this={container} class="relative w-full"></div>
	</div>
	<!-- Two lines are kept free, so picking another day never moves what is below. -->
	<p
		class="min-h-10 text-sm text-foreground tabular-nums"
		aria-hidden="true"
		data-testid="daily-chart-readout"
	>
		{sentence}
	</p>
	{#if series.length > 1 || marks.length > 0}
		<ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-foreground" aria-label="Arti gambar">
			{#if series.length > 1}
				{#each series as item, i (item.label)}
					<li class="inline-flex items-center gap-1.5"><Swatch of={i} />{item.label}</li>
				{/each}
			{/if}
			{#each marks as mark (mark)}
				<li class="inline-flex items-center gap-1.5"><Swatch of={mark} />{markLabel(mark)}</li>
			{/each}
		</ul>
	{/if}
</div>
