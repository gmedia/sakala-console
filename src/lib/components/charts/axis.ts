import type uPlot from 'uplot';

/** Shared by every uPlot chart of the Console, so their axes look and measure the same. */
export const AXIS_FONT_SIZE_PX = 12;
/** Space between a value label and the plot, past the tick. */
const AXIS_LABEL_GAP_PX = 8;

/** As wide as the longest label, which uPlot does not measure for a custom formatter. */
export const axisSize: uPlot.Axis.Size = (plot, values, axisIndex, cycle) => {
	const axis = plot.axes[axisIndex];
	if (cycle > 1) return (axis as { _size?: number })._size ?? 0;
	const longest = (values ?? []).reduce((a, b) => (b.length > a.length ? b : a), '');
	plot.ctx.font = String(axis.font?.[0] ?? '');
	const text = longest ? plot.ctx.measureText(longest).width / devicePixelRatio : 0;
	return Math.ceil((axis.ticks?.size ?? 0) + AXIS_LABEL_GAP_PX + text);
};
