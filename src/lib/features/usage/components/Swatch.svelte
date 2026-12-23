<script lang="ts">
	import type { DayMark } from '../days';
	import { drawBar, drawGap, drawPart, readInk } from '../marks';
	import InkSource from './InkSource.svelte';

	/** A legend swatch drawn by the chart's own code: a series by its index, or a kind of day. */
	let { of }: { of: number | Exclude<DayMark, 'counted'> } = $props();

	const WIDTH = 20;
	const HEIGHT = 16;

	let canvas: HTMLCanvasElement | undefined = $state();
	let source: HTMLElement | undefined = $state();

	$effect(() => {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !source || !ctx) return;
		const scale = devicePixelRatio;
		canvas.width = WIDTH * scale;
		canvas.height = HEIGHT * scale;
		const ink = readInk(source, 2);
		const box = { x: 0, y: 0, width: canvas.width, height: canvas.height };
		if (typeof of === 'number') {
			drawPart(ctx, of, box, ink, scale, true);
		} else if (of === 'incomplete') {
			const bar = { x: 5 * scale, width: 10 * scale, baseline: box.height };
			drawBar(ctx, [6 * scale], bar, true, ink, scale);
		} else {
			drawGap(ctx, of, box, ink, scale);
		}
	});
</script>

<InkSource bind:ref={source} />
<canvas
	bind:this={canvas}
	class="shrink-0"
	style:width="{WIDTH}px"
	style:height="{HEIGHT}px"
	aria-hidden="true"
></canvas>
