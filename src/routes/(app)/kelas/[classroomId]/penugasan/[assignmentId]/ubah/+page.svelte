<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import AssignmentEditGate from '$lib/features/learn/components/AssignmentEditGate.svelte';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';

	const classroomId = $derived(page.params.classroomId ?? '');
	const assignmentId = $derived(page.params.assignmentId ?? '');
</script>

<svelte:head>
	<title>{pageTitle('Ubah penugasan')}</title>
</svelte:head>

{#key `${classroomId}/${assignmentId}`}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<AssignmentEditGate {classroom} {assignmentId} />
		{/snippet}
	</ClassroomGate>
{/key}
