<script lang="ts">
	import { tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import { TWO_FACTOR_METHOD } from '$lib/api/resources/two-factor';
	import type { ProofMode } from '../codes';
	import { TWO_FACTOR_COPY as COPY } from '../copy';

	type Props = {
		id: string;
		/** What the API accepts here; the switch shows only when it takes both kinds. */
		methods: readonly string[];
		mode: ProofMode;
		value: string;
		error?: string | null;
		disabled?: boolean;
	};

	let {
		id,
		methods,
		mode = $bindable(),
		value = $bindable(),
		error = $bindable(null),
		disabled = false
	}: Props = $props();

	const usesApp = $derived(mode === TWO_FACTOR_METHOD.totp);
	const canSwitch = $derived(
		methods.includes(TWO_FACTOR_METHOD.totp) && methods.includes(TWO_FACTOR_METHOD.recoveryCode)
	);

	async function switchMode() {
		mode = usesApp ? TWO_FACTOR_METHOD.recoveryCode : TWO_FACTOR_METHOD.totp;
		value = '';
		error = null;
		await tick();
		document.getElementById(id)?.focus();
	}
</script>

<div class="flex flex-col items-start gap-2">
	<!-- No `maxlength`: it would cut a pasted "123 456" short. Spaces are taken out when it is sent.
	     Keyed, so a password manager sees a new field and never fills an app code as a recovery code. -->
	<div class="w-full">
		{#key mode}
			{#if usesApp}
				<FormField
					{id}
					label={COPY.codeLabel}
					hint={COPY.codeHint}
					bind:value
					inputmode="numeric"
					autocomplete="one-time-code"
					spellcheck={false}
					inputClass="font-mono text-base tracking-widest tabular-nums"
					{error}
					announceError
					{disabled}
					oninput={() => (error = null)}
				/>
			{:else}
				<FormField
					{id}
					label={COPY.recoveryCodeLabel}
					hint={COPY.recoveryCodeHint}
					bind:value
					autocomplete="off"
					autocapitalize="characters"
					spellcheck={false}
					inputClass="font-mono text-base tracking-wider uppercase"
					{error}
					announceError
					{disabled}
					oninput={() => (error = null)}
				/>
			{/if}
		{/key}
	</div>
	{#if canSwitch}
		<Button variant="link" {disabled} onclick={switchMode}>
			{usesApp ? COPY.useRecoveryCode : COPY.useCode}
		</Button>
	{/if}
</div>
