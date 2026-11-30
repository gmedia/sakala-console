<script lang="ts">
	import { addressParts } from '$lib/utils/break-points';

	/** A URL, domain, or email address; it wraps after a dot, hyphen, or `@`, not inside a word. */
	let { text }: { text: string } = $props();

	const parts = $derived(addressParts(text));
</script>

{#each parts as part, index (index)}{part}<wbr />{/each}
