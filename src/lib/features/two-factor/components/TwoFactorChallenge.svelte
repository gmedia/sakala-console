<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		ApiError,
		getErrorMessage,
		getFieldError,
		TWO_FACTOR_ERROR_CODES
	} from '$lib/api/errors';
	import { DEFAULT_RATE_LIMIT_WAIT_MS } from '$lib/api/rate-limit';
	import { TWO_FACTOR_METHOD } from '$lib/api/resources/two-factor';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { LEGAL_LINKS } from '$lib/config/project';
	import LegalLink from '$lib/features/auth/components/LegalLink.svelte';
	import AuthSplitLayout from '$lib/features/auth/components/AuthSplitLayout.svelte';
	import { setLastLoginProvider } from '$lib/features/auth/utils/oauth';
	import { useCooldown } from '$lib/features/auth/use-cooldown.svelte';
	import { afterChallengePath, forgetReturnUrl, loginAgainPath } from '../challenge';
	import { proofProblem, toProof, type ProofMode } from '../codes';
	import { formatWait, TWO_FACTOR_COPY as COPY } from '../copy';
	import {
		createCancelChallengeMutation,
		createTwoFactorChallengeMutation,
		createTwoFactorChallengeQuery
	} from '../queries';
	import TwoFactorProofField from './TwoFactorProofField.svelte';

	const FIELD_ID = 'two-factor-code';
	const LAST_MINUTE_SECONDS = 60;

	const returnTo = $derived(page.url.searchParams.get('returnTo'));

	let mode = $state<ProofMode>(TWO_FACTOR_METHOD.totp);
	let value = $state('');
	let fieldError = $state<string | null>(null);
	let generalError = $state('');
	/** The error only says to wait, so it goes when the wait is over. */
	let errorEndsWithWait = $state(false);
	/** The API said so; the clock below can be a moment late or, after a sleep, very late. */
	let refusedAsExpired = $state(false);
	let signedIn = $state(false);
	let now = $state(Date.now());

	const challenge = createTwoFactorChallengeQuery();
	const submit = createTwoFactorChallengeMutation(() => toProof(mode, value));
	const cancelLogin = createCancelChallengeMutation();
	const cooldown = useCooldown();
	const shownError = $derived(errorEndsWithWait && cooldown.remaining <= 0 ? '' : generalError);

	const pending = $derived(challenge.data);
	const remainingSeconds = $derived(
		pending ? Math.max(Math.floor((pending.expiresAt - now) / 1_000), 0) : 0
	);
	const hasNoLogin = $derived(
		challenge.error instanceof ApiError &&
			challenge.error.code === TWO_FACTOR_ERROR_CODES.challengeExpired
	);
	const expired = $derived(
		!signedIn &&
			(refusedAsExpired || hasNoLogin || (pending !== undefined && remainingSeconds === 0))
	);
	const showForm = $derived(pending !== undefined && !expired);
	const busy = $derived(submit.isPending || cancelLogin.isPending || signedIn);

	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 1_000);
		return () => clearInterval(timer);
	});

	// An account whose only accepted answer is a recovery code starts there.
	$effect(() => {
		if (pending && !pending.methods.includes(TWO_FACTOR_METHOD.totp)) {
			mode = TWO_FACTOR_METHOD.recoveryCode;
		}
	});

	// One task on this page: typing can start at once, and the end of the login is read out.
	$effect(() => {
		if (showForm) document.getElementById(FIELD_ID)?.focus();
	});
	$effect(() => {
		if (!expired) return;
		value = '';
		document.getElementById('two-factor-expired')?.focus();
	});

	async function focusField() {
		await tick();
		document.getElementById(FIELD_ID)?.focus();
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || cooldown.remaining > 0) return;
		generalError = '';
		errorEndsWithWait = false;
		fieldError = proofProblem(mode, value);
		if (fieldError) return focusField();

		const via = pending?.via ?? '';
		try {
			await submit.mutateAsync();
		} catch (error) {
			return handleError(error);
		}
		signedIn = true;
		value = '';
		if (via === 'password') setLastLoginProvider('email');
		await goto(resolve(afterChallengePath(via, returnTo) as '/projects'), { replaceState: true });
	}

	async function handleError(error: unknown) {
		if (error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.challengeExpired) {
			refusedAsExpired = true;
			return;
		}
		if (error instanceof ApiError && error.isRateLimited) {
			const wait = error.retryAfterSeconds ?? DEFAULT_RATE_LIMIT_WAIT_MS / 1_000;
			cooldown.start(wait);
			errorEndsWithWait = wait < remainingSeconds;
			generalError = errorEndsWithWait
				? COPY.rateLimited(formatWait(wait))
				: COPY.rateLimitedPastExpiry(formatWait(wait));
			return focusField();
		}
		const invalid =
			error instanceof ApiError && error.code === TWO_FACTOR_ERROR_CODES.codeInvalid
				? error.message
				: (getFieldError(error, 'code') ?? getFieldError(error, 'recovery_code'));
		if (invalid) {
			fieldError = invalid;
			// An app code is spent or old by now; a recovery code may only need one letter fixed.
			if (mode === TWO_FACTOR_METHOD.totp) value = '';
			return focusField();
		}
		generalError = getErrorMessage(error, COPY.challengeFailed);
		return focusField();
	}

	/** Leaves for the login page either way: an unanswered login ends by itself within minutes. */
	async function handleCancel() {
		const target = loginAgainPath(returnTo);
		value = '';
		await cancelLogin.mutateAsync().catch(() => undefined);
		forgetReturnUrl();
		await goto(resolve(target as '/login'), { replaceState: true });
	}

	function handleLoginAgain() {
		const target = loginAgainPath(returnTo);
		forgetReturnUrl();
		void goto(resolve(target as '/login'), { replaceState: true });
	}
