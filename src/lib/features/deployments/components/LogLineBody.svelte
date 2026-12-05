<!--
	The level marker and the text of one log line, shared by the deployment log and the runtime log
	search. Two grid cells: the row around them sets the columns and the gutter.
-->
<script lang="ts">
	import XCircle from 'phosphor-svelte/lib/XCircle';
	import type { LogLevel } from '$lib/features/deployments/log-classification';
	import { cn } from '$lib/utils/cn';
	import { JOB_PROCESS } from '$lib/features/workloads/rules';

	type Props = {
		level: LogLevel;
		stream: string;
		/** A worker's name; `null` or absent for the deployment's own lines. */
		process?: string | null;
		/** Already cleaned for display. */
		message: string;
	};

	let { level, stream, process, message }: Props = $props();
</script>

<span
	class={cn(
		'flex items-start text-xs leading-5 sm:leading-6',
		level === 'error'
			? 'text-terminal-error'
			: level === 'warning'
				? 'text-terminal-warning'
				: 'text-terminal-muted'
	)}
>
	{#if level === 'error'}
		<XCircle
			size={14}
			weight="bold"
			class="mt-[0.1875rem] shrink-0 sm:mt-[0.3125rem] sm:mr-1"
			aria-hidden="true"
		/>
		<span class="sr-only sm:not-sr-only">error</span>
	{:else if level === 'warning'}
		<span aria-hidden="true" class="sm:hidden">!</span>
		<span class="sr-only sm:not-sr-only">warn</span>
	{:else if stream !== 'stdout'}
		<span class="sr-only sm:not-sr-only">{stream}</span>
	{/if}
</span>
<span
	class={cn(
		'wrap-anywhere whitespace-pre-wrap',
		level === 'error'
			? 'text-terminal-error'
			: level === 'warning'
				? 'text-terminal-warning'
				: stream === 'system'
					? 'text-terminal-muted'
					: 'text-terminal-text'
	)}
	>{#if process && process !== JOB_PROCESS}<span
			class="mr-2 text-terminal-muted"
			data-testid="log-line-process">[{process}]</span
		>{/if}{message}</span
>
