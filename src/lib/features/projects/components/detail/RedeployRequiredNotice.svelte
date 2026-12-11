<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { useSeatDeployClosed } from '$lib/features/learn/seat-deploy.svelte';
	import { useProjectRedeploy } from '../../detail/use-project-redeploy.svelte';
	import {
		PENDING_CHANGES_COPY,
		pendingChangeRows,
		summarizePendingChanges
	} from '../../pending-changes';
	import { REDEPLOY_REQUIRED_COPY } from '../../presentation';
	import type { Project } from '../../type';

	type Props = {
		project: Pick<Project, 'id' | 'branch'> &
			Partial<Pick<Project, 'auto_deploy_pause' | 'pending_changes' | 'workspace'>>;
		/** The plain sentence, for an API or a live deployment that does not say what changed. */
		message: string;
	};

	let { project, message }: Props = $props();

	const redeploy = useProjectRedeploy(() => project);
	// The paused banner above owns the main action then; Redeploy here would leave the rollback.
	const paused = $derived(project.auto_deploy_pause != null);
	const summary = $derived(summarizePendingChanges(project.pending_changes));
	const rows = $derived(
		summary && project.pending_changes ? pendingChangeRows(project.pending_changes) : []
	);
	// A class seat that closed refuses deploys; the seat's notice at the top of the page says why.
	const seatDeploy = useSeatDeployClosed(() => project);
</script>

<div
	role="status"
	class="flex flex-col justify-between gap-3 rounded-control border border-warning/30 bg-warning/10 px-4 py-3 md:flex-row md:items-start"
>
	<div class="flex min-w-0 flex-col gap-1">
		<p class="text-sm text-foreground" data-testid="redeploy-required-message">
			{summary ?? message}
			{#if paused}
				<span data-testid="redeploy-required-paused"
					>{REDEPLOY_REQUIRED_COPY.paused(project.branch)}</span
				>
			{/if}
		</p>
		{#if rows.length > 0}
			<!-- Names only, never a value: the API does not send any. -->
			<details class="text-sm" data-testid="pending-changes">
				<summary
					class="inline-flex min-h-6 cursor-pointer items-center font-medium text-primary-dark underline underline-offset-2"
				>
					{PENDING_CHANGES_COPY.details}
				</summary>
				<dl
					class="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,auto)_minmax(0,1fr)]"
				>
					{#each rows as row (row.id)}
						<dt class="font-medium text-foreground" data-testid="pending-change-label">
							{row.label}
						</dt>
						<dd
							class="mb-1 min-w-0 text-foreground sm:mb-0"
							data-testid={`pending-change-${row.id}`}
						>
							{#if row.names}
								<span class="flex flex-wrap gap-x-2 gap-y-1">
									{#each row.names as name (name)}
										<code class="font-mono text-xs wrap-anywhere">{name}</code>
									{/each}
								</span>
							{:else}
								{row.text}
							{/if}
						</dd>
					{/each}
				</dl>
			</details>
		{/if}
	</div>
	<Button
		variant={paused ? 'secondary' : 'primary'}
		onclick={() => redeploy.trigger()}
		disabled={redeploy.isProcessing || seatDeploy.closed}
		class="shrink-0"
	>
		{redeploy.isProcessing ? REDEPLOY_REQUIRED_COPY.busy : REDEPLOY_REQUIRED_COPY.action}
	</Button>
</div>
{#if redeploy.errorMessage}
	<p role="alert" class="text-sm text-error-dark">
		{redeploy.errorMessage}
	</p>
{/if}
