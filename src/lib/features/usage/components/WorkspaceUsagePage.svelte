<script lang="ts">
	import { resolve, resolveRoute } from '$app/paths';
	import UsersThree from 'phosphor-svelte/lib/UsersThree';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { UsageIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { feedbackPath } from '$lib/features/feedback/context';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import WorkspaceNav from '$lib/features/workspaces/components/WorkspaceNav.svelte';
	import { WORKSPACE_PAGE_COPY } from '$lib/features/workspaces/panel';
	import {
		canManageProjects,
		isClassSeat,
		limitsWorkspaceId,
		workspaceLabel
	} from '$lib/features/workspaces/presentation';
	import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
	import { USAGE_COPY } from '../copy';
	import { usageAvailable, type UsagePeriod } from '../periods';
	import WorkspaceUsage from './WorkspaceUsage.svelte';

	let { workspaceId, period = $bindable() }: { workspaceId: string; period: UsagePeriod } =
		$props();

	const workspaces = useActiveWorkspace();
	const workspace = $derived(workspaces.workspaces.find((item) => item.id === workspaceId) ?? null);
	const isSeat = $derived(isClassSeat(workspace));
	/** Viewers read everything here too; they only cannot make room themselves. */
	const canAct = $derived(canManageProjects(workspace?.role));

	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(workspace),
		() => ({ enabled: Boolean(workspace) })
	);

	const COPY = USAGE_COPY.quotas;
	const advice = $derived.by(() => {
		if (isSeat) return { text: canAct ? COPY.raiseSeat : COPY.raiseSeatStaff };
		if (!canAct) return { text: COPY.raiseViewer };
		 
		return {
			text: COPY.raise,
			link: { label: COPY.raiseLink, href: resolve(feedbackPath('/feedback', {}) as '/feedback') }
		};
	});

	const projectHref = (id: string) => resolveRoute('/(app)/projects/[id]', { id });
</script>

{#if !workspaces.isSettled || (workspace && limitsQuery.isPending)}
	<div class="flex flex-col gap-4" role="status" aria-label="Memuat pemakaian">
		<div class="skeleton h-10 w-1/3"></div>
		<div class="skeleton h-40 w-full"></div>
	</div>
{:else if !workspace}
	<EmptyState
		icon={UsersThree}
		tone="muted"
		title="Workspace tidak ditemukan"
		description="Workspace ini mungkin sudah dihapus, atau kamu bukan anggotanya lagi."
	>
		{#snippet action()}
			<Button href={resolve('/projects')} variant="secondary">Kembali ke proyek</Button>
		{/snippet}
	</EmptyState>
{:else if limitsQuery.isError}
	<EmptyState
		icon={UsageIcon}
		tone="failed"
		title="Pemakaian belum bisa dimuat"
		description="Sakala tidak menjawab. Data yang sudah tercatat tidak hilang."
	>
		{#snippet action()}
			<Button
				variant="secondary"
				onclick={() => limitsQuery.refetch()}
				disabled={limitsQuery.isFetching}
			>
				{limitsQuery.isFetching ? USAGE_COPY.retrying : USAGE_COPY.retry}
			</Button>
		{/snippet}
	</EmptyState>
{:else if !usageAvailable(limitsQuery.data)}
	<EmptyState
		icon={UsageIcon}
		tone="muted"
		title="Pemakaian belum tersedia"
		description="Server Sakala ini belum mencatat pemakaian per workspace."
	/>
{:else}
	{@const profile = limitsQuery.data?.limit_profile}
	<ListPageLayout>
		<div class="flex min-w-0 flex-col gap-2">
			<h2
				class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				data-testid="usage-workspace"
			>
				{workspace.type === 'personal' ? 'Workspace pribadi' : workspaceLabel(workspace)}
			</h2>
			<p class="text-sm text-muted">
				{profile ? WORKSPACE_PAGE_COPY.profile(profile.name) : WORKSPACE_PAGE_COPY.defaultProfile}
			</p>
			{#if workspace.type !== 'personal'}
				<WorkspaceNav {workspaceId} current="usage" />
			{/if}
		</div>
		<WorkspaceUsage
			{workspaceId}
			scope="app"
			limits={limitsQuery.data}
			bind:period
			{canAct}
			{advice}
			{projectHref}
		/>
	</ListPageLayout>
{/if}
