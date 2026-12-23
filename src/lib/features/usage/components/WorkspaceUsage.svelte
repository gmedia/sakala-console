<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { ApiError } from '$lib/api/errors';
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { UsageScope } from '$lib/api/resources/usage';
	import Button from '$lib/components/ui/Button.svelte';
	import { ErrorIcon } from '$lib/components/icons';
	import { USAGE_COPY } from '../copy';
	import { DEFAULT_USAGE_PERIOD, usagePeriods, type UsagePeriod } from '../periods';
	import { createWorkspaceQuotasQuery, createWorkspaceUsageQuery } from '../queries';
	import QuotaMeters from './QuotaMeters.svelte';
	import UsageHistory from './UsageHistory.svelte';

	/**
	 * What one workspace uses: now against each limit, and per day while the server meters it. The
	 * same for members and admins; the two read it from their own routes and link to their own pages.
	 */
	type Props = {
		workspaceId: string;
		scope: UsageScope;
		/** Any workspace's limits say whether metering is on; the rest hides features the server lacks. */
		limits: PilotLimits | undefined;
		period: UsagePeriod;
		canAct: boolean;
		advice?: ComponentProps<typeof QuotaMeters>['advice'];
		projectHref: (projectId: string) => string;
	};

	let {
		workspaceId,
		scope,
		limits,
		period = $bindable(),
		canAct,
		advice = null,
		projectHref
	}: Props = $props();

	const metering = $derived(limits?.usage_metering?.enabled ? limits.usage_metering : null);
	const periods = $derived(metering ? usagePeriods(metering) : []);
	/** A period from the address this server does not answer falls back to one it does. */
	const currentPeriod = $derived(
		periods.includes(period) ? period : (periods.at(-1) ?? DEFAULT_USAGE_PERIOD)
	);

	const quotasQuery = createWorkspaceQuotasQuery(
		() => scope,
		() => workspaceId
	);
	const usageQuery = createWorkspaceUsageQuery(
		() => scope,
		() => workspaceId,
		() => currentPeriod,
		() => ({ enabled: metering !== null })
	);
	/** Metering was switched off while the page was open: nothing to retry, so nothing to show. */
	const turnedOff = $derived(
		usageQuery.error instanceof ApiError && usageQuery.error.status === 404
	);
</script>

{#snippet failure(message: string, busy: boolean, retry: () => unknown)}
	<div
		role="alert"
		class="flex flex-wrap items-center gap-3 rounded-card border border-error/20 bg-error/5 p-4 text-error"
	>
		<ErrorIcon size={24} weight="fill" aria-hidden="true" />
		<p class="min-w-0 flex-1 basis-48 text-sm font-medium">{message}</p>
		<Button variant="secondary" onclick={() => retry()} disabled={busy}>
			{busy ? USAGE_COPY.retrying : USAGE_COPY.retry}
		</Button>
	</div>
{/snippet}

{#if quotasQuery.isPending}
	<div class="surface-card flex flex-col gap-4 p-4 sm:p-6" role="status">
		<span class="sr-only">{USAGE_COPY.quotas.loading}</span>
		<div class="skeleton h-5 w-40"></div>
		<div class="skeleton h-32 w-full"></div>
	</div>
{:else if quotasQuery.data}
	<QuotaMeters
		gauges={quotasQuery.data.quotas}
		{limits}
		workspaceId={scope === 'app' ? workspaceId : null}
		{canAct}
		{advice}
	/>
{:else}
	{@render failure(USAGE_COPY.quotas.error, quotasQuery.isFetching, quotasQuery.refetch)}
{/if}

{#if metering && !turnedOff}
	{#if usageQuery.isPending}
		<div class="grid gap-4 lg:grid-cols-2" role="status">
			<span class="sr-only">{USAGE_COPY.history.loading}</span>
			{#each [1, 2] as item (item)}
				<div class="surface-card flex flex-col gap-3 p-4" aria-hidden="true">
					<div class="skeleton h-5 w-32"></div>
					<div class="skeleton h-44 w-full"></div>
				</div>
			{/each}
		</div>
	{:else if usageQuery.data}
		<UsageHistory
			usage={usageQuery.data}
			{periods}
			period={currentPeriod}
			onPeriod={(next) => (period = next)}
			fetching={usageQuery.isPlaceholderData}
			{projectHref}
		/>
	{:else}
		{@render failure(USAGE_COPY.history.error, usageQuery.isFetching, usageQuery.refetch)}
	{/if}
{/if}
