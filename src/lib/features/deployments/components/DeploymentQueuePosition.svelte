<script lang="ts">
	import Badge from '$lib/components/ui/Badge.svelte';
	import { createDeploymentQuery } from '../queries';
	import { queuePositionLabel } from '../status-config';

	/**
	 * "Posisi antrean: n" for a queued deployment outside its own page, read through the same
	 * deployment query the deployment page uses (it refreshes until the deployment finishes). Shown
	 * only while a node holds it in its queue (`queue_state` `assigned`).
	 */
	type Props = { projectId: string; deploymentId: string };

	let { projectId, deploymentId }: Props = $props();

	const query = createDeploymentQuery(
		() => projectId,
		() => deploymentId
	);
	const label = $derived(
		query.data?.data.queue_state === 'assigned'
			? queuePositionLabel(query.data.data.queue_position)
			: null
	);
</script>

{#if label}
	<span class="inline-flex" data-testid="queue-position"><Badge tone="queued">{label}</Badge></span>
{/if}
