<script lang="ts">
	import type { AssignmentProgress } from '$lib/api/resources/assignments';
	import Badge from '$lib/components/ui/Badge.svelte';
	import { assignmentStatusView, progressStatusLabel } from '../assignments';

	/** A derived status as a badge with its words; a failed build names its category. */
	let {
		progress,
		class: className = ''
	}: { progress: Pick<AssignmentProgress, 'status' | 'failure_category'>; class?: string } =
		$props();
</script>

<Badge tone={assignmentStatusView(progress.status).tone} class={className}>
	{progressStatusLabel(progress)}
</Badge>
