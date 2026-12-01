<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import AssignmentSummaryPage from '$lib/features/learn/components/AssignmentSummaryPage.svelte';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';
	import ParticipantAssignmentPage from '$lib/features/learn/components/ParticipantAssignmentPage.svelte';
	import { useAssignmentTitle } from '$lib/features/learn/route-state.svelte';

	const classroomId = $derived(page.params.classroomId ?? '');
	const assignmentId = $derived(page.params.assignmentId ?? '');
	const title = useAssignmentTitle(() => assignmentId);
</script>

<svelte:head>
	<title>{pageTitle(title.value ?? 'Penugasan')}</title>
</svelte:head>

<!-- Staff get the summary; a participant, whom the class refuses, gets their steps. -->
{#key `${classroomId}/${assignmentId}`}
	<ClassroomGate {classroomId}>
		{#snippet participant()}
			<ParticipantAssignmentPage {classroomId} {assignmentId} />
		{/snippet}
		{#snippet children(classroom)}
			<AssignmentSummaryPage {classroom} {assignmentId} />
		{/snippet}
	</ClassroomGate>
{/key}
