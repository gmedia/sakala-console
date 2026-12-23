<script lang="ts">
	import { RadioGroup } from 'bits-ui';
	import type { WorkspaceUsage } from '$lib/api/resources/usage';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { UsageIcon } from '$lib/components/icons';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { BYTES_PER_MB, formatBytes } from '$lib/utils/bytes';
	import { cn } from '$lib/utils/cn';
	import { USAGE_COPY } from '../copy';
	import {
		computeDays,
		dataNotes,
		dayTotal,
		peakDay,
		readBuilds,
		readJobs,
		readWeb,
		readWorker,
		recordedDays,
		storageDays,
		type ChartDay,
		type StorageKind
	} from '../days';
	import {
		asWholeDayContainers,
		DURATION_AXIS_STEPS,
		formatAxisDuration,
		formatCount,
		formatDay,
		formatUsageTime
	} from '../format';
	import type { UsagePeriod } from '../periods';
	import ProjectUsageCard from './ProjectUsageCard.svelte';
	import UsageChartCard from './UsageChartCard.svelte';

	type Props = {
		usage: WorkspaceUsage;
		periods: readonly UsagePeriod[];
		period: UsagePeriod;
		onPeriod: (period: UsagePeriod) => void;
		/** A newer period is on its way while the old one stays on screen. */
		fetching?: boolean;
		projectHref: (projectId: string) => string;
	};

	let { usage, periods, period, onPeriod, fetching = false, projectHref }: Props = $props();

	const COPY = USAGE_COPY.history;
	const CHARTS = USAGE_COPY.charts;
	/** Ticks on a size axis: powers of two from 1 MB, so they read 256 MB, 512 MB, 1 GB. */
	const BYTE_STEPS: readonly number[] = Array.from(
		{ length: 24 },
		(_, power) => 2 ** power * BYTES_PER_MB
	);
	const STORAGE_KINDS: readonly StorageKind[] = ['database', 'bucket', 'valkey'];

	const days = $derived(recordedDays(usage));
	const compute = $derived(usage.totals.compute);
	const storage = $derived(usage.totals.storage);
	const notes = $derived(dataNotes(usage));

	const hasWorkers = $derived((compute?.worker_container_minutes ?? 0) > 0);
	const hasJobs = $derived((compute?.job_seconds ?? 0) > 0);
	const hasContainers = $derived((compute?.web_container_minutes ?? 0) > 0 || hasWorkers);
	const hasWork = $derived((compute?.build_seconds ?? 0) > 0 || hasJobs);

	// A part nobody used gets no series, tile, or legend: one colour needs no key.
	const containerDays = $derived(computeDays(days, hasWorkers ? [readWeb, readWorker] : [readWeb]));
	const containerSeries = $derived(
		hasWorkers
			? [{ label: CHARTS.containers.series.web }, { label: CHARTS.containers.series.worker }]
			: [{ label: CHARTS.containers.series.web }]
	);
	const workDays = $derived(computeDays(days, hasJobs ? [readJobs, readBuilds] : [readBuilds]));
	const workSeries = $derived(
		hasJobs
			? [{ label: CHARTS.work.series.jobs }, { label: CHARTS.work.series.builds }]
			: [{ label: CHARTS.work.series.builds }]
	);
	/** Only the kinds the workspace had in this period. */
	const storageCharts = $derived(
		STORAGE_KINDS.filter((kind) => storage?.[kind]).map((kind) => ({
			kind,
			days: storageDays(days, kind)
		}))
	);

	const totals = $derived(
		compute
			? [
					{ id: 'web', seconds: readWeb(compute), used: true },
					{ id: 'worker', seconds: readWorker(compute), used: hasWorkers },
					{ id: 'jobs', seconds: readJobs(compute), used: hasJobs },
					{ id: 'builds', seconds: readBuilds(compute), used: true }
				].filter((total) => total.used)
			: []
	) as { id: keyof typeof COPY.totalsTime; seconds: number }[];

	const countedDays = $derived(usage.period.closed_days + usage.period.metered_days);
	/** Nothing was counted, and nothing still will be: every recorded day was missed. */
	const neverCounted = $derived(countedDays === 0 && usage.period.missed_days > 0);

	function timeSummary(chartDays: readonly ChartDay[]): string {
		const peak = peakDay(chartDays);
		if (!peak) return '';
		return `Paling banyak ${formatUsageTime(dayTotal(peak))} pada ${formatDay(peak.day)}.`;
	}

	function containerSummary(chartDays: readonly ChartDay[]): string {
		const peak = peakDay(chartDays);
		const equal = peak && asWholeDayContainers(dayTotal(peak));
		return equal
			? `${timeSummary(chartDays).slice(0, -1)}, setara ${equal}.`
			: timeSummary(chartDays);
	}

	function sizeSummary(chartDays: readonly ChartDay[]): string {
		const peak = peakDay(chartDays);
		if (!peak) return 'Ukurannya belum pernah diketahui di rentang ini.';
		const newest = chartDays.findLast((day) => day.values.length > 0) as ChartDay;
		return newest.day === peak.day
			? `Terakhir ${formatBytes(dayTotal(newest))} pada ${formatDay(newest.day)}, paling besar di rentang ini.`
			: `Terakhir ${formatBytes(dayTotal(newest))} pada ${formatDay(newest.day)}, paling besar ${formatBytes(dayTotal(peak))} pada ${formatDay(peak.day)}.`;
	}

	function selectPeriod(value: string) {
		const next = periods.find((days) => String(days) === value);
		if (next !== undefined) onPeriod(next);
	}
