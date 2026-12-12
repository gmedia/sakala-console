<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Terminal from 'phosphor-svelte/lib/Terminal';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { useListUrl } from '$lib/features/admin/list-url.svelte';
	import type { ParamPatch } from '$lib/features/admin/url-state';
	import { createProjectQuery } from '$lib/features/projects/queries';
	import { servesFiles, STATIC_FILES_COPY } from '$lib/features/projects/serving';
	import RuntimeLogSearch from '$lib/features/runtime-logs/components/RuntimeLogSearch.svelte';
	import {
		RUNTIME_LOG_COPY,
		runtimeLogSearchEnabled
	} from '$lib/features/runtime-logs/presentation';
	import {
		readRuntimeLogFilters,
		RUNTIME_LOG_PARAMS
	} from '$lib/features/runtime-logs/search-params';
	import { useWorkloadAvailability } from '$lib/features/workloads/availability.svelte';
	import { createProcessesQuery } from '$lib/features/workloads/queries';
	import { pageTitle } from '$lib/utils/page-title';

	let projectId = $derived(page.params.id as string);
	const projectQuery = createProjectQuery(() => projectId);
	const availability = useWorkloadAvailability(() => projectQuery.data);
	const enabled = $derived(runtimeLogSearchEnabled(availability.limits));
	// A static site served as files runs no process, so there is no runtime log to search.
	const filesServed = $derived(servesFiles(projectQuery.data ?? {}));
	const processesQuery = createProcessesQuery(
		() => projectId,
		() => availability.workers
	);
	const workers = $derived((processesQuery.data ?? []).map((process) => process.name));

	// The search lives in the address, like the metrics range: shareable, and Back undoes a filter.
	const url = useListUrl();
	const filters = $derived(readRuntimeLogFilters(url.search));
	function update(patch: ParamPatch) {
		// Typing a new word replaces the entry; a filter is its own step back.
		url.update(patch, {
			replace: RUNTIME_LOG_PARAMS.query in patch && Object.keys(patch).length === 1
		});
	}
</script>

<svelte:head><title>{pageTitle(RUNTIME_LOG_COPY.tab, projectQuery.data?.name)}</title></svelte:head>

{#snippet historyLink()}
	<a
		href={resolve('/(app)/projects/[id]/deployments', { id: projectId })}
		class="inline-flex min-h-6 items-center font-semibold text-primary-dark underline-offset-2 hover:underline"
		>{RUNTIME_LOG_COPY.openHistory}</a
	>
{/snippet}

{#if filesServed}
	<EmptyState
		icon={Terminal}
		tone="muted"
		title={STATIC_FILES_COPY.logsTitle}
		description={STATIC_FILES_COPY.logsDescription}
		action={historyLink}
	/>
{:else if enabled}
	<RuntimeLogSearch {projectId} {filters} {workers} onUpdate={update} />
{:else if availability.settled}
	<!-- An installation without the feature, or a link from one that had it. -->
	<EmptyState
		icon={Terminal}
		tone="muted"
		title={RUNTIME_LOG_COPY.unavailableTitle}
		description={RUNTIME_LOG_COPY.unavailableDescription}
		action={historyLink}
	/>
{:else}
	<div class="flex flex-col gap-4" role="status">
		<span class="sr-only">{RUNTIME_LOG_COPY.loading}</span>
		<div class="skeleton h-10 w-full" aria-hidden="true"></div>
		<div class="skeleton h-64 w-full" aria-hidden="true"></div>
	</div>
{/if}
