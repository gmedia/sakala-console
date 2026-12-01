<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import AssignmentParticipantPage from '$lib/features/learn/components/AssignmentParticipantPage.svelte';
	import ClassroomGate from '$lib/features/learn/components/ClassroomGate.svelte';
	import { useAssignmentTitle } from '$lib/features/learn/route-state.svelte';

	const classroomId = $derived(page.params.classroomId ?? '');
	const assignmentId = $derived(page.params.assignmentId ?? '');
	const enrollmentId = $derived(page.params.enrollmentId ?? '');
	const title = useAssignmentTitle(() => assignmentId);
</script>

<svelte:head>
	<title>{pageTitle(title.value ? `Peserta · ${title.value}` : 'Peserta penugasan')}</title>
</svelte:head>

{#key `${classroomId}/${assignmentId}/${enrollmentId}`}
	<ClassroomGate {classroomId}>
		{#snippet children(classroom)}
			<AssignmentParticipantPage {classroom} {assignmentId} {enrollmentId} />
		{/snippet}
	</ClassroomGate>
{/key}
