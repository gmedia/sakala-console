<script lang="ts">
	import { page } from '$app/state';
	import ClassroomAdminDetailPage from '$lib/features/admin/components/pages/ClassroomAdminDetailPage.svelte';
</script>

{#key page.params.id}
	<ClassroomAdminDetailPage id={page.params.id ?? ''} />
{/key}
