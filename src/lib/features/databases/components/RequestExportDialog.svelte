<script lang="ts">
	import Warning from 'phosphor-svelte/lib/Warning';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { EXPORT_COPY as COPY } from '../exports';

	/** What asking for an export means, before it is asked for. */
	type Props = {
		open: boolean;
		/** This database's file is on the page now, and goes the moment another is asked for. */
		replacesOwn: boolean;
		lifetimeHours: number;
		loading: boolean;
		error: string | null;
		returnFocus: () => HTMLElement | null;
		onConfirm: () => void;
	};

	let {
		open = $bindable(),
		replacesOwn,
		lifetimeHours,
		loading,
		error,
		returnFocus,
		onConfirm
	}: Props = $props();
</script>

<Dialog
	bind:open
	title={COPY.requestDialogTitle}
	confirmLabel={loading ? COPY.requesting : COPY.request}
	{loading}
	{returnFocus}
	footerClass="flex-col-reverse sm:flex-row"
	class="max-w-lg"
	{onConfirm}
>
	<div class="flex flex-col gap-4 text-sm text-foreground" data-testid="request-export-dialog">
		<p
			class="flex items-start gap-2 rounded-control border border-warning/30 bg-warning/10 px-4 py-3"
		>
			<Warning size={18} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
			{COPY.personalData}
		</p>
		<ul class="list-outside list-disc space-y-1.5 pl-5">
			<li>{COPY.availability(lifetimeHours)}</li>
			<li>{replacesOwn ? COPY.replacesOwn : COPY.replacesOther}</li>
			<li>{COPY.ownersTold}</li>
		</ul>
		{#if error}
			<p role="alert" class="text-error-dark">{error}</p>
		{/if}
	</div>
</Dialog>
