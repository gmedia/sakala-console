<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { ApiError, getErrorMessage, getFieldError } from '$lib/api/errors';
	import { REASON_HINT, REASON_TEXT, textProblem, type ActionText } from '../reason';

	type Props = {
		open: boolean;
		title: string;
		/** The thing this acts on, named in the dialog so nobody acts on the wrong row. */
		subject: string;
		/** What happens, in words, before anyone confirms. */
		consequence: string;
		confirmLabel: string;
		variant?: 'default' | 'destructive';
		/** Resolves when the request is over, either way. Errors arrive through `error`. */
		onConfirm: (reason: string) => Promise<unknown>;
		onCancel?: () => void;
		error?: unknown;
		/** Replaces the generic text for `error`, when the action knows better words for it. */
		errorText?: string | null;
		/**
		 * Inputs of the action itself, such as a role or a limit, shown above the reason.
		 * `showErrors` turns true at the first confirm, so empty fields can say so from then on.
		 */
		fields?: Snippet<[{ showErrors: boolean }]>;
		/**
		 * Why the fields above cannot be sent yet, as a sentence that says what to do, or null.
		 * A confirm shows it beside the button and moves focus to the field marked invalid.
		 */
		fieldsProblem?: string | null;
		/** Replaces the fields and the reason when the action cannot happen from here at all. */
		unavailable?: Snippet;
		/** Starts at the top instead of in the reason, for a dialog whose text must be read first. */
		readFirst?: boolean;
		/** Why a reason is asked, shown above the field. */
		reasonHint?: string;
		/** What the textarea holds, when it is not a reason: a message, a note, or a text to edit. */
		text?: ActionText;
		/** Why the API refused the text itself; shown on the textarea instead of `errorText`. */
		textError?: string | null;
		id?: string;
	};

	let {
		open = $bindable(),
		title,
		subject,
		consequence,
		confirmLabel,
		variant = 'default',
		onConfirm,
		onCancel,
		error = null,
		errorText = null,
		fields,
		fieldsProblem = null,
		unavailable,
		readFirst = false,
		reasonHint = REASON_HINT,
		text = REASON_TEXT,
		textError = null,
		id = 'admin-reason'
	}: Props = $props();

	let reason = $state('');
	let submitting = $state(false);
	let attempted = $state(false);
	let textarea = $state<HTMLTextAreaElement | null>(null);
	let body = $state<HTMLDivElement | null>(null);
	let subjectBox = $state<HTMLDivElement | null>(null);
	/** What opened it, unless the action takes that button away. */
	let opener: Element | null = null;

	// Every opening starts over: a reason belongs to one action, never to the next one. The initial
	// text is read once, so a refetch behind the dialog never overwrites what was typed.
	$effect.pre(() => {
		if (open) {
			reason = untrack(() => text.initial ?? '');
			submitting = false;
			attempted = false;
			opener = document.activeElement;
		}
	});

	function returnFocus(): HTMLElement | null {
		const kept = opener instanceof HTMLElement && opener !== document.body && opener.isConnected;
		return kept ? (opener as HTMLElement) : document.getElementById('main-content');
	}

	// The content can turn unavailable after opening, once a list arrives empty; the textarea
	// that held focus is gone then, so focus moves to the way forward instead of the page.
	$effect(() => {
		if (!open || !unavailable) return;
		void tick().then(() => body?.querySelector<HTMLElement>('a[href], button')?.focus());
	});

	const trimmed = $derived(reason.trim());
	const tooLong = $derived(reason.length > text.max);
	const reasonProblem = $derived(textProblem(reason, text));
	const word = $derived(text.label.toLowerCase());
	// Too long shows while typing, next to the counter; empty waits for the first confirm.
	const reasonError = $derived(
		(tooLong || attempted ? reasonProblem : null) ?? textError ?? getFieldError(error, text.name)
	);
	// The confirm button stays enabled (a disabled one cannot say why); this says why it stopped.
	const blockedText = $derived.by(() => {
		if (!attempted) return null;
		const sentences = [
			fieldsProblem,
			reasonProblem ? (tooLong ? `Pendekkan ${word}nya.` : `Isi ${word} dulu.`) : null
		].filter(Boolean);
		return sentences.length ? `Belum bisa dilanjutkan. ${sentences.join(' ')}` : null;
	});
	const generalError = $derived(
		errorText ??
			(error &&
			!textError &&
			!(error instanceof ApiError && error.isValidationError && getFieldError(error, text.name))
				? getErrorMessage(error, 'Permintaan gagal. Coba lagi.')
				: null)
	);

	async function confirm() {
		// The flag, not the button state, stops a second click: the button only disables after
		// the next render, and a fast double click lands before that.
		if (submitting || unavailable) return;
		attempted = true;
		if (fieldsProblem || reasonProblem) {
			await tick();
			const invalidField = fieldsProblem
				? body?.querySelector<HTMLElement>('[aria-invalid="true"]')
				: null;
			(invalidField ?? textarea)?.focus();
			return;
		}
		submitting = true;
		try {
			await onConfirm(trimmed);
		} finally {
			submitting = false;
			// The button was off while it ran, which drops focus. Still open means it did not happen.
			await tick();
			if (open && document.activeElement === document.body) textarea?.focus();
		}
	}
