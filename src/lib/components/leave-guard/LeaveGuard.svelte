<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { getErrorMessage } from '$lib/api/errors';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import {
		cancelLeave,
		handleBeforeNavigate,
		LEAVE_GUARD_COPY,
		registerLeaveGuard,
		samePath,
		type NavigationTarget
	} from './leave-guard';

	type Props = {
		/** True while the form holds input that leaving would lose. */
		dirty: boolean;
		/**
		 * Saves the input, resolving once saved and throwing when the API refused it. Without it the
		 * dialog offers only discarding or staying: a create form is not submitted from a prompt.
		 */
		onSave?: () => Promise<unknown>;
		/** False while a field holds a value the API would refuse; Save is then left out. */
		canSave?: boolean;
		/** Runs before leaving without saving, for input that outlives the page (a shared draft). */
		onDiscard?: () => void;
		/** True when going to `to` keeps the input. By default only the same path does. */
		keepsInput?: (to: NavigationTarget, from: NavigationTarget) => boolean;
		/** One sentence on what would be lost, when the default one says too little. */
		description?: string;
		/** The button that leaves, when nothing typed is being thrown away. */
		discardLabel?: string;
	};

	let {
		dirty,
		onSave,
		canSave = true,
		onDiscard,
		keepsInput = samePath,
		description,
		discardLabel = LEAVE_GUARD_COPY.discard
	}: Props = $props();

	/** Carries on where the person was going; set while the dialog is open. */
	let resume = $state<((discard?: () => void) => void) | null>(null);
	let saving = $state(false);
	let saveError = $state('');

	const offersSave = $derived(Boolean(onSave));
	const saveable = $derived(offersSave && canSave);

	$effect(() =>
		registerLeaveGuard({
			dirty: () => dirty,
			keepsInput: (to, from) => keepsInput(to, from),
			prompt: (next) => {
				saveError = '';
				resume = next;
			}
		})
	);

	beforeNavigate(handleBeforeNavigate);

	function carryOn(discard?: () => void) {
		const next = resume;
		resume = null;
		next?.(discard);
	}

	async function save() {
		if (saving || !saveable || !onSave) return;
		saving = true;
		saveError = '';
		try {
			await onSave();
			carryOn();
		} catch (error) {
			saveError = getErrorMessage(error, LEAVE_GUARD_COPY.saveFailed);
		} finally {
			saving = false;
		}
	}

	// The discard runs once the person really leaves: another form may still be asked, and its
	// "Tetap di sini" keeps this input as well.
	function discard() {
		if (saving) return;
		carryOn(onDiscard);
	}

	function stay() {
		resume = null;
		saveError = '';
		cancelLeave();
	}
</script>

<Dialog
	open={resume !== null}
	title={offersSave ? LEAVE_GUARD_COPY.saveTitle : LEAVE_GUARD_COPY.discardTitle}
	description={description ?? LEAVE_GUARD_COPY.discardDescription}
	confirmLabel={LEAVE_GUARD_COPY.save}
	cancelLabel={LEAVE_GUARD_COPY.stay}
	hideConfirm={!saveable}
	emphasis={saveable ? 'confirm' : 'cancel'}
	loading={saving}
	onConfirm={save}
	onCancel={stay}
	class="max-w-xl"
	footerClass="flex-col sm:flex-row"
>
	{#snippet secondaryAction()}
		<Button
			variant="secondary"
			class="w-full whitespace-nowrap"
			onclick={discard}
			disabled={saving}
		>
			{discardLabel}
		</Button>
	{/snippet}
	{#if (offersSave && !canSave) || saveError}
		<div class="flex flex-col gap-2" data-testid="leave-guard-body">
			{#if offersSave && !canSave}
				<p class="text-sm text-foreground">{LEAVE_GUARD_COPY.invalid}</p>
			{/if}
			{#if saveError}
				<p role="alert" class="text-sm text-error-dark">{saveError}</p>
			{/if}
		</div>
	{/if}
</Dialog>
