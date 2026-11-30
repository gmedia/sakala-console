<script lang="ts">
	import { pageTitle } from '$lib/utils/page-title';
	import CreateClassroomPage from '$lib/features/learn/components/CreateClassroomPage.svelte';
</script>

<svelte:head><title>{pageTitle('Buat kelas')}</title></svelte:head>

<CreateClassroomPage />
