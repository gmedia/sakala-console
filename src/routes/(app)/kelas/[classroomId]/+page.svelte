<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import ClassroomDetail from '$lib/features/learn/components/ClassroomDetail.svelte';
	import { useClassroomRoute } from '$lib/features/learn/route-state.svelte';

	const route = useClassroomRoute();
	const classroomId = $derived(page.params.classroomId ?? '');
</script>

<svelte:head>
	<title>{pageTitle(route.name ? `Kelas ${route.name}` : 'Kelas')}</title>
</svelte:head>

{#key classroomId}
	<ClassroomDetail {classroomId} />
{/key}
