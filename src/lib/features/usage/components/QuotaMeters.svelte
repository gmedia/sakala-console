<script lang="ts">
	// Links are resolveRoute() output from the features' routes modules.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { QuotaGauge } from '$lib/api/resources/usage';
	import { ErrorIcon, SuccessIcon } from '$lib/components/icons';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { bucketHref } from '$lib/features/buckets/routes';
	import StorageBar from '$lib/features/databases/components/StorageBar.svelte';
	import { valkeyHref } from '$lib/features/valkeys/routes';
	import { cn } from '$lib/utils/cn';
	import { USAGE_COPY } from '../copy';
	import { quotaGroups, quotaSummary, type QuotaRow, type ValkeyModes } from '../quotas';

	type Props = {
		gauges: readonly QuotaGauge[];
		/** Says which features this server has; without it every quota with a limit is shown. */
		limits: PilotLimits | undefined;
		/** Whose buckets and stores to link to; `null` for a reader without those pages (an admin). */
		workspaceId: string | null;
		/** Whether the reader can do anything about a full quota themselves. */
		canAct: boolean;
		/** A class limits builds on its own as well, which this figure leaves out. */
		isSeat?: boolean;
		valkeyModes?: ValkeyModes;
		/** Who to ask for more, shown only when something is near its limit. */
		advice?: { text: string; link?: { label: string; href: string } } | null;
	};

	let {
		gauges,
		limits,
		workspaceId,
		canAct,
		isSeat = false,
		valkeyModes = {},
		advice = null
	}: Props = $props();

	const COPY = USAGE_COPY.quotas;
	const groups = $derived(quotaGroups(gauges, limits, valkeyModes));
	const summary = $derived(quotaSummary(groups));

	function resourceHref(row: QuotaRow): string | null {
		if (!workspaceId || !row.resource) return null;
		return row.kind === 'valkey_usage'
			? valkeyHref(workspaceId, row.resource.id)
			: bucketHref(workspaceId, row.resource.id);
	}
</script>

<section
	class="surface-card flex min-w-0 flex-col gap-5 p-4 sm:p-6"
	aria-labelledby="usage-quotas-title"
	data-testid="usage-quotas"
>
	<div class="flex flex-col gap-1">
		<h2 id="usage-quotas-title" class="font-sans text-base font-semibold text-foreground">
			{COPY.title}
		</h2>
		<p class="flex items-start gap-1.5 text-sm text-foreground" data-testid="usage-quotas-summary">
			{#if summary.state !== 'ok'}
				<ErrorIcon size={20} class="shrink-0 text-warning" aria-hidden="true" />
			{:else}
				<SuccessIcon size={20} class="shrink-0 text-success" aria-hidden="true" />
			{/if}
			{summary.text}
		</p>
		{#if advice && summary.state === 'near'}
			<p class="text-sm text-muted" data-testid="usage-quotas-advice">
				{advice.text}
				{#if advice.link}
					<a
						href={advice.link.href}
						class="inline-flex min-h-6 items-center font-medium text-primary-dark underline underline-offset-2"
						>{advice.link.label}</a
					>
				{/if}
			</p>
		{/if}
	</div>

	<div class="grid min-w-0 gap-x-8 gap-y-6 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
		{#each groups as group (group.id)}
			<!-- Storage has the most rows, so it takes the two columns beside the others. -->
			<div
				class={cn(
					'flex min-w-0 flex-col gap-4',
					group.id === 'storage' && 'lg:col-span-2 lg:col-start-2 lg:row-span-2 lg:row-start-1'
				)}
			>
				<h3 class="text-sm font-semibold text-primary-dark">{group.title}</h3>
				<ul
					class={cn(
						'grid min-w-0 content-start gap-x-8 gap-y-4',
						group.id === 'storage' && 'sm:grid-cols-2'
					)}
				>
					{#each group.rows as row (row.id)}
						{@const href = resourceHref(row)}
						<li class="flex min-w-0 flex-col gap-1.5" data-testid={`quota-${row.kind}`}>
							<p class="min-w-0 text-sm wrap-anywhere text-foreground">
								{row.label}
								{#if row.resource}
									{#if href}
										<a
											{href}
											class="inline-flex min-h-6 items-center font-mono text-primary-dark underline underline-offset-2"
											>{row.resource.name}</a
										>
									{:else}
										<span class="font-mono">{row.resource.name}</span>
									{/if}
								{/if}
							</p>
							{#if row.meter}
								<StorageBar
									meter={row.meter}
									label={row.resource ? `${row.label} ${row.resource.name}` : row.label}
								/>
							{:else}
								<p class="text-xs text-foreground tabular-nums">{row.text}</p>
							{/if}
							{#if isSeat && row.kind === 'builds_per_hour'}
								<p class="text-xs text-muted">{COPY.seatBuilds}</p>
							{/if}
							{#if row.consequence}
								<p class="text-xs text-foreground">
									{row.consequence}
									{#if canAct}{row.action}{/if}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>

	<LearnMore topic={COPY.how}>
		{#each COPY.howText as text (text)}
			<p>{text}</p>
		{/each}
	</LearnMore>
</section>
