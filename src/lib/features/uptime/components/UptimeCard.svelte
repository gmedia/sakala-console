<script lang="ts">
	import { resolve } from '$app/paths';
	import Envelope from 'phosphor-svelte/lib/EnvelopeSimple';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { ErrorIcon } from '$lib/components/icons';
	import { formatDuration, formatRelativeTime, formatShortDateTime } from '$lib/utils/date';
	import {
		UPTIME_COPY as COPY,
		UPTIME_VISIBLE_INCIDENTS,
		downtimeLabel,
		failureLabel,
		incidentDurationSeconds,
		incidentOutcome,
		isUptimeOff,
		uptimeSince,
		uptimeStatusView
	} from '../presentation';
	import { createProjectUptimeQuery } from '../queries';

	type Props = { projectId: string };

	let { projectId }: Props = $props();

	const uid = $props.id();
	const query = createProjectUptimeQuery(
		() => projectId,
		() => true
	);
	const uptime = $derived(query.data);
	const view = $derived(uptime ? uptimeStatusView(uptime) : null);
	// Times are said against the moment the answer arrived, so they do not drift between polls.
	const now = $derived(query.dataUpdatedAt || Date.now());
	const since = $derived(uptime ? uptimeSince(uptime) : null);
	const openIncident = $derived(uptime?.incidents.find((incident) => incident.ended_at === null));
	let showAll = $state(false);
	const incidents = $derived(
		uptime ? (showAll ? uptime.incidents : uptime.incidents.slice(0, UPTIME_VISIBLE_INCIDENTS)) : []
	);
	const hidden = $derived(uptime ? uptime.incidents.length - UPTIME_VISIBLE_INCIDENTS : 0);

	function deploymentLogHref(deploymentId: string): string {
		return `${resolve('/(app)/projects/[id]/deployments/[deploymentId]', { id: projectId, deploymentId })}#deployment-logs`;
	}
</script>

{#if !isUptimeOff(query.error)}
	<section
		aria-labelledby="{uid}-title"
		aria-busy={query.isPending}
		class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-6"
		data-testid="uptime-card"
	>
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<h2 id="{uid}-title" class="font-sans text-base font-semibold text-foreground">
				{COPY.title}
			</h2>
			{#if view}
				<Badge tone={view.tone}>{view.label}</Badge>
			{/if}
		</div>

		{#if query.isPending}
			<div role="status" class="flex flex-col gap-2">
				<span class="sr-only">{COPY.loading}</span>
				<div class="skeleton h-4 w-2/3" aria-hidden="true"></div>
				<div class="skeleton h-4 w-1/2" aria-hidden="true"></div>
			</div>
		{:else if query.isError || !uptime || !view}
			<div role="alert" class="flex flex-wrap items-center gap-3">
				<ErrorIcon size={20} class="shrink-0 text-error" aria-hidden="true" />
				<p class="min-w-0 flex-1 text-sm text-foreground">{COPY.error}</p>
				<Button
					variant="secondary"
					size="sm"
					onclick={() => query.refetch()}
					disabled={query.isFetching}
				>
					{COPY.retry}
				</Button>
			</div>
		{:else}
			{#if view.sentence}
				<p class="text-sm text-foreground" data-testid="uptime-sentence">
					{view.sentence}
					{#if uptime.status === 'down' && openIncident?.deployment_id}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- resolve() output with a hash -->
						<a
							href={deploymentLogHref(openIncident.deployment_id)}
							class="font-medium text-primary-dark underline underline-offset-2">{COPY.viewLog}</a
						>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}
				</p>
			{/if}

			{#if uptime.status !== 'unknown' || uptime.downtime_seconds_7d > 0}
				<dl class="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
					{#if since}
						<div class="min-w-0">
							<dt class="text-xs text-muted">{COPY.since}</dt>
							<dd class="text-sm font-medium text-foreground tabular-nums">
								<time datetime={since} data-testid="uptime-since"
									>{formatShortDateTime(since, new Date(now))}</time
								>
							</dd>
						</div>
					{/if}
					{#if uptime.last_checked_at}
						<div class="min-w-0">
							<dt class="text-xs text-muted">{COPY.lastChecked}</dt>
							<dd class="text-sm font-medium text-foreground">
								<time
									datetime={uptime.last_checked_at}
									title={formatShortDateTime(uptime.last_checked_at, new Date(now))}
									>{formatRelativeTime(uptime.last_checked_at, now)}</time
								>
							</dd>
						</div>
					{/if}
					<div class="min-w-0">
						<dt class="text-xs text-muted">{COPY.downtime}</dt>
						<dd class="text-sm font-medium text-foreground" data-testid="uptime-downtime">
							{downtimeLabel(uptime.downtime_seconds_7d)}
						</dd>
					</div>
				</dl>
			{/if}

			<div class="flex flex-col gap-2 border-t border-border pt-4">
				<h3 id="{uid}-incidents" class="text-sm font-semibold text-foreground">
					{COPY.incidentsTitle}
				</h3>
				{#if uptime.incidents.length === 0}
					<p class="text-sm text-muted">{COPY.noIncidents}</p>
				{:else}
					<ul
						id="{uid}-incident-list"
						aria-labelledby="{uid}-incidents"
						class="flex flex-col divide-y divide-border"
					>
						{#each incidents as incident (incident.id)}
							<li
								class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
								data-testid="uptime-incident"
							>
								<time datetime={incident.started_at} class="text-foreground tabular-nums sm:w-44"
									>{formatShortDateTime(incident.started_at, new Date(now))}</time
								>
								<span class="font-medium text-foreground">
									{failureLabel(incident.reason, incident.status_code)}
								</span>
								<span class="text-muted">
									{formatDuration(incidentDurationSeconds(incident, now))}
								</span>
								<Badge tone={incident.ended_at === null ? 'error' : 'neutral'}>
									{incidentOutcome(incident)}
								</Badge>
								{#if incident.notified}
									<span class="inline-flex items-center gap-1 text-xs text-muted">
										<Envelope size={14} aria-hidden="true" />
										{COPY.emailed}
									</span>
								{/if}
							</li>
						{/each}
					</ul>
					{#if hidden > 0}
						<div>
							<Button
								variant="link"
								aria-expanded={showAll}
								aria-controls="{uid}-incident-list"
								onclick={() => (showAll = !showAll)}
							>
								{showAll ? COPY.showFewer : COPY.showAll(uptime.incidents.length)}
							</Button>
						</div>
					{/if}
				{/if}
			</div>

			<LearnMore topic={COPY.learnTopic} testid="uptime-help">
				<p>{COPY.learn(uptime.policy)}</p>
				<p>{COPY.learnNotify}</p>
			</LearnMore>
		{/if}
	</section>
{/if}
