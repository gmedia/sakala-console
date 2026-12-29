<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { EXPORT_COPY as COPY } from '../exports';

	/** Stopping an export that is not finished, or deleting its file; the API does both the same way. */
	type Props = {
		open: boolean;
		stopping: boolean;
		loading: boolean;
		error: string | null;
		returnFocus: () => HTMLElement | null;
		onConfirm: () => void;
	};

	let { open = $bindable(), stopping, loading, error, returnFocus, onConfirm }: Props = $props();

	const words = $derived(
		stopping
			? {
					title: COPY.stopDialogTitle,
					body: COPY.stopDialogBody,
					confirm: COPY.stopConfirm,
					busy: COPY.stopping
				}
			: {
					title: COPY.removeDialogTitle,
					body: COPY.removeDialogBody,
					confirm: COPY.remove,
					busy: COPY.removing
				}
	);
</script>

<Dialog
	bind:open
	title={words.title}
	description={words.body}
	confirmLabel={loading ? words.busy : words.confirm}
	variant="destructive"
	{loading}
	{returnFocus}
	footerClass="flex-col-reverse sm:flex-row"
	{onConfirm}
>
	{#if error}
		<p role="alert" class="text-sm text-error-dark">{error}</p>
	{/if}
</Dialog>
