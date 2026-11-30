<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { getErrorMessage } from '$lib/api/errors';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import type { CampusVerificationStatus } from '$lib/api/resources/institution-verification';
	import { createReleaseCampusMutation } from '../mutations';
	import { CAMPUS_COPY as COPY, releaseCopy } from '../presentation';

	let { status }: { status: CampusVerificationStatus | undefined } = $props();

	// An admin's profile keeps its limits through the grace; releasing then only lets the address go.
	const copy = $derived(releaseCopy(status));

	/**
	 * Releasing a verified campus email: one line, last on the Kampus tab (docs/UI_GUIDELINES.md,
	 * danger zone). The claim moves to its 30-day grace at once; nothing is deleted.
	 */
	const releaseMutation = createReleaseCampusMutation();

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);
	let error = $state('');

	async function confirmRelease() {
		if (releaseMutation.isPending) return;
		error = '';
		try {
			await releaseMutation.mutateAsync(undefined);
			open = false;
			toast.success(copy.released);
		} catch (caught) {
			error = getErrorMessage(caught, COPY.releaseFailed);
		}
	}
</script>

<section
	class="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-card border border-error/30 bg-surface p-4 sm:p-5"
	aria-labelledby="campus-release-title"
	data-testid="campus-danger-zone"
>
	<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
		<h2 id="campus-release-title" class="text-base text-error-dark">{COPY.releaseTitle}</h2>
		<p class="text-sm text-foreground">{copy.body}</p>
	</div>
	<Button
		variant="danger"
		size="sm"
		bind:ref={trigger}
		onclick={() => {
			error = '';
			open = true;
		}}
	>
		{COPY.release}
	</Button>
</section>

<Dialog
	bind:open
	title={COPY.releaseDialogTitle}
	description={copy.dialogText}
	confirmLabel={COPY.release}
	variant="destructive"
	loading={releaseMutation.isPending}
	returnFocus={() => document.getElementById('campus-title') ?? trigger}
	onConfirm={confirmRelease}
>
	{#if error}
		<p role="alert" class="text-sm text-error-dark">{error}</p>
	{/if}
</Dialog>
