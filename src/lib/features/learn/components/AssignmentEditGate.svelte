<script lang="ts">
	import type { Classroom } from '$lib/api/resources/classrooms';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { assignmentErrorMessage } from '../assignments';
	import { createAssignmentQuery } from '../assignment-queries';
	import AssignmentFormPage from './AssignmentFormPage.svelte';

	/** The edit form, once the assignment it starts from has been read. */
	let { classroom, assignmentId }: { classroom: Classroom; assignmentId: string } = $props();

	const query = createAssignmentQuery(() => assignmentId);
</script>

{#if query.isPending}
	<div class="skeleton h-96 w-full" role="status" aria-label="Memuat penugasan"></div>
{:else if query.isError || !query.data}
	<ErrorBlock
		title="Penugasan belum bisa dimuat"
		description={assignmentErrorMessage(query.error, 'load')}
		onRetry={() => query.refetch()}
	/>
{:else}
	<AssignmentFormPage {classroom} assignment={query.data} />
{/if}
