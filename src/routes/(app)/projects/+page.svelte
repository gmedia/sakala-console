<script lang="ts">
	import { pageTitle } from '$lib/utils/page-title';
	import Plus from 'phosphor-svelte/lib/Plus';
	import { resolve } from '$app/paths';
	import { ProjectIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import CreateProjectHeroCard from '$lib/features/projects/components/create/CreateProjectHeroCard.svelte';
	import SearchInput from '$lib/components/ui/SearchInput.svelte';
	import ProjectList from '$lib/features/projects/components/project/ProjectList.svelte';
	import ProjectFilter from '$lib/features/projects/components/project/ProjectFilter.svelte';
	import type { DateFilterValue } from '$lib/features/projects/filters';
	import PilotQuotaNotice from '$lib/features/projects/components/create/PilotQuotaNotice.svelte';
	import { createListProjectsQuery } from '$lib/features/projects/queries';
	import { useProjectListLive } from '$lib/features/projects/use-project-list-live.svelte';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { canManageProjects, limitsWorkspaceId } from '$lib/features/workspaces/presentation';
	import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
	import CampusInvite from '$lib/features/campus/components/CampusInvite.svelte';
	import ClassSeatNotice from '$lib/features/learn/components/ClassSeatNotice.svelte';
	import { canMoveToPersonal, deriveSeatNotice } from '$lib/features/learn/lifecycle';

	const perPage = 6;

	// The list shows the active workspace. If the workspaces cannot be read, it shows every project
	// the user can open, which is what the API returns without a workspace.
	const workspaces = useActiveWorkspace();
	const active = $derived(workspaces.active);
	const workspaceParam = $derived(workspaces.isError || !active ? {} : { workspace_id: active.id });
	const teamName = $derived(active?.type === 'team' ? active.name : undefined);
	// The owner of a class seat sees when the seat goes; a closed seat takes no new project.
	const seatNotice = $derived(
		canMoveToPersonal(active) ? deriveSeatNotice(active?.classroom ?? null) : null
	);
	const seatClosed = $derived(seatNotice?.kind === 'ended' || seatNotice?.kind === 'removed');
	const canCreate = $derived((!active || canManageProjects(active.role)) && !seatClosed);

	let search = $state('');
	let filter = $state<DateFilterValue>('all');
	let currentPage = $state(1);

	$effect(() => {
		void search;
		void filter;
		currentPage = 1;
	});

	const projectsQuery = createListProjectsQuery(
		() => ({
			page: currentPage,
			per_page: perPage,
			search: search.trim() || undefined,
			filter,
			...workspaceParam
		}),
		() => ({ poll: true, enabled: workspaces.isSettled })
	);

	useProjectListLive(() => projectsQuery.data?.projects ?? []);

	const isCurrentResultEmpty = $derived(
		!projectsQuery.isPending && (projectsQuery.data?.projects.length ?? 0) === 0
	);

	const hasAnyProjectQuery = createListProjectsQuery(
		() => ({ page: 1, per_page: 1, filter: 'all', ...workspaceParam }),
		() => ({ enabled: isCurrentResultEmpty && workspaces.isSettled })
	);

	const isTrulyEmpty = $derived(isCurrentResultEmpty && hasAnyProjectQuery.data?.meta.total === 0);

	// The workspace whose own list was read and did not turn into the first-run screen. It stays
	// settled while a search or another page loads, so the invitation above the list never flickers,
	// and not on a switch, which shows the previous workspace's rows until the new ones arrive.
	let settledWorkspaceId = $state<string | null>(null);
	$effect(() => {
		if (!projectsQuery.isSuccess || projectsQuery.isPlaceholderData) return;
		const anyProjectKnown = hasAnyProjectQuery.isSuccess && !hasAnyProjectQuery.isPlaceholderData;
		if (isCurrentResultEmpty && !anyProjectKnown) return;
		settledWorkspaceId = active?.id ?? null;
	});
	const listSettled = $derived(active !== null && settledWorkspaceId === active.id);

	// A few projects all fit on one page. Controls appear once there is something to narrow down,
	// and stay while a search or filter is on, or the way back would be gone.
	const showControls = $derived(
		Boolean(search.trim()) || filter !== 'all' || (projectsQuery.data?.meta.total ?? 0) > perPage
	);

	const pilotLimitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(active),
		() => ({ enabled: workspaces.isSettled })
	);
