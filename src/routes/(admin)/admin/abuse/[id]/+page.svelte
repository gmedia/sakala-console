<script lang="ts">
	import { page } from '$app/state';
	import AbuseReportPage from '$lib/features/admin/components/pages/AbuseReportPage.svelte';
</script>

{#key page.params.id}
	<AbuseReportPage id={page.params.id ?? ''} />
{/key}
