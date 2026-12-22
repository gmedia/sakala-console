<script lang="ts">
	import Check from 'phosphor-svelte/lib/Check';
	import Copy from 'phosphor-svelte/lib/Copy';
	import WarningIcon from 'phosphor-svelte/lib/WarningIcon';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { staysOnSettingsTab } from '$lib/features/settings/tabs';
	import { copyWithToast } from '$lib/utils/clipboard';
	import { API_TOKEN_COPY as COPY } from '../copy';

	type Props = {
		/** The token's name, so a regenerated one says which it replaced. */
		name: string;
		/** The plaintext. Held by the parent's component state only, and dropped by `onDone`. */
		token: string;
		/** "Sudah kusimpan": the parent forgets the plaintext, and this panel goes away. */
		onDone: () => void;
	};

	let { name, token, onDone }: Props = $props();

	/** How long "Tersalin" stays before the button says "Salin" again. */
	const COPIED_FEEDBACK_MS = 2000;

	let heading = $state<HTMLElement | null>(null);
	let copied = $state(false);
	/** Copied at least once, so leaving loses nothing. */
	let everCopied = $state(false);
	let resetTimer: ReturnType<typeof setTimeout> | undefined;

	// The panel replaces the form or appears after a dialog: its heading takes focus, so a screen
	// reader hears the title and the warning before anything else.
	$effect(() => {
		heading?.focus();
		return () => clearTimeout(resetTimer);
	});

	async function copy() {
		const ok = await copyWithToast(token, { success: COPY.copySuccess, failure: COPY.copyFailure });
		if (!ok) return;
		copied = true;
		everCopied = true;
		clearTimeout(resetTimer);
		resetTimer = setTimeout(() => (copied = false), COPIED_FEEDBACK_MS);
	}
</script>

<LeaveGuard dirty={!everCopied} keepsInput={staysOnSettingsTab} description={COPY.leaveUnsaved} />

<section
	aria-labelledby="new-api-token-title"
	aria-describedby="new-api-token-body"
	class="flex flex-col gap-4 rounded-card border-2 border-warning/40 bg-surface p-4 sm:p-6"
	data-testid="new-api-token"
>
	<div class="flex gap-3">
		<WarningIcon size={24} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
		<div class="flex min-w-0 flex-col gap-1">
			<h2
				id="new-api-token-title"
				bind:this={heading}
				tabindex="-1"
				class="font-sans text-base font-semibold text-foreground focus:outline-none"
			>
				{COPY.onceTitle}
			</h2>
			<p id="new-api-token-body" class="text-sm text-foreground">{COPY.onceBody}</p>
		</div>
	</div>

	<div class="flex flex-col gap-1.5">
		<p id="new-api-token-label" class="text-sm font-medium wrap-anywhere text-foreground">
			{COPY.onceFor(name)}
		</p>
		<div class="flex flex-wrap items-center gap-2 rounded-control bg-terminal p-2 pl-3">
			<!-- Selectable in one click, for a browser that refuses the clipboard. -->
			<code
				aria-labelledby="new-api-token-label"
				class="min-w-0 flex-1 basis-48 font-mono text-sm break-all text-terminal-text select-all"
				data-testid="new-api-token-value">{token}</code
			>
			<Button variant="terminal" size="sm" onclick={copy}>
				{#if copied}
					<Check size={16} aria-hidden="true" />
					{COPY.copied}
				{:else}
					<Copy size={16} aria-hidden="true" />
					{COPY.copy}
				{/if}
			</Button>
		</div>
	</div>

	<div>
		<Button onclick={onDone}>{COPY.saved}</Button>
	</div>
</section>
