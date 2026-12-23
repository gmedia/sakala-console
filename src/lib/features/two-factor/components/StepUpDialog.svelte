<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import {
		ApiError,
		getErrorMessage,
		getFieldError,
		TWO_FACTOR_ERROR_CODES
	} from '$lib/api/errors';
	import {
		parseStepUpRequest,
		STEP_UP_METHOD,
		type IdentityProof
	} from '$lib/api/resources/two-factor';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import { redirectToGithubAuth, redirectToGoogleAuth } from '$lib/features/auth/utils/oauth';
	import { proofProblem, toProof, type ProofMode } from '../codes';
	import { TWO_FACTOR_COPY as COPY } from '../copy';
	import { createConfirmIdentityMutation } from '../queries';
	import type { StepUp } from '../step-up.svelte';
	import TwoFactorProofField from './TwoFactorProofField.svelte';

	type Props = {
		/** From `createStepUp()`: the dialog is open while it waits for a proof. */
		controller: StepUp;
		/** The page a login at GitHub or Google comes back to, for an account without a password. */
		returnTo: string;
		/** Where focus goes on close, when the button that started this is gone by then. */
		returnFocus?: () => HTMLElement | null | undefined;
	};

	let { controller, returnTo, returnFocus }: Props = $props();

	const FIELD_ID = 'step-up-proof';

	let mode = $state<ProofMode>(STEP_UP_METHOD.totp);
	let value = $state('');
	let fieldError = $state<string | null>(null);
	let generalError = $state('');

	/** Only the providers linked to this account can prove who it is; the API names them. */
	const PROVIDER_LOGINS = [
		{ id: 'github', label: 'Masuk ulang lewat GitHub', start: redirectToGithubAuth },
		{ id: 'google', label: 'Masuk ulang lewat Google', start: redirectToGoogleAuth }
	] as const;

	const methods = $derived(controller.request?.methods ?? []);
	const usesCode = $derived(
		methods.includes(STEP_UP_METHOD.totp) || methods.includes(STEP_UP_METHOD.recoveryCode)
	);
	const usesPassword = $derived(!usesCode && methods.includes(STEP_UP_METHOD.password));
	const usesLogin = $derived(!usesCode && !usesPassword && methods.includes(STEP_UP_METHOD.login));
	const logins = $derived(
		usesLogin ? PROVIDER_LOGINS.filter(({ id }) => controller.request?.providers.includes(id)) : []
	);

	const confirm = createConfirmIdentityMutation((): IdentityProof =>
		usesPassword ? { password: value } : toProof(mode, value)
	);

	// Every opening starts empty: a code or password never waits in the closed dialog.
	$effect.pre(() => {
		const accepted = controller.request?.methods;
		value = '';
		fieldError = null;
		generalError = '';
		mode =
			accepted && !accepted.includes(STEP_UP_METHOD.totp)
				? STEP_UP_METHOD.recoveryCode
				: STEP_UP_METHOD.totp;
	});

	onDestroy(() => controller.cancel());

	async function focusField() {
		await tick();
		document.getElementById(FIELD_ID)?.focus();
	}

	async function handleConfirm() {
		if (confirm.isPending) return;
		generalError = '';
		fieldError = usesPassword
			? value
				? null
				: COPY.stepUpPasswordMissing
			: proofProblem(mode, value);
		if (fieldError) return focusField();

		try {
			await confirm.mutateAsync();
		} catch (error) {
			return handleError(error);
		}
		controller.confirm();
	}

	async function handleError(error: unknown) {
		const wanted = parseStepUpRequest(error);
		if (wanted) {
			controller.changeRequest(wanted);
			return focusField();
		}
		const refused =
			error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.codeInvalid
				? error.message
				: (getFieldError(error, 'password') ??
					getFieldError(error, 'code') ??
					getFieldError(error, 'recovery_code'));
		if (refused) {
			fieldError = refused;
			if (usesPassword || mode === STEP_UP_METHOD.totp) value = '';
			return focusField();
		}
		generalError = getErrorMessage(error, COPY.stepUpFailed);
		return focusField();
	}

	function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		void handleConfirm();
	}
</script>

<Dialog
	open={controller.request !== null}
	title={COPY.stepUpTitle}
	description={logins.length > 0 ? COPY.stepUpLoginBody : COPY.stepUpBody}
	confirmLabel={COPY.stepUpConfirm}
	hideConfirm={!usesCode && !usesPassword}
	loading={confirm.isPending}
	initialFocus={usesCode || usesPassword ? () => document.getElementById(FIELD_ID) : 'cancel'}
	{returnFocus}
	stacked
	onConfirm={handleConfirm}
	onCancel={() => controller.cancel()}
>
	{#if usesCode || usesPassword}
		<!-- One field, so Enter submits it without a submit button of its own. -->
		<form novalidate onsubmit={handleSubmit}>
			{#if usesCode}
				<TwoFactorProofField id={FIELD_ID} {methods} bind:mode bind:value bind:error={fieldError} />
			{:else}
				<FormField
					id={FIELD_ID}
					label={COPY.stepUpPassword}
					type="password"
					autocomplete="current-password"
					bind:value
					error={fieldError}
					announceError
					oninput={() => (fieldError = null)}
				/>
			{/if}
		</form>
	{:else if logins.length > 0}
		<div class="flex flex-wrap gap-2">
			{#each logins as login (login.id)}
				<Button variant="secondary" onclick={() => login.start(returnTo)}>{login.label}</Button>
			{/each}
		</div>
	{:else}
		<p class="text-sm text-foreground">{COPY.stepUpUnsupported}</p>
	{/if}

	{#if generalError}
		<p role="alert" class="mt-3 text-sm text-error-dark">{generalError}</p>
	{/if}
</Dialog>
