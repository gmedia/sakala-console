<script lang="ts">
	// Links are resolveRoute() output from the caller.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { UsageProject } from '$lib/api/resources/usage';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { USAGE_COPY } from '../copy';
	import { readBuilds, readJobs, readWeb, readWorker } from '../days';
	import { formatCount, formatUsageTime } from '../format';

	type Props = {
		projects: readonly UsageProject[];
		/** All of them; more than `projects` when the API cut the list. */
		count: number;
		projectHref: (projectId: string) => string;
	};

	let { projects, count, projectHref }: Props = $props();

	const COPY = USAGE_COPY.projects;
	const SHOWN_AT_FIRST = 10;
	/** Enough of an ID to tell two projects without a name apart. */
	const ID_TAIL = 4;

	let showAll = $state(false);
	const shown = $derived(showAll ? projects : projects.slice(0, SHOWN_AT_FIRST));

	const containerSeconds = (project: UsageProject) => readWeb(project) + readWorker(project);
	/** The API sorts by container time, but the bar should not depend on it. */
	const most = $derived(Math.max(0, ...projects.map(containerSeconds)));
	const hasGone = $derived(shown.some((project) => project.state === 'gone'));

	/** Nothing ran and nothing should have: a static site, or a project that only ever built. */
	const hadNoContainer = (project: UsageProject) =>
		project.coverage_ratio === null && containerSeconds(project) === 0;

	/** Container time always, in words when there was none to count; the rest only when it was used. */
	function figures(project: UsageProject): { label: string; value: string }[] {
		return [
			{
				label: COPY.containers,
				value: hadNoContainer(project)
					? COPY.noContainer
					: formatUsageTime(containerSeconds(project)),
				used: true
			},
			{
				label: COPY.workers,
				value: formatUsageTime(readWorker(project)),
				used: project.worker_container_minutes > 0
			},
			{
				label: COPY.jobs,
				value: formatUsageTime(readJobs(project)),
				used: project.job_seconds > 0
			},
			{
				label: COPY.builds,
				value: formatUsageTime(readBuilds(project)),
				used: project.build_seconds > 0
			}
		].filter((figure) => figure.used);
	}
</script>

<section
	class="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5"
	aria-labelledby="usage-projects-title"
	data-testid="usage-projects"
>
	<div class="flex flex-col gap-1">
		<h3 id="usage-projects-title" class="font-sans text-base font-semibold text-foreground">
			{COPY.title}
		</h3>
		<p class="text-sm text-muted">{projects.length > 0 ? COPY.description : COPY.empty}</p>
	</div>
	{#if projects.length > 0}
		<ul class="divide-y divide-border border-t border-border">
			{#each shown as project (project.project_id)}
				{@const seconds = containerSeconds(project)}
				<li
					class="grid min-w-0 gap-x-6 gap-y-2 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
					data-testid="usage-project"
				>
					<p class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 self-start text-sm">
						{#if project.name === null}
							<span class="text-muted"
								>{COPY.gone}
								<span class="font-mono text-xs">…{project.project_id.slice(-ID_TAIL)}</span></span
							>
						{:else if project.state === 'present'}
							<a
								href={projectHref(project.project_id)}
								class="inline-flex min-h-6 min-w-0 items-center font-medium wrap-anywhere text-primary-dark underline underline-offset-2"
								>{project.name}</a
							>
						{:else}
							<span class="min-w-0 font-medium wrap-anywhere">{project.name}</span>
							{#if project.state === 'deleted'}<Badge tone="muted">{COPY.deleted}</Badge>{/if}
						{/if}
					</p>
					<div class="flex min-w-0 flex-col gap-1.5">
						{#if seconds > 0}
							<!-- The share again, for the eye only: the hours are written out below it. -->
							<span class="flex h-2 w-full" aria-hidden="true">
								<span
									class="h-full min-w-0.5 rounded-full bg-primary"
									style:width="{(seconds / most) * 100}%"
								></span>
							</span>
						{/if}
						<dl class="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
							{#each figures(project) as figure (figure.label)}
								<div class="flex gap-1.5">
									<dt class="text-muted">{figure.label}</dt>
									<dd class="text-foreground">{figure.value}</dd>
								</div>
							{/each}
						</dl>
						{#if project.incomplete_days > 0}
							<p class="text-xs text-muted">
								{COPY.incomplete(formatCount(project.incomplete_days))}
							</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#if projects.length > shown.length}
			<Button variant="secondary" size="sm" class="self-start" onclick={() => (showAll = true)}>
				{COPY.showAll(formatCount(projects.length))}
			</Button>
		{:else if count > projects.length}
			<p class="text-sm text-foreground" data-testid="usage-projects-cut">
				{COPY.cut(formatCount(projects.length), formatCount(count))}
			</p>
		{/if}
		{#if hasGone}
			<p class="text-xs text-muted" data-testid="usage-projects-gone">{COPY.goneNote}</p>
		{/if}
		<p class="text-xs text-muted">{COPY.storageNote}</p>
	{/if}
</section>
