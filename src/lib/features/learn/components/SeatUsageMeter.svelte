<script lang="ts">
	import { cn } from '$lib/utils/cn';
	import { seatUsageLabel, type SeatUsage } from '../roster';

	/**
	 * The places of a class: active participants and live invitations, which hold a place each,
	 * against the limit. The numbers are written out; the bar only repeats them.
	 */
	type Props = { usage: SeatUsage; class?: string };

	let { usage, class: className = '' }: Props = $props();

	const percent = (value: number) => (usage.max > 0 ? Math.min(100, (value / usage.max) * 100) : 0);
</script>

<div class={cn('flex min-w-0 flex-col gap-1.5', className)} data-testid="seat-usage">
	<p class="flex flex-wrap items-baseline gap-x-2 text-sm text-foreground">
		<span class="font-medium">{seatUsageLabel(usage)}</span>
		{#if usage.full}
			<span class="font-medium text-warning-dark">penuh</span>
		{/if}
	</p>
	<div
		class="flex h-2 w-full overflow-hidden rounded-full border border-border bg-background-soft"
		aria-hidden="true"
	>
		<span class="h-full bg-success" style:width="{percent(usage.active)}%"></span>
		<span class="h-full bg-info" style:width="{percent(usage.invited)}%"></span>
	</div>
	<ul class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Rincian tempat">
		<li class="inline-flex items-center gap-1.5">
			<span class="size-2 rounded-full bg-success" aria-hidden="true"></span>
			<span><span class="font-medium text-foreground tabular-nums">{usage.active}</span> aktif</span
			>
		</li>
		<li class="inline-flex items-center gap-1.5">
			<span class="size-2 rounded-full bg-info" aria-hidden="true"></span>
			<span
				><span class="font-medium text-foreground tabular-nums">{usage.invited}</span> diundang</span
			>
		</li>
		<li class="inline-flex items-center gap-1.5">
			<span class="size-2 rounded-full border border-border bg-background-soft" aria-hidden="true"
			></span>
			<span><span class="font-medium text-foreground tabular-nums">{usage.left}</span> tersisa</span
			>
		</li>
	</ul>
</div>
