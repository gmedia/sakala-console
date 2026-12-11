<script lang="ts">
	import { cn } from '$lib/utils/cn';
	import type { CapacityLevel, NodeCapacity } from '../node-capacity';

	type Props = {
		capacity: NodeCapacity;
		/** `compact` fits a table cell, one line per metric; `full` gives each metric its sentence. */
		variant?: 'compact' | 'full';
		class?: string;
	};

	let { capacity, variant = 'full', class: className }: Props = $props();

	// The same fills as `StorageBar`, so amber and red mean the same on every meter.
	const FILL: Record<CapacityLevel, string> = {
		ok: 'bg-primary',
		warning: 'bg-warning',
		critical: 'bg-error'
	};

	const LEVEL_TEXT_CLASS: Record<CapacityLevel, string> = {
		ok: '',
		warning: 'font-medium text-warning-dark',
		critical: 'font-medium text-error-dark'
	};

	/** A sliver stays visible for a small non-zero share, so 1 % never reads as empty. */
	const MIN_VISIBLE_PERCENT = 2;

	function width(ratio: number): string {
		const percent = Math.round(ratio * 100);
		return `${Math.max(percent, ratio > 0 ? MIN_VISIBLE_PERCENT : 0)}%`;
	}
</script>

{#snippet bar(meter: NodeCapacity['meters'][number], height: string)}
	{#if meter.ratio !== null}
		<div
			class={cn(
				'w-full overflow-hidden rounded-full bg-background-soft ring-1 ring-border',
				height
			)}
			role="meter"
			aria-label={meter.name}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.min(meter.percent ?? 0, 100)}
			aria-valuetext={meter.accessibleLabel}
		>
			<div
				class={cn('h-full rounded-full', FILL[meter.level])}
				style:width={width(meter.ratio)}
			></div>
		</div>
	{/if}
{/snippet}

{#if variant === 'compact'}
	<!-- Name, a bar of fixed width so the four line up, and the figure; a level goes on its own line
	     under the figure, which keeps the column narrow in a table that is already wide. -->
	<ul class={cn('flex flex-col gap-1 text-xs', className)}>
		{#each capacity.meters as meter (meter.metric)}
			<li class="grid grid-cols-[3.5rem_4rem_auto] items-center gap-x-2" title={meter.figure}>
				<span class="text-muted">{meter.name}</span>
				<span class="flex items-center">{@render bar(meter, 'h-1.5')}</span>
				<span class="text-right whitespace-nowrap tabular-nums">
					{#if meter.ratio === null}<span class="sr-only">{meter.figure}</span><span
							aria-hidden="true"
							class={meter.reported ? '' : 'text-muted'}>{meter.short}</span
						>{:else}{meter.short}{/if}
				</span>
				{#if meter.levelText}
					<span
						class={cn(
							'col-span-2 col-start-2 text-right whitespace-nowrap',
							LEVEL_TEXT_CLASS[meter.level]
						)}>{meter.levelText}</span
					>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<ul class={cn('flex flex-col gap-3', className)}>
		{#each capacity.meters as meter (meter.metric)}
			<li class="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-x-3">
				<span class="text-sm font-medium">{meter.name}</span>
				<div class="flex min-w-0 flex-col gap-1 pt-1.5">
					{@render bar(meter, 'h-2')}
					<p class="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted tabular-nums">
						<span class={meter.reported ? 'text-foreground' : ''}>{meter.figure}</span>
						{#if meter.levelText}
							<span class={LEVEL_TEXT_CLASS[meter.level]}>{meter.levelText}</span>
						{/if}
					</p>
				</div>
			</li>
		{/each}
	</ul>
{/if}