</script>

<Dialog
	bind:open
	{title}
	{variant}
	{confirmLabel}
	cancelLabel={unavailable ? 'Tutup' : 'Batal'}
	loading={submitting}
	hideConfirm={Boolean(unavailable)}
	confirmDescribedBy={blockedText ? `${id}-blocked` : undefined}
	initialFocus={() =>
		(readFirst ? subjectBox : textarea) ?? body?.querySelector<HTMLElement>('a[href], button')}
	class="max-w-lg"
	titleClass="text-left"
	footerClass="flex-col-reverse sm:flex-row"
	{returnFocus}
	onConfirm={confirm}
	{onCancel}
>
	<div bind:this={body} class="flex flex-col gap-4 text-left">
		<div
			bind:this={subjectBox}
			tabindex="-1"
			class="rounded-control border border-border bg-background px-4 py-3 focus:outline-none"
		>
			<p class="text-xs text-muted">Berlaku untuk</p>
			<p class="text-sm font-semibold wrap-anywhere text-foreground">{subject}</p>
		</div>
		<p class="text-sm text-foreground">{consequence}</p>

		{#if unavailable}
			{@render unavailable()}
		{:else}
			{#if fields}
				{@render fields({ showErrors: attempted })}
			{/if}

			<div class="space-y-1.5">
				<label for={`${id}-reason`} class="block text-sm font-medium text-foreground">
					{text.label}
					<span class="font-normal text-foreground/70"
						>{text.required ? '(wajib)' : '(opsional)'}</span
					>
				</label>
				<p id={`${id}-reason-help`} class="text-xs text-foreground/70">{reasonHint}</p>
				<textarea
					id={`${id}-reason`}
					bind:this={textarea}
					bind:value={reason}
					rows="3"
					required={text.required}
					disabled={submitting}
					aria-invalid={reasonError ? 'true' : undefined}
					aria-describedby={`${id}-reason-help ${id}-reason-status`}
					class="control-input resize-y"></textarea>
				<p id={`${id}-reason-status`} class="flex justify-between gap-3 text-xs">
					<span class="text-error-base">{reasonError ?? ''}</span>
					<span class="shrink-0 {tooLong ? 'text-error-base' : 'text-muted'}"
						>{reason.length}/{text.max}</span
					>
				</p>
			</div>

			{#if blockedText}
				<p
					id={`${id}-blocked`}
					class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-error"
					role="alert"
				>
					{blockedText}
				</p>
			{/if}
		{/if}

		{#if generalError}
			<p
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-error"
				role="alert"
			>
				{generalError}
			</p>
		{/if}
	</div>
</Dialog>
