<script lang="ts">
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import type { LegalChange, LegalChanges } from '../legal-changes';
	import LegalLink from './LegalLink.svelte';

	let { waiting, informed }: LegalChanges = $props();
</script>

{#snippet name({ title, href }: LegalChange)}
	{#if href}<LegalLink {href}>{title}</LegalLink>{:else}{title}{/if}
{/snippet}

{#snippet list(changes: string[])}
	<ul class="list-disc space-y-1.5 pl-5">
		{#each changes as change, index (index)}
			<li class="wrap-anywhere">{change}</li>
		{/each}
	</ul>
{/snippet}

<div class="space-y-4 text-sm text-foreground" data-testid="legal-changes">
	{#if waiting.length > 0}
		<section aria-labelledby="legal-changes-title" class="space-y-3">
			<h2 id="legal-changes-title" class="text-base">Yang berubah</h2>
			{#each waiting as item (item.document)}
				<div class="space-y-1.5">
					<h3 class="text-sm font-semibold [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center">
						{@render name(item)}
					</h3>
					{#if item.changes.length > 0}
						{@render list(item.changes)}
					{:else}
						<p>Ringkasannya tidak tersedia. Baca dokumennya sebelum menyetujui.</p>
					{/if}
				</div>
			{/each}
		</section>
	{/if}

	{#each informed as item (item.document)}
		<div class="space-y-1" data-testid="legal-informed">
			<p>{@render name(item)} juga berubah, tapi tidak perlu kamu setujui.</p>
			{#if item.changes.length > 0}
				<LearnMore label="Lihat perubahannya" topic={item.title}>
					{@render list(item.changes)}
				</LearnMore>
			{/if}
		</div>
	{/each}
</div>
