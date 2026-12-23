<script lang="ts">
	import { page } from '$app/state';
	import { useListUrl } from '$lib/features/admin/list-url.svelte';
	import WorkspaceUsagePage from '$lib/features/usage/components/WorkspaceUsagePage.svelte';
	import { USAGE_COPY } from '$lib/features/usage/copy';
	import {
		DEFAULT_USAGE_PERIOD,
		readUsagePeriod,
		USAGE_PERIOD_PARAM,
		type UsagePeriod
	} from '$lib/features/usage/periods';
	import { createWorkspacesQuery } from '$lib/features/workspaces/queries';
	import { pageTitle } from '$lib/utils/page-title';

	const workspaceId = $derived(page.params.workspaceId ?? '');
	const workspacesQuery = createWorkspacesQuery();
	const name = $derived(workspacesQuery.data?.find((item) => item.id === workspaceId)?.name);

	// The period lives in the query string, like the Metrik tab's range: shareable, and Back undoes it.
	const url = useListUrl();
	const period = $derived(readUsagePeriod(url.search));
	const setPeriod = (next: UsagePeriod) =>
		url.update({ [USAGE_PERIOD_PARAM]: next === DEFAULT_USAGE_PERIOD ? null : next });
</script>

<svelte:head><title>{pageTitle(USAGE_COPY.title, name)}</title></svelte:head>

{#key workspaceId}
	<WorkspaceUsagePage {workspaceId} bind:period={() => period, setPeriod} />
{/key}
