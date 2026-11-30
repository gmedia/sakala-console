<script lang="ts">
	import { pageTitle } from '$lib/utils/page-title';
	import ClassroomsPage from '$lib/features/learn/components/ClassroomsPage.svelte';
</script>

<svelte:head><title>{pageTitle('Kelas')}</title></svelte:head>

<ClassroomsPage />
