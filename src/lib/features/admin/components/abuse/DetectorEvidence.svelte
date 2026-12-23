<script lang="ts">
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import WarningIcon from 'phosphor-svelte/lib/WarningIcon';
	import type { AbuseReportDetail } from '$lib/api/resources/admin/abuse-reports';
	import TimeSeriesChart, {
		type ChartSeries
	} from '$lib/features/projects/components/monitoring/TimeSeriesChart.svelte';
	import { cn } from '$lib/utils/cn';
	import { abuseSeverityLabel, showHiddenCharacters } from '../../abuse';
	import {
		countsAcrossContainers,
		describeRule,
		describeVisitors,
		evidenceChart,
		formatMeasure,
		measureLabel,
		portLabel,
		readEvidence
	} from '../../evidence';
	import { ADMIN_TIMEZONE, formatNumber, formatWibDateTime } from '../../format';
	import ReportedText from './ReportedText.svelte';

	let { detail }: { detail: AbuseReportDetail } = $props();

	const evidence = $derived(readEvidence(detail.evidence));
	const rule = $derived(evidence ? describeRule(evidence) : null);
	const chart = $derived(evidence ? evidenceChart(evidence) : null);
	const visitors = $derived(evidence ? describeVisitors(evidence) : null);
	const partial = $derived(
		evidence?.minutes.filter((minute) => minute.gaps.length > 0).length ?? 0
	);
	const countedTwice = $derived(
		evidence && chart ? countsAcrossContainers(evidence, chart.measure) : false
	);
	const measures = $derived(
		evidence
			? [...new Set([...Object.keys(evidence.thresholds), ...Object.keys(evidence.peak)])]
			: []
	);
	const series = $derived<ChartSeries[]>(
		chart
			? [
					{ label: measureLabel(chart.measure), tone: 'primary', kind: 'bars' },
					...(chart.limit !== null
						? [{ label: 'Batas', tone: 'limit', dashed: true } as const]
						: [])
				]
			: []
	);

	const clock = new Intl.DateTimeFormat('id-ID', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: ADMIN_TIMEZONE
	});
	const day = new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		timeZone: ADMIN_TIMEZONE
	});
	const minuteTime = (seconds: number) => {
		const date = new Date(seconds * 1000);
		return `${chart?.spansDays ? `${day.format(date)}, ` : ''}${clock.format(date)}`;
	};
	/**
	 * A tick has room for a time or a date, not both: the date at midnight, the time elsewhere. Ticks
	 * between two minutes stay blank, or a short chart would print each minute twice.
	 */
	const axisTime = (seconds: number) => {
		if (seconds % 60 !== 0) return '';
		const date = new Date(seconds * 1000);
		const time = clock.format(date);
		return chart?.spansDays && time === '00.00' ? day.format(date) : time;
	};
	/** Whole numbers only: there is no half an address. */
	const INCREMENTS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 50_000];
</script>

<section
	aria-labelledby="report-evidence"
	class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-5"
	data-testid="report-evidence"
