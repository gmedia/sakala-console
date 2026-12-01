<script lang="ts">
	import type { AssignmentCheck } from '$lib/api/resources/assignments';
	import Badge from '$lib/components/ui/Badge.svelte';
	import { formatDateTime, formatRelativeTime } from '$lib/utils/date';
	import {
		checkDurationLabel,
		checkResultText,
		checkResultTone,
		checkTriggerLabel,
		shortSha
	} from '../assignments';

	/**
	 * The checks of one submission, newest first: what the URL answered, as a technical state, never a
	 * grade. `deploymentCommit` names the deployment a check ran against when it is known.
	 */
	type Props = {
		checks: AssignmentCheck[];
		checkPath: string;
		deploymentCommit?: (deploymentId: string) => string | null;
	};

	let { checks, checkPath, deploymentCommit = () => null }: Props = $props();
</script>

{#if checks.length === 0}
	<p class="text-sm text-muted" data-testid="check-history-empty">Belum ada cek.</p>
{:else}
	<ol
		class="flex flex-col divide-y divide-border"
		aria-label="Riwayat cek"
		data-testid="check-history"
	>
		{#each checks as check (check.id)}
			{@const commit = check.deployment_id ? shortSha(deploymentCommit(check.deployment_id)) : null}
			<li
				class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
				data-testid="check-row"
			>
				<div class="flex min-w-0 flex-wrap items-center gap-2">
					<Badge tone={checkResultTone(check)}>{checkResultText(check)}</Badge>
					<span class="text-xs text-muted">{checkTriggerLabel(check.trigger)}</span>
				</div>
				<p class="flex flex-wrap items-center gap-x-3 text-xs text-muted">
					<span class="font-mono">{checkPath}</span>
					{#if commit}<span class="font-mono">{commit}</span>{/if}
					<span>{checkDurationLabel(check.duration_ms)}</span>
					<time datetime={check.checked_at} title={formatDateTime(check.checked_at)}
						>{formatRelativeTime(check.checked_at)}</time
					>
				</p>
			</li>
		{/each}
	</ol>
{/if}