</script>

<section
	class="flex min-w-0 flex-col gap-4"
	aria-labelledby="usage-history-title"
	data-testid="usage-history"
>
	<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
		<h2 id="usage-history-title" class="font-sans text-base font-semibold text-foreground">
			{COPY.title}
		</h2>
		{#if periods.length > 1}
			<RadioGroup.Root
				value={String(period)}
				onValueChange={selectPeriod}
				orientation="horizontal"
				aria-label={COPY.period}
				class="flex w-full rounded-control border border-border-strong bg-surface p-0.5 sm:w-auto"
			>
				{#each periods as option (option)}
					<RadioGroup.Item
						value={String(option)}
						class="min-h-control-lg flex-1 rounded-control px-1 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-foreground data-[state=checked]:bg-primary data-[state=checked]:text-white sm:min-h-control-sm sm:px-3"
					>
						{option} hari
					</RadioGroup.Item>
				{/each}
			</RadioGroup.Root>
		{/if}
	</div>

	<div
		class={cn('flex min-w-0 flex-col gap-4', fetching && 'opacity-70 transition-opacity')}
		aria-busy={fetching}
	>
		{#if !compute}
			<EmptyState
				icon={UsageIcon}
				tone="muted"
				title={neverCounted ? COPY.nothingKnown : COPY.nothingYet}
				description={neverCounted ? COPY.nothingKnownText : COPY.nothingYetText}
			/>
		{:else}
			<section class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-5" aria-label={COPY.totals}>
				{#if hasContainers || hasWork}
					<dl
						class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4"
						data-testid="usage-totals"
					>
						{#each totals as total (total.id)}
							<div class="flex min-w-0 flex-col">
								<dt class="text-sm text-muted">{COPY.totalsTime[total.id]}</dt>
								<dd class="text-xl font-semibold text-foreground">
									{#if compute.incomplete_days > 0}
										<span class="block text-xs font-normal text-muted">paling sedikit</span>
									{/if}
									{formatUsageTime(total.seconds)}
								</dd>
							</div>
						{/each}
					</dl>
				{:else}
					<p class="text-sm text-foreground" data-testid="usage-unused">{COPY.unused}</p>
				{/if}
				<p class="text-sm text-muted" data-testid="usage-counted">
					{formatCount(countedDays)} hari tercatat dari {formatCount(days.length)} hari sejak {formatDay(
						days[0].day
					)}.
				</p>
				{#if notes.length > 0}
					<dl
						class="grid gap-x-6 gap-y-3 border-t border-border pt-4 text-sm md:grid-cols-2"
						aria-label={COPY.notes}
						data-testid="usage-notes"
					>
						{#each notes as note (note.id)}
							<div class="flex min-w-0 flex-col" data-testid={`usage-note-${note.id}`}>
								<dt class="font-medium text-foreground">{note.title}: {note.days}</dt>
								<dd class="text-muted">{note.text}</dd>
							</div>
						{/each}
					</dl>
				{/if}
				<LearnMore topic={COPY.how}>
					{#each COPY.howText as text (text)}
						<p>{text}</p>
					{/each}
				</LearnMore>
			</section>

			<div class="grid min-w-0 gap-4 lg:grid-cols-2">
				{#if hasContainers}
					<UsageChartCard
						id="containers"
						title={CHARTS.containers.title}
						summary={containerSummary(containerDays)}
						days={containerDays}
						series={containerSeries}
						formatValue={formatUsageTime}
						formatAxis={formatAxisDuration}
						increments={DURATION_AXIS_STEPS}
					/>
				{/if}
				{#if hasWork}
					<UsageChartCard
						id="work"
						title={hasJobs ? CHARTS.work.title : CHARTS.builds.title}
						summary={timeSummary(workDays)}
						days={workDays}
						series={workSeries}
						formatValue={formatUsageTime}
						formatAxis={formatAxisDuration}
						increments={DURATION_AXIS_STEPS}
					/>
				{/if}
				{#each storageCharts as chart (chart.kind)}
					<UsageChartCard
						id={chart.kind}
						title={CHARTS[chart.kind].title}
						summary={sizeSummary(chart.days)}
						days={chart.days}
						series={[{ label: CHARTS.sizeColumn }]}
						formatValue={formatBytes}
						increments={BYTE_STEPS}
						noneLabel={CHARTS[chart.kind].none}
					/>
				{/each}
			</div>

			<ProjectUsageCard projects={usage.projects} count={usage.projects_count} {projectHref} />
		{/if}
	</div>
</section>
