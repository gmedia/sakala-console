<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { ApiError } from '$lib/api/errors';
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { UsageScope } from '$lib/api/resources/usage';
	import Button from '$lib/components/ui/Button.svelte';
	import { ErrorIcon } from '$lib/components/icons';
	import { createValkeysQuery } from '$lib/features/valkeys/queries';
	import { USAGE_COPY } from '../copy';
	import { DEFAULT_USAGE_PERIOD, usagePeriods, type UsagePeriod } from '../periods';
	import { createWorkspaceQuotasQuery, createWorkspaceUsageQuery } from '../queries';
	import PeriodPicker from './PeriodPicker.svelte';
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
		isSeat?: boolean;
		advice?: ComponentProps<typeof QuotaMeters>['advice'];
		projectHref: (projectId: string) => string;
	};

	let {
		workspaceId,
		scope,
		limits,
		period = $bindable(),
		canAct,
		isSeat = false,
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
	// The quota does not say a store's mode, and only a cache may run full. Asked once a store is near
	// its limit; admins have no route for it, so there the row explains both.
	const valkeyNear = $derived(
		quotasQuery.data?.quotas.some((gauge) => gauge.quota === 'valkey_usage' && gauge.level) ?? false
	);
	const valkeysQuery = createValkeysQuery(() =>
		scope === 'app' && valkeyNear ? workspaceId : null
	);
	const valkeyModes = $derived(
		Object.fromEntries((valkeysQuery.data ?? []).map((store) => [store.id, store.mode]))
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
		{isSeat}
		{valkeyModes}
		{advice}
	/>
{:else}
	{@render failure(USAGE_COPY.quotas.error, quotasQuery.isFetching, quotasQuery.refetch)}
{/if}

{#if metering && !turnedOff}
	<section
		class="flex min-w-0 flex-col gap-4"
		aria-labelledby="usage-history-title"
		data-testid="usage-history"
	>
		<!-- The picker stays through loading and errors, so another period is always one step away. -->
		<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
			<h2 id="usage-history-title" class="font-sans text-base font-semibold text-foreground">
				{USAGE_COPY.history.title}
			</h2>
			{#if periods.length > 1}
				<PeriodPicker {periods} period={currentPeriod} onPeriod={(next) => (period = next)} />
			{/if}
		</div>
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
			<UsageHistory usage={usageQuery.data} fetching={usageQuery.isPlaceholderData} {projectHref} />
		{:else}
			{@render failure(USAGE_COPY.history.error, usageQuery.isFetching, usageQuery.refetch)}
		{/if}
	</section>
{/if}
