<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { useSeatDeployClosed } from '$lib/features/learn/seat-deploy.svelte';
	import { useProjectRedeploy } from '../../detail/use-project-redeploy.svelte';
	import { REDEPLOY_REQUIRED_COPY } from '../../presentation';
	import type { Project } from '../../type';

	type Props = {
		project: Pick<Project, 'id' | 'branch'> &
			Partial<Pick<Project, 'auto_deploy_pause' | 'workspace'>>;
		message: string;
	};

	let { project, message }: Props = $props();

	const redeploy = useProjectRedeploy(() => project);
	// The paused banner above owns the main action then; Redeploy here would leave the rollback.
	const paused = $derived(project.auto_deploy_pause != null);
	// A class seat that closed refuses deploys; the seat's notice at the top of the page says why.
	const seatDeploy = useSeatDeployClosed(() => project);
</script>

<div
	role="status"
	class="flex flex-col justify-between gap-3 rounded-control border border-warning/30 bg-warning/10 px-4 py-3 md:flex-row md:items-center"
>
	<p class="min-w-0 text-sm text-foreground">
		{message}
		{#if paused}
			<span data-testid="redeploy-required-paused"
				>{REDEPLOY_REQUIRED_COPY.paused(project.branch)}</span
			>
		{/if}
	</p>
	<Button
		variant={paused ? 'secondary' : 'primary'}
		onclick={() => redeploy.trigger()}
		disabled={redeploy.isProcessing || seatDeploy.closed}
	>
		{redeploy.isProcessing ? REDEPLOY_REQUIRED_COPY.busy : REDEPLOY_REQUIRED_COPY.action}
	</Button>
</div>
{#if redeploy.errorMessage}
	<p role="alert" class="text-sm text-error-dark">
		{redeploy.errorMessage}
	</p>
{/if}
