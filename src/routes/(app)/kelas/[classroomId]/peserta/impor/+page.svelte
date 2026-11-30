<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';
	import RosterImportPage from '$lib/features/learn/components/RosterImportPage.svelte';
	import { useClassroomRoute } from '$lib/features/learn/route-state.svelte';

	const route = useClassroomRoute();
	const classroomId = $derived(page.params.classroomId ?? '');
</script>

<svelte:head>
	<title>{pageTitle(route.name ? `Unggah CSV ${route.name}` : 'Unggah CSV peserta')}</title>
</svelte:head>

{#key classroomId}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<RosterImportPage {classroom} />
		{/snippet}
	</ClassroomGate>
{/key}