</script>

<AuthSplitLayout
	title={expired ? COPY.expiredTitle : COPY.title}
	description={expired ? undefined : COPY.challengeLead}
>
	{#if expired}
		<div class="space-y-6">
			<p id="two-factor-expired" tabindex="-1" class="text-sm text-foreground focus:outline-none">
				{COPY.expiredBody}
			</p>
			<Button size="lg" class="w-full" onclick={handleLoginAgain}>{COPY.loginAgain}</Button>
		</div>
	{:else if pending}
		<form class="space-y-6" novalidate onsubmit={handleSubmit}>
			{#if shownError}
				<p
					class="rounded-control border border-error/30 bg-error-50 p-3 text-sm font-medium text-error"
					role="alert"
				>
					{shownError}
				</p>
			{/if}

			<TwoFactorProofField
				id={FIELD_ID}
				methods={pending.methods}
				bind:mode
				bind:value
				bind:error={fieldError}
			/>

			<div class="space-y-2">
				<Button
					type="submit"
					size="lg"
					class="w-full"
					disabled={busy || cooldown.remaining > 0}
					aria-busy={submit.isPending || signedIn}
				>
					{#if submit.isPending || signedIn}
						{COPY.challengeSubmitting}
					{:else if cooldown.remaining > 0}
						{COPY.waitButton(formatWait(cooldown.remaining))}
					{:else}
						{COPY.challengeSubmit}
					{/if}
				</Button>
				<p class="text-center text-xs text-muted" data-testid="two-factor-remaining">
					{COPY.remaining(formatWait(remainingSeconds))}
				</p>
				<!-- Read out once, not every second. -->
				<span class="sr-only" role="status">
					{remainingSeconds < LAST_MINUTE_SECONDS ? COPY.remainingLow : ''}
				</span>
			</div>

			<LearnMore topic={COPY.troubleLabel} label={COPY.troubleLabel}>
				<ul class="flex list-disc flex-col gap-1 pl-5">
					{#each COPY.trouble as line (line)}
						<li>{line}</li>
					{/each}
					<li>
						{COPY.troubleNoCodes}
						<LegalLink href={LEGAL_LINKS.terms}>{COPY.troubleTerms}</LegalLink>.
					</li>
				</ul>
			</LearnMore>

			<Button variant="ghost" class="w-full" disabled={busy} onclick={handleCancel}>
				{COPY.cancelLogin}
			</Button>
		</form>
	{:else if challenge.isError}
		<div class="space-y-6">
			<p class="text-sm text-error-dark" role="alert">
				{getErrorMessage(challenge.error, COPY.challengeLoadFailed)}
			</p>
			<Button
				size="lg"
				class="w-full"
				disabled={challenge.isFetching}
				onclick={() => challenge.refetch()}
			>
				{COPY.retry}
			</Button>
			<Button variant="ghost" class="w-full" onclick={handleLoginAgain}>{COPY.cancelLogin}</Button>
		</div>
	{:else}
		<div class="space-y-4" role="status" aria-label={COPY.challengeLoading}>
			<div class="skeleton h-16 w-full"></div>
			<div class="skeleton h-11 w-full"></div>
		</div>
	{/if}
</AuthSplitLayout>