>
	<h2 id="report-evidence" class="text-base">Temuan detektor</h2>
	{#if !evidence || !rule}
		<p class="text-sm text-foreground">
			Detektornya tidak menyertakan angka. Cek proyeknya dulu sebelum menindak.
		</p>
	{:else}
		<div class="flex flex-col gap-1 text-sm text-foreground">
			<p class="font-semibold wrap-anywhere">
				{rule.label}{evidence.severity
					? `, tingkat ${abuseSeverityLabel(evidence.severity).toLowerCase()}`
					: ''}
			</p>
			<p>{rule.meaning}</p>
		</div>
		<div
			class="flex items-start gap-2 rounded-control border border-warning/30 bg-accent-soft px-3 py-2 text-sm text-foreground"
			data-testid="evidence-caveat"
		>
			<WarningIcon size={18} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
			<p><strong class="font-semibold">Ini belum bukti.</strong> {rule.caveat}</p>
		</div>

		{#if evidence.container || visitors}
			<div class="flex flex-col gap-1 text-sm text-foreground" data-testid="evidence-container">
				{#if evidence.container}
					<p class="wrap-anywhere">
						Container {evidence.container.process ?? 'tanpa nama'}{evidence.container.replica ===
						null
							? ''
							: `, replika ke-${evidence.container.replica + 1}`}{evidence.container
							.cpuLimitMillis === null
							? ''
							: `, batas ${formatNumber(evidence.container.cpuLimitMillis / 1000)} core`}
					</p>
				{/if}
				{#if visitors}<p>{visitors}</p>{/if}
			</div>
		{/if}

		{#if measures.length > 0}
			<table class="w-full text-left text-sm" data-testid="evidence-peaks">
				<caption class="sr-only">Angka tertinggi dan batasnya dalam satu menit</caption>
				<thead>
					<tr class="border-b border-border text-xs text-muted">
						<th scope="col" class="py-2 pr-2 font-medium">Dalam satu menit</th>
						<th scope="col" class="px-2 py-2 text-right font-medium">Tertinggi</th>
						<th scope="col" class="py-2 pl-2 text-right font-medium">Batas</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border">
					{#each measures as measure (measure)}
						{@const limit = evidence.thresholds[measure]}
						{@const peak = evidence.peak[measure]}
						{@const over = limit !== undefined && peak >= limit}
						<tr class={over ? 'font-semibold' : ''}>
							<th
								scope="row"
								class={cn('py-2 pr-2 wrap-anywhere', over ? 'font-semibold' : 'font-normal')}
								>{measureLabel(measure)}</th
							>
							<td class="px-2 py-2 text-right tabular-nums"
								>{peak === undefined ? '–' : formatMeasure(measure, peak)}</td
							>
							<td class="py-2 pl-2 text-right tabular-nums"
								>{limit === undefined ? '–' : formatMeasure(measure, limit)}</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}

		{#if chart}
			<figure class="flex min-w-0 flex-col gap-2" data-testid="evidence-chart">
				<figcaption class="text-sm text-foreground">
					<span class="font-semibold">{measureLabel(chart.measure)} per menit.</span>
					Tertinggi di grafik ini {formatMeasure(chart.measure, chart.highest.value)} pada
					{minuteTime(chart.highest.t)} WIB{chart.limit === null
						? ''
						: `, batasnya ${formatMeasure(chart.measure, chart.limit)}`}.
				</figcaption>
				<TimeSeriesChart
					columns={chart.columns}
					{series}
					xRange={chart.xRange}
					formatValue={(value) => formatMeasure(chart.measure, value)}
					formatAxisTime={axisTime}
					formatPointTime={minuteTime}
					increments={INCREMENTS}
				/>
				<p class="text-xs text-foreground/70">
					Hanya menit yang melewati salah satu batas detektor. Menit lain di bawah batas atau tidak
					ada datanya.
					{#if partial > 0}
						{formatNumber(partial)} menit teramati sebagian, jadi angka aslinya bisa lebih tinggi.
					{/if}
					{#if countedTwice}
						Tujuan yang sama dari beberapa container dihitung lebih dari sekali.
					{/if}
				</p>
			</figure>
			<LearnMore topic="dalam tabel" label="Angka per menit" testid="evidence-minutes">
				<div class="rounded-control border border-border">
					<table class="w-full text-left text-sm text-foreground">
						<caption class="sr-only">{measureLabel(chart.measure)} per menit</caption>
						<thead>
							<tr class="border-b border-border text-xs text-muted">
								<th scope="col" class="px-3 py-2 font-medium">Menit berakhir (WIB)</th>
								<th scope="col" class="px-3 py-2 text-right font-medium"
									>{measureLabel(chart.measure)}</th
								>
							</tr>
						</thead>
						<tbody class="divide-y divide-border">
							{#each evidence.minutes as minute, index (index)}
								{@const value = minute.values[chart.measure]}
								<tr>
									<th scope="row" class="px-3 py-2 font-normal">
										{minuteTime(minute.t)}
										{#if minute.gaps.length > 0}
											<span class="block text-xs text-muted">{minute.gaps.join(', ')}</span>
										{/if}
									</th>
									<td class="px-3 py-2 text-right tabular-nums"
										>{value === undefined ? '–' : formatMeasure(chart.measure, value)}</td
									>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</LearnMore>
		{:else}
			<p class="text-sm text-muted">Angka per menitnya tidak ada.</p>
		{/if}

		{#if evidence.ports.length > 0}
			<div class="flex flex-col gap-1 text-sm" data-testid="evidence-ports">
				<h3 class="text-sm font-semibold text-foreground">
					Paling banyak 5 port teratas, menit terakhir
				</h3>
				<ul class="flex flex-col gap-1 text-foreground">
					{#each evidence.ports as port, index (index)}
						<li class="flex flex-wrap justify-between gap-x-3">
							<span class="font-mono wrap-anywhere">{showHiddenCharacters(portLabel(port))}</span>
							{#if port.connections !== null}
								<span class="tabular-nums">{formatNumber(port.connections)} koneksi</span>
							{/if}
						</li>
					{/each}
				</ul>
				<p class="text-xs text-foreground/70">Alamat tujuannya tidak pernah dicatat.</p>
			</div>
		{/if}

		{#if evidence.other.length > 0}
			<LearnMore topic="dari detektor" label="Data lain" testid="evidence-other">
				<dl class="flex flex-col gap-2">
					{#each evidence.other as [key, value] (key)}
						<div>
							<dt class="font-mono text-xs text-muted">{key}</dt>
							<dd>
								<ReportedText
									mono
									text={typeof value === 'string' ? value : JSON.stringify(value, null, 1)}
								/>
							</dd>
						</div>
					{/each}
				</dl>
			</LearnMore>
		{/if}
		<p class="text-xs text-muted">
			Pertama {formatWibDateTime(detail.report.first_seen_at)}, terakhir
			{formatWibDateTime(detail.report.last_seen_at)}.
		</p>
	{/if}
</section>
