<script lang="ts">
	/** The chart's token colours as elements, for the canvas to read (see `readInk`). */
	let { ref = $bindable() }: { ref?: HTMLElement } = $props();
</script>

<span bind:this={ref} class="hidden" aria-hidden="true">
	<span data-tone="first" class="text-primary"></span>
	<span data-tone="second" class="text-chart-second"></span>
	<span data-tone="mark" class="text-border-strong"></span>
	<span data-tone="surface" class="text-surface"></span>
	<span data-tone="axis" class="text-muted"></span>
	<span data-tone="grid" class="text-border"></span>
</span>
