<script lang="ts">
	import Check from 'phosphor-svelte/lib/Check';
	import Copy from 'phosphor-svelte/lib/Copy';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { staysOnSettingsTab } from '$lib/features/settings/tabs';
	import { copyWithToast } from '$lib/utils/clipboard';
	import { saveFile } from '$lib/utils/download';
	import { RECOVERY_CODES_FILE_NAME, recoveryCodesFile } from '../codes';
	import { TWO_FACTOR_COPY as COPY } from '../copy';
	import { noteCodesSeen } from '../unseen-codes';

	type Props = {
		/** Shown this once. The parent's state is their only copy, dropped by `onDone`. */
		codes: string[];
		/** What just happened, in one sentence. */
		lead: string;
		email?: string;
		onDone: () => void;
	};

	let { codes, lead, email, onDone }: Props = $props();

	const SAVED_ID = 'recovery-codes-saved';
	/** How long "Tersalin" stays before the button says "Salin semua" again. */
	const COPIED_FEEDBACK_MS = 2000;

	let heading = $state<HTMLElement | null>(null);
	let copied = $state(false);
	/** Copied or downloaded, so leaving without ticking the box loses nothing. */
	let keptSomewhere = $state(false);
	let saved = $state(false);
	let savedError = $state('');
	let resetTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		heading?.focus();
		noteCodesSeen();
		return () => clearTimeout(resetTimer);
	});

	async function copy() {
		const ok = await copyWithToast(codes.join('\n'), {
			success: COPY.codesCopied,
			failure: COPY.codesCopyFailed
		});
		if (!ok) return;
		copied = true;
		keptSomewhere = true;
		clearTimeout(resetTimer);
		resetTimer = setTimeout(() => (copied = false), COPIED_FEEDBACK_MS);
	}

	function download() {
		saveFile(RECOVERY_CODES_FILE_NAME, recoveryCodesFile(codes, email), 'text/plain');
		keptSomewhere = true;
	}

	function finish() {
		if (saved) return onDone();
		savedError = COPY.savedRequired;
		document.getElementById(SAVED_ID)?.focus();
	}
</script>

<LeaveGuard
	dirty={!keptSomewhere && !saved}
	keepsInput={staysOnSettingsTab}
	description={COPY.leaveUnsaved}
	discardLabel={COPY.leaveAnyway}
/>

<div class="flex flex-col gap-4" data-testid="recovery-codes">
	<div class="flex flex-col gap-1">
		<h3
			bind:this={heading}
			tabindex="-1"
			class="font-sans text-sm font-semibold text-foreground focus:outline-none"
			aria-describedby="recovery-codes-lead"
		>
			{COPY.codesTitle}
		</h3>
		<p id="recovery-codes-lead" class="text-sm text-foreground">{lead}</p>
	</div>
	<p class="text-sm text-foreground">{COPY.codesUse}</p>

	<ul
		aria-label={COPY.codesList}
		class="grid max-w-sm grid-cols-2 gap-x-4 gap-y-2 rounded-control border border-border bg-background-soft p-4 font-mono text-sm text-foreground"
	>
		{#each codes as code (code)}
			<li class="select-all">{code}</li>
		{/each}
	</ul>

	<div class="flex flex-wrap gap-2">
		<Button variant="secondary" onclick={download}>
			<DownloadSimple size={16} aria-hidden="true" />
			{COPY.download}
		</Button>
		<Button variant="secondary" onclick={copy}>
			{#if copied}
				<Check size={16} aria-hidden="true" />
				{COPY.copied}
			{:else}
				<Copy size={16} aria-hidden="true" />
				{COPY.copyCodes}
			{/if}
		</Button>
	</div>
	<p class="text-sm text-muted">{COPY.codesWhere}</p>

	<div>
		<label
			for={SAVED_ID}
			class="flex min-h-6 cursor-pointer items-start gap-3 text-sm text-foreground"
		>
			<input
				id={SAVED_ID}
				type="checkbox"
				bind:checked={saved}
				onchange={() => (savedError = '')}
				aria-invalid={savedError ? 'true' : undefined}
				aria-describedby={savedError ? `${SAVED_ID}-error` : undefined}
				class="size-5 shrink-0 cursor-pointer"
			/>
			{COPY.saved}
		</label>
		{#if savedError}
			<p id="{SAVED_ID}-error" class="mt-1.5 text-xs text-error-dark" role="alert">{savedError}</p>
		{/if}
	</div>

	<div>
		<Button onclick={finish}>{COPY.done}</Button>
	</div>
</div>
