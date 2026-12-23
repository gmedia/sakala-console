<script lang="ts">
	import type { WorkspaceUsage } from '$lib/api/resources/usage';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { UsageIcon } from '$lib/components/icons';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { formatBytes } from '$lib/utils/bytes';
	import { cn } from '$lib/utils/cn';
	import { USAGE_COPY } from '../copy';
	import {
		computeDays,
		dataNotes,
		dayTotal,
		isOverdue,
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
	import ProjectUsageCard from './ProjectUsageCard.svelte';
	import UsageChartCard from './UsageChartCard.svelte';

	type Props = {
		usage: WorkspaceUsage;
		/** A newer period is on its way while the old one stays on screen. */
		fetching?: boolean;
		projectHref: (projectId: string) => string;
	};

	let { usage, fetching = false, projectHref }: Props = $props();

	const COPY = USAGE_COPY.history;
	const CHARTS = USAGE_COPY.charts;
	/** Ticks on a size axis: powers of two from 1 B, so they read 64 KB, 256 MB, 1 GB. */
	const BYTE_STEPS: readonly number[] = Array.from({ length: 45 }, (_, power) => 2 ** power);
	const STORAGE_KINDS: readonly StorageKind[] = ['database', 'bucket', 'valkey'];

	const days = $derived(recordedDays(usage));
	const compute = $derived(usage.totals.compute);
	const storage = $derived(usage.totals.storage);
	const notes = $derived(dataNotes(usage));

	const hasWorkers = $derived((compute?.worker_container_minutes ?? 0) > 0);
	const hasJobs = $derived((compute?.job_seconds ?? 0) > 0);
	/** Something ran, or something may have run while nobody was watching: never "nothing was used". */
	const partlySeen = $derived((compute?.incomplete_days ?? 0) > 0);
	const hasContainers = $derived(
		(compute?.web_container_minutes ?? 0) > 0 || hasWorkers || partlySeen
	);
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
		if (dayTotal(peak) === 0) return COPY.noneSeen;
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
</script>

<div
	class={cn('flex min-w-0 flex-col gap-4', fetching && 'opacity-70 transition-opacity')}
	aria-busy={fetching}
>
	{#if !compute}
		<EmptyState
			icon={UsageIcon}
			tone="muted"
			title={neverCounted ? COPY.nothingKnown : COPY.nothingYet}
			description={neverCounted
				? COPY.nothingKnownText
				: isOverdue(usage)
					? COPY.nothingYetOverdue
					: COPY.nothingYetText}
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
