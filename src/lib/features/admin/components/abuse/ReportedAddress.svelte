<script lang="ts">
	import Copy from 'phosphor-svelte/lib/Copy';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { copyWithToast, URL_COPY_MESSAGES } from '$lib/utils/clipboard';
	import { openableUrl, showHiddenCharacters } from '../../abuse';
	import ReportedText from './ReportedText.svelte';

	let { url }: { url: string } = $props();

	const target = $derived(openableUrl(url));
	const host = $derived(target ? new URL(target).host : '');
	let asking = $state(false);

	function openTarget() {
		asking = false;
		// No opener and no referrer: the page learns neither about this tab nor which report it is.
		if (target) window.open(target, '_blank', 'noopener,noreferrer');
	}
</script>

<div class="flex min-w-0 flex-col gap-2">
	<ReportedText text={url} mono testid="reported-address" />
	<div class="flex flex-wrap gap-2">
		<Button variant="secondary" size="sm" onclick={() => copyWithToast(url, URL_COPY_MESSAGES)}>
			<Copy size={16} aria-hidden="true" />
			Salin alamat
		</Button>
		{#if target}
			<Button variant="ghost" size="sm" onclick={() => (asking = true)}>Buka...</Button>
		{/if}
	</div>
</div>

<Dialog
	bind:open={asking}
	title="Buka alamat yang dilaporkan?"
	confirmLabel="Buka di tab baru"
	emphasis="cancel"
	footerClass="flex-col-reverse sm:flex-row"
	onConfirm={openTarget}
>
	<div class="flex flex-col gap-3 text-sm text-foreground">
		<p class="font-mono wrap-anywhere"><bdi>{showHiddenCharacters(host)}</bdi></p>
		<p>
			Halaman ini mungkin menipu atau menyebarkan malware. Jangan masuk ke akun, mengisi data, atau
			mengunduh berkas. Lebih aman: salin alamatnya, lalu buka di jendela privat.
		</p>
	</div>
</Dialog>
