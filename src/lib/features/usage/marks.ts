import type { DayMark } from './days';

/**
 * How a day is drawn, shared by the chart and its legend so a swatch is always the thing it names.
 * Sizes are CSS px; `scale` turns them into canvas px. Every mark differs in shape, not in colour.
 */
export type Ink = {
	series: readonly string[];
	/** Marks that are not a value. */
	mark: string;
	/** What is behind the chart: gaps and textures are cut out in it. */
	surface: string;
};
export type Box = { x: number; y: number; width: number; height: number };

/** The gap between stacked parts, in the surface colour. */
const STACK_GAP_PX = 2;
/** A counted day with nothing used still leaves this trace on the baseline. */
const ZERO_HEIGHT_PX = 2;
const CORNER_PX = 3;
/** The dot above a bar whose day was only partly seen. */
const DOT_RADIUS_PX = 2.5;
const DOT_GAP_PX = 6;
const HATCH_SPACING_PX = 7;
const NARROW_DASH_PX = [6, 6];
const TEXTURE_SPACING_PX = 5;
const PENDING_SPACING_PX = 6;
const PENDING_DOT_PX = 1;
/** The dash of "had none", wide enough to see and short enough not to read as a bar. */
const NONE_DASH_PX = 8;

/** Lines at 45°, anchored to the canvas and not the box, so neighbouring days read as one stretch. */
function hatch(
	ctx: CanvasRenderingContext2D,
	box: Box,
	spacing: number,
	direction: 1 | -1,
	lineWidth: number
) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(box.x, box.y, box.width, box.height);
	ctx.clip();
	ctx.lineWidth = lineWidth;
	ctx.beginPath();
	const bottom = box.y + box.height;
	const offset = direction === 1 ? box.x - bottom : box.x + box.y;
	const end = offset + box.width + box.height;
	for (let c = Math.floor(offset / spacing) * spacing; c <= end; c += spacing) {
		// x - y = c rises to the left going up; x + y = c is its mirror.
		ctx.moveTo(direction === 1 ? c + box.y : c - box.y, box.y);
		ctx.lineTo(direction === 1 ? c + bottom : c - bottom, bottom);
	}
	ctx.stroke();
	ctx.restore();
}

function dots(ctx: CanvasRenderingContext2D, box: Box, scale: number) {
	const spacing = PENDING_SPACING_PX * scale;
	const first = (start: number) => Math.ceil(start / spacing) * spacing;
	// A stretch narrower than the grid can fall between its columns; it gets one of its own.
	const start = box.width < spacing ? box.x + box.width / 2 : first(box.x);
	for (let x = start; x < box.x + box.width; x += spacing) {
		for (let y = first(box.y); y < box.y + box.height; y += spacing) {
			ctx.beginPath();
			ctx.arc(x, y, PENDING_DOT_PX * scale, 0, 2 * Math.PI);
			ctx.fill();
		}
	}
}

/** Days in a row without a value, over the height of the plot. */
export function drawGap(
	ctx: CanvasRenderingContext2D,
	mark: DayMark,
	slot: Box,
	ink: Ink,
	scale: number
) {
	ctx.save();
	ctx.strokeStyle = ink.mark;
	ctx.fillStyle = ink.mark;
	if (mark === 'pending') dots(ctx, slot, scale);
	const hatched = slot.width >= HATCH_SPACING_PX * scale;
	if (hatched && (mark === 'missed' || mark === 'unknown')) {
		hatch(ctx, slot, HATCH_SPACING_PX * scale, 1, scale);
	}
	if (hatched && mark === 'unknown') hatch(ctx, slot, HATCH_SPACING_PX * scale, -1, scale);
	// Too narrow for the hatching to read as lines: one line through the day instead, dashed when
	// the day is unknown rather than missed.
	if ((mark === 'missed' || mark === 'unknown') && !hatched) {
		const middle = slot.x + slot.width / 2;
		ctx.lineWidth = scale;
		ctx.setLineDash(mark === 'unknown' ? NARROW_DASH_PX.map((part) => part * scale) : []);
		ctx.beginPath();
		ctx.moveTo(middle, slot.y);
		ctx.lineTo(middle, slot.y + slot.height);
		ctx.stroke();
	}
	if (mark === 'none') {
		const width = Math.min(NONE_DASH_PX * scale, slot.width * 0.6);
		const middle = slot.y + slot.height - 4 * scale;
		ctx.fillRect(slot.x + (slot.width - width) / 2, middle, width, scale);
	}
	ctx.restore();
}

/** The second series is textured, so the parts of a stack stay apart without colour. */
export function drawPart(
	ctx: CanvasRenderingContext2D,
	series: number,
	box: Box,
	ink: Ink,
	scale: number,
	rounded: boolean
) {
	const radius = rounded ? Math.min(CORNER_PX * scale, box.width / 2, box.height) : 0;
	ctx.save();
	ctx.fillStyle = ink.series[series];
	ctx.beginPath();
	ctx.roundRect(box.x, box.y, box.width, box.height, [radius, radius, 0, 0]);
	ctx.fill();
	if (series > 0) {
		ctx.strokeStyle = ink.surface;
		hatch(ctx, box, TEXTURE_SPACING_PX * scale, -1, scale);
	}
	ctx.restore();
}

/** One counted day: its parts stacked from the baseline, and a dot on top when it is incomplete. */
export function drawBar(
	ctx: CanvasRenderingContext2D,
	/** Heights in canvas px, bottom first. */
	heights: readonly number[],
	bar: { x: number; width: number; baseline: number },
	incomplete: boolean,
	ink: Ink,
	scale: number
) {
	const total = heights.reduce((sum, height) => sum + height, 0);
	const last = heights.findLastIndex((height) => height > 0);
	let bottom = bar.baseline;
	heights.forEach((height, series) => {
		if (height <= 0) return;
		const top = bottom - height;
		const hasBelow = bottom < bar.baseline;
		// The gap is taken from the part above, and never swallows a thin one whole.
		const cut = hasBelow ? Math.min(STACK_GAP_PX * scale, height / 2) : 0;
		drawPart(
			ctx,
			series,
			{ x: bar.x, y: top, width: bar.width, height: height - cut },
			ink,
			scale,
			series === last
		);
		bottom = top;
	});
	if (total < ZERO_HEIGHT_PX * scale) {
		ctx.fillStyle = ink.series[Math.max(last, 0)];
		const height = ZERO_HEIGHT_PX * scale;
		ctx.fillRect(bar.x, bar.baseline - height, bar.width, height);
		bottom = Math.min(bottom, bar.baseline - height);
	}
	if (incomplete) {
		ctx.fillStyle = ink.mark;
		ctx.beginPath();
		ctx.arc(
			bar.x + bar.width / 2,
			bottom - DOT_GAP_PX * scale,
			DOT_RADIUS_PX * scale,
			0,
			2 * Math.PI
		);
		ctx.fill();
	}
}

/** Reads the token colours off hidden swatches, as the Metrik charts do, since a canvas has no classes. */
export function readInk(root: HTMLElement, seriesCount: number): Ink {
	const colour = (name: string) =>
		getComputedStyle(root.querySelector(`[data-tone="${name}"]`) as Element).color;
	return {
		series: ['first', 'second'].slice(0, seriesCount).map(colour),
		mark: colour('mark'),
		surface: colour('surface')
	};
}
