<script lang="ts">
	import { page } from '$app/state';
	import WorkspaceUsageAdminPage from '$lib/features/admin/components/pages/WorkspaceUsageAdminPage.svelte';
</script>

{#key page.params.id}
	<WorkspaceUsageAdminPage id={page.params.id ?? ''} />
{/key}
