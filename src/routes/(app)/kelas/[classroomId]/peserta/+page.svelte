<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';
	import ClassroomParticipantsPage from '$lib/features/learn/components/ClassroomParticipantsPage.svelte';
	import { useClassroomRoute } from '$lib/features/learn/route-state.svelte';

	const route = useClassroomRoute();
	const classroomId = $derived(page.params.classroomId ?? '');
</script>

<svelte:head>
	<title>{pageTitle(route.name ? `Peserta ${route.name}` : 'Peserta kelas')}</title>
</svelte:head>

{#key classroomId}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<ClassroomParticipantsPage {classroom} />
		{/snippet}
	</ClassroomGate>
{/key}
