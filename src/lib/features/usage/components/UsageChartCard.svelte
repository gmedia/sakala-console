<script lang="ts">
	import { USAGE_COPY } from '../copy';
	import { dayRemark, type ChartDay, type SeriesText } from '../days';
	import { formatDay } from '../format';
	import DailyChart from './DailyChart.svelte';

	/**
	 * One measure per day: a sentence that already says the gist, the chart, and the same days as a
	 * table, newest first, for exact figures without a pointer.
	 */
	type Props = {
		id: string;
		title: string;
		summary: string;
		days: readonly ChartDay[];
		series: readonly SeriesText[];
		formatValue: (value: number) => string;
		formatAxis?: (value: number) => string;
		increments: readonly number[];
		noneLabel?: string;
	};

	let { id, title, summary, days, series, formatValue, formatAxis, increments, noneLabel }: Props =
		$props();

	const COPY = USAGE_COPY.charts;
	const cell = 'border-b border-border py-2 pr-2 align-top';
</script>

<figure
	class="surface-card m-0 flex min-w-0 flex-col gap-3 p-4 sm:p-5"
	aria-labelledby={`usage-${id}-title`}
	aria-describedby={`usage-${id}-summary`}
	data-testid={`usage-chart-${id}`}
>
	<figcaption class="flex flex-col gap-1">
		<h3 id={`usage-${id}-title`} class="font-sans text-base font-semibold text-foreground">
			{title}
		</h3>
		<p id={`usage-${id}-summary`} class="text-sm text-muted">{summary}</p>
	</figcaption>
	<DailyChart label={title} {days} {series} {formatValue} {formatAxis} {increments} {noneLabel} />
	<details class="text-sm">
		<summary
			class="inline-flex min-h-6 cursor-pointer items-center font-medium text-primary-dark underline underline-offset-2"
		>
			{COPY.table}<span class="sr-only">&nbsp;{title}</span>
		</summary>
		<table class="mt-2 w-full border-collapse text-left text-xs sm:text-sm">
			<caption class="sr-only">{title} per hari</caption>
			<thead>
				<tr class="text-xs text-muted">
					<th scope="col" class={cell}>{COPY.dayColumn}</th>
					{#each series as item (item.label)}
						<th scope="col" class={cell}>{item.label}</th>
					{/each}
					<th scope="col" class={cell}>{COPY.remarkColumn}</th>
				</tr>
			</thead>
			<tbody>
				{#each days.toReversed() as day (day.day)}
					<tr>
						<th scope="row" class="{cell} font-medium whitespace-nowrap">{formatDay(day.day)}</th>
						{#each series as item, index (item.label)}
							<td class="{cell} tabular-nums">
								{#if day.values[index] !== undefined}
									{formatValue(day.values[index])}
								{:else}
									<span aria-hidden="true">–</span><span class="sr-only">tidak ada angka</span>
								{/if}
							</td>
						{/each}
						<td class={cell}>{dayRemark(day, noneLabel) ?? ''}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</details>
</figure>
