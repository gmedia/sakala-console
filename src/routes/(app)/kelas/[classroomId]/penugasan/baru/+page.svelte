<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import AssignmentFormPage from '$lib/features/learn/components/AssignmentFormPage.svelte';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';

	const classroomId = $derived(page.params.classroomId ?? '');
</script>

<svelte:head>
	<title>{pageTitle('Penugasan baru')}</title>
</svelte:head>

{#key classroomId}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<AssignmentFormPage {classroom} />
		{/snippet}
	</ClassroomGate>
{/key}
