<script lang="ts">
	import EmailLinkConfirm from './EmailLinkConfirm.svelte';

	let { confirm, onInvalid }: { confirm: () => Promise<void>; onInvalid: () => Promise<void> } =
		$props();
</script>

<EmailLinkConfirm
	title="Judul"
	description="Penjelasan."
	confirmLabel="Kirim"
	pendingLabel="Mengirim..."
	{confirm}
	{onInvalid}
>
	{#snippet notice()}<p>Tombol ini juga melakukan hal lain.</p>{/snippet}
</EmailLinkConfirm>
