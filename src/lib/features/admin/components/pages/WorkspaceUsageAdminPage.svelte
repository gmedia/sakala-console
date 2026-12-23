<script lang="ts">
	import { resolve } from '$app/paths';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import WorkspaceUsage from '$lib/features/usage/components/WorkspaceUsage.svelte';
	import { USAGE_COPY } from '$lib/features/usage/copy';
	import {
		DEFAULT_USAGE_PERIOD,
		readUsagePeriod,
		usageAvailable,
		USAGE_PERIOD_PARAM,
		type UsagePeriod
	} from '$lib/features/usage/periods';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { UsageIcon } from '$lib/components/icons';
	import { useListUrl } from '../../list-url.svelte';
	import { createAdminWorkspaceQuery } from '../../queries';
	import AdminError from '../AdminError.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';

	/** What the members of this workspace see on their Pemakaian page, read as an admin. */
	let { id }: { id: string } = $props();

	const query = createAdminWorkspaceQuery(() => id);
	const workspace = $derived(query.data?.workspace);
	// Which features are on, metering included, is the same for every workspace of the server.
	const limitsQuery = createPilotLimitsQuery();

	const url = useListUrl();
	const period = $derived(readUsagePeriod(url.search));
	const setPeriod = (next: UsagePeriod) =>
		url.update({ [USAGE_PERIOD_PARAM]: next === DEFAULT_USAGE_PERIOD ? null : next });
	const projectHref = (projectId: string) => resolve(`/admin/projects/${projectId}`);
</script>

<AdminPageHeader
	title={USAGE_COPY.title}
	documentTitle={workspace ? `${USAGE_COPY.title} · ${workspace.name}` : USAGE_COPY.title}
	crumbs={[
		{ label: 'Workspace', href: resolve('/admin/workspaces') },
		{ label: workspace?.name ?? '...', href: resolve(`/admin/workspaces/${id}`) },
		{ label: USAGE_COPY.title }
	]}
/>

{#if query.isError && !query.data}
	<AdminError error={query.error} what="workspace" onRetry={() => query.refetch()} />
{:else if limitsQuery.isError && !limitsQuery.data}
	<AdminError error={limitsQuery.error} what="pemakaian" onRetry={() => limitsQuery.refetch()} />
{:else if !workspace || limitsQuery.isPending}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else if !usageAvailable(limitsQuery.data)}
	<EmptyState
		icon={UsageIcon}
		tone="muted"
		title="Pemakaian belum tersedia"
		description="API server ini belum punya data pemakaian per workspace."
	/>
{:else}
	<ListPageLayout>
		<WorkspaceUsage
			workspaceId={id}
			scope="admin"
			limits={limitsQuery.data}
			bind:period={() => period, setPeriod}
			canAct={false}
			isSeat={workspace.type === 'class_seat'}
			{projectHref}
		/>
	</ListPageLayout>
{/if}
