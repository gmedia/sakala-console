<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import AssignmentsPage from '$lib/features/learn/components/AssignmentsPage.svelte';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';
	import { useClassroomRoute } from '$lib/features/learn/route-state.svelte';

	const route = useClassroomRoute();
	const classroomId = $derived(page.params.classroomId ?? '');
</script>

<svelte:head>
	<title>{pageTitle(route.name ? `Penugasan ${route.name}` : 'Penugasan kelas')}</title>
</svelte:head>

{#key classroomId}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<AssignmentsPage {classroom} />
		{/snippet}
	</ClassroomGate>
{/key}