</script>

<!-- An account with a campus address of its own easily misses the Kampus tab (ADR-025). Below the
     primary action, so it never moves "Buat proyek" when it arrives. -->
{#snippet campusInvite()}
	<CampusInvite
		workspace={active}
		limits={pilotLimitsQuery.isSuccess ? pilotLimitsQuery.data : undefined}
	/>
{/snippet}

{#snippet viewerNote()}
	<p class="text-sm text-muted" data-testid="viewer-create-note">
		Kamu pengamat di {active?.name}: hanya bisa melihat proyek.
	</p>
{/snippet}

<svelte:head><title>{pageTitle('Proyek')}</title></svelte:head>
{#if seatNotice}
	<div class="mb-6">
		<ClassSeatNotice classroom={active?.classroom ?? null} />
	</div>
{/if}
{#if isTrulyEmpty && !canCreate}
	<!-- First run: long text is allowed here (docs/UI_GUIDELINES.md). -->
	<div class="flex flex-col gap-6">
		<EmptyState
			icon={ProjectIcon}
			tone="muted"
			title={`Belum ada proyek di ${active?.name ?? 'workspace ini'}`}
			description={seatClosed
				? 'Ruang kelas ini sudah tidak menerima proyek baru.'
				: 'Proyek yang dibuat pemilik atau anggota workspace ini akan muncul di sini.'}
		/>
		{#if !seatClosed}
			{@render viewerNote()}
		{/if}
	</div>
{:else if isTrulyEmpty}
	<div class="flex flex-col gap-6">
		<CreateProjectHeroCard workspaceName={teamName} />
		<PilotQuotaNotice limits={pilotLimitsQuery.data} workspaceName={teamName} />
		{@render campusInvite()}
	</div>
{:else}
	{#snippet toolbar()}
		<div class="min-w-0 flex-1 basis-64">
			{#if canCreate}
				<PilotQuotaNotice limits={pilotLimitsQuery.data} workspaceName={teamName} compact />
			{:else if !seatClosed}
				{@render viewerNote()}
			{/if}
		</div>
		{#if canCreate}
			<Button href={resolve('/projects/new')}>
				<Plus size={16} weight="bold" aria-hidden="true" />
				Buat proyek
			</Button>
		{/if}
	{/snippet}
	{#snippet controls()}
		<ProjectFilter bind:value={filter} />
		<SearchInput
			class="w-full sm:w-64"
			placeholder="Cari proyek"
			debounce={300}
			onSearch={(value) => (search = value)}
		/>
	{/snippet}
	<!-- The list template: full width, status and the primary action above, filters once useful. -->
	<ListPageLayout {toolbar} controls={showControls ? controls : undefined}>
		{#if listSettled}
			{@render campusInvite()}
		{/if}
		<ProjectList
			projects={projectsQuery.data?.projects ?? []}
			isCheckingEmptyState={isCurrentResultEmpty && hasAnyProjectQuery.isPending}
			currentPage={projectsQuery.data?.meta.current_page ?? currentPage}
			totalPages={projectsQuery.data?.meta.last_page ?? 1}
			isLoading={projectsQuery.isPending}
			showWorkspace={workspaces.hasTeams}
			isFetching={projectsQuery.isFetching}
			isError={projectsQuery.error}
			onRetry={() => {
				projectsQuery.refetch();
			}}
			onPageChange={(page) => (currentPage = page)}
		/>
	</ListPageLayout>
{/if}
