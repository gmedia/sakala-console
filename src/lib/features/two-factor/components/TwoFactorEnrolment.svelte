<script lang="ts">
	import { tick } from 'svelte';
	import Copy from 'phosphor-svelte/lib/Copy';
	import {
		ApiError,
		getErrorMessage,
		getFieldError,
		TWO_FACTOR_ERROR_CODES,
		wasUnanswered
	} from '$lib/api/errors';
	import type { TwoFactorEnrolment } from '$lib/api/resources/two-factor';
	import { TWO_FACTOR_METHOD } from '$lib/api/resources/two-factor';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import { staysOnSettingsTab } from '$lib/features/settings/tabs';
	import { copyWithToast } from '$lib/utils/clipboard';
	import { groupSecret, normalizeTotp, proofProblem } from '../codes';
	import { TWO_FACTOR_COPY as COPY } from '../copy';
	import { createConfirmEnrolmentMutation } from '../queries';
	import TwoFactorQrCode from './TwoFactorQrCode.svelte';

	type Props = {
		/** The secret of this enrolment. The parent's state is its only copy, dropped by `onEnd`. */
		enrolment: TwoFactorEnrolment;
		onConfirmed: (codes: string[]) => void;
		/** The secret is of no use any more: cancelled (no message), expired, or already replaced. */
		onEnd: (message?: string) => void;
	};

	let { enrolment, onConfirmed, onEnd }: Props = $props();

	const FIELD_ID = 'two-factor-first-code';

	let code = $state('');
	let fieldError = $state<string | null>(null);
	let generalError = $state('');
	/** A confirmation got no answer, so it may have worked without showing the recovery codes. */
	let unanswered = $state(false);
	let heading = $state<HTMLElement | null>(null);

	const confirm = createConfirmEnrolmentMutation(
		() => normalizeTotp(code),
		(codes) => onConfirmed(codes)
	);

	$effect(() => heading?.focus());

	async function focusField() {
		await tick();
		document.getElementById(FIELD_ID)?.focus();
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (confirm.isPending) return;
		generalError = '';
		fieldError = proofProblem(TWO_FACTOR_METHOD.totp, code);
		if (fieldError) return focusField();

		try {
			await confirm.mutateAsync();
		} catch (error) {
			if (error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.enrolmentExpired) {
				return onEnd(COPY.enrolmentExpired);
			}
			if (error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.alreadyEnabled) {
				return onEnd(unanswered ? COPY.codesNeverSeen : COPY.alreadyOn);
			}
			const invalid =
				error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.codeInvalid
					? error.message
					: getFieldError(error, 'code');
			if (invalid) {
				fieldError = invalid;
				code = '';
				return focusField();
			}
			unanswered ||= wasUnanswered(error);
			generalError = getErrorMessage(error, COPY.confirmFailed);
			return focusField();
		}
	}
</script>

<!-- The answer brings the recovery codes, once; leaving before it would lose them. -->
<LeaveGuard
	dirty={confirm.isPending}
	keepsInput={staysOnSettingsTab}
	description={COPY.enrolmentLeaving}
	discardLabel={COPY.leaveAnyway}
/>

<div class="flex flex-col gap-5" data-testid="two-factor-enrolment">
	<p bind:this={heading} tabindex="-1" class="text-sm text-foreground focus:outline-none">
		{COPY.enrolLead}
	</p>

	<ol class="flex list-inside list-decimal flex-col gap-5 text-sm marker:font-semibold">
		<li>
			<h3 class="inline font-sans text-sm font-semibold text-foreground">{COPY.installTitle}</h3>
			<p class="mt-1 text-sm text-muted">{COPY.installBody}</p>
		</li>
		<li>
			<h3 class="inline font-sans text-sm font-semibold text-foreground">{COPY.scanTitle}</h3>
			<p class="mt-1 text-sm text-muted">{COPY.scanBody}</p>
			<!-- A phone cannot scan its own screen; this hands the same address to its app. -->
			<Button
				externalHref={enrolment.otpauth_uri}
				sameTab
				variant="secondary"
				class="mt-3 hidden pointer-coarse:inline-flex"
			>
				{COPY.openApp}
			</Button>
			<div class="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
				<div class="shrink-0">
					<TwoFactorQrCode uri={enrolment.otpauth_uri} />
				</div>
				<div class="flex min-w-0 flex-col items-start gap-2">
					<p class="text-sm text-foreground">{COPY.secretLabel}</p>
					<code
						class="font-mono text-sm wrap-anywhere text-foreground select-all"
						data-testid="two-factor-secret">{groupSecret(enrolment.secret)}</code
					>
					<Button
						variant="secondary"
						size="sm"
						onclick={() =>
							copyWithToast(enrolment.secret, {
								success: COPY.secretCopied,
								failure: COPY.secretCopyFailed
							})}
					>
						<Copy size={16} aria-hidden="true" />
						{COPY.copySecret}
					</Button>
					<p class="text-xs text-foreground/70">{COPY.secretWarning}</p>
				</div>
			</div>
		</li>
		<li>
			<h3 class="inline font-sans text-sm font-semibold text-foreground">{COPY.enterTitle}</h3>
			<form class="mt-3 flex flex-col gap-4" novalidate onsubmit={handleSubmit}>
				<FormField
					id={FIELD_ID}
					label={COPY.codeLabel}
					bind:value={code}
					inputmode="numeric"
					autocomplete="one-time-code"
					spellcheck={false}
					inputClass="max-w-48 font-mono text-base tracking-widest tabular-nums"
					error={fieldError}
					announceError
					oninput={() => (fieldError = null)}
				/>
				{#if generalError}
					<p class="text-sm text-error-dark" role="alert">{generalError}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<Button type="submit" disabled={confirm.isPending} aria-busy={confirm.isPending}>
						{confirm.isPending ? COPY.confirming : COPY.confirm}
					</Button>
					<Button
						variant="secondary"
						disabled={confirm.isPending}
						onclick={() => onEnd(unanswered ? COPY.confirmUnanswered : undefined)}
					>
						{COPY.cancel}
					</Button>
				</div>
			</form>
		</li>
	</ol>
</div>
