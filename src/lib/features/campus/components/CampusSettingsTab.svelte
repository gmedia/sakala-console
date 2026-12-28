<script lang="ts">
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { noteCampusRefusal } from '../invite-refusals.svelte';
	import { createCampusVerificationQuery } from '../queries';
	import { createConfirmCampusCodeMutation, createRequestCampusCodeMutation } from '../mutations';
	import {
		CAMPUS_COPY as COPY,
		CAMPUS_LEARN,
		campusErrorView,
		campusView,
		codeProblem,
		institutionLabel,
		normalizeCode,
		pendingSentence,
		suggestedCampusEmail,
		type CampusErrorPlace
	} from '../presentation';

	/** How often "now" moves, so a code past its 30 minutes asks for a new one without a reload. */
	const CLOCK_TICK_MS = 30_000;

	const currentUser = useCurrentUser();
	const query = createCampusVerificationQuery(() => true);
	const requestMutation = createRequestCampusCodeMutation();
	const confirmMutation = createConfirmCampusCodeMutation();

	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), CLOCK_TICK_MS);
		return () => clearInterval(timer);
	});

	const status = $derived(query.data);
	const view = $derived(status ? campusView(status, now) : null);
	const pending = $derived(status?.pending ?? null);
	const pendingInfo = $derived(pending ? pendingSentence(pending, now) : null);

	let email = $state('');
	let emailTouched = false;
	let code = $state('');
	let emailError = $state<string | null>(null);
	let codeError = $state<string | null>(null);
	let formError = $state<string | null>(null);
	/** "Ganti email": the address form, over a waiting code or an active claim. */
	let changingEmail = $state(false);
	let announcement = $state('');

	// The account email is the first suggestion when it is a campus address (ADR-025 design);
	// a code is still sent, the same as for any other address.
	$effect(() => {
		if (!emailTouched && !email) email = suggestedCampusEmail(currentUser.data?.email);
	});

	const showCodeForm = $derived(Boolean(pending) && !changingEmail);
	const showEmailForm = $derived(!showCodeForm && (changingEmail || !view?.active));
	const busy = $derived(requestMutation.isPending || confirmMutation.isPending);

	function clearErrors() {
		emailError = null;
		codeError = null;
		formError = null;
	}

	/** A refusal goes under the field it is about when that field is on screen, else above. */
	function showError(error: unknown, fallback: string, onScreen: CampusErrorPlace) {
		const { place, message } = campusErrorView(error, fallback);
		if (place === 'email' && onScreen === 'email') emailError = message;
		else if (place === 'code' && onScreen === 'code') codeError = message;
		else formError = message;
		void focusAfterRender(place === onScreen ? `campus-${place}` : null);
	}

	async function focusAfterRender(id: string | null) {
		await tick();
		if (id) document.getElementById(id)?.focus();
	}

	async function sendCode(address: string, onScreen: CampusErrorPlace) {
		clearErrors();
		try {
			const next = await requestMutation.mutateAsync(address);
			changingEmail = false;
			code = '';
			announcement = next.pending ? COPY.codeSent(next.pending.email) : '';
			await focusAfterRender('campus-code');
		} catch (error) {
			noteCampusRefusal(currentUser.data, address, error);
			showError(error, 'Kode belum terkirim. Coba lagi.', onScreen);
		}
	}

	async function handleEmailSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const address = email.trim();
		if (!address) {
			clearErrors();
			emailError = COPY.emailMissing;
			await focusAfterRender('campus-email');
			return;
		}
		await sendCode(address, 'email');
	}

	async function handleCodeSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		clearErrors();
		const problem = codeProblem(code);
		if (problem) {
			codeError = problem;
			await focusAfterRender('campus-code');
			return;
		}
		try {
			await confirmMutation.mutateAsync(normalizeCode(code));
			code = '';
			announcement = COPY.verified;
			toast.success(COPY.verified);
			await focusAfterRender('campus-title');
		} catch (error) {
			noteCampusRefusal(currentUser.data, pending?.email ?? '', error);
			showError(error, 'Kode belum bisa diperiksa. Coba lagi.', 'code');
		}
	}

	async function startChangingEmail() {
		clearErrors();
		changingEmail = true;
		await focusAfterRender('campus-email');
	}

	async function cancelChangingEmail() {
		clearErrors();
		changingEmail = false;
		await focusAfterRender('campus-title');
	}
</script>

<section aria-labelledby="campus-title" class="surface-card flex flex-col gap-4 p-4 sm:p-6">
	{#if query.isPending}
		<div class="flex flex-col gap-3" role="status" aria-label="Memuat verifikasi kampus">
			<div class="skeleton h-6 w-40"></div>
			<div class="skeleton h-10 w-full"></div>
		</div>
	{:else if query.isError || !status || !view}
		<h2 id="campus-title" class="font-sans text-base font-semibold text-foreground">
			{COPY.title}
		</h2>
		<div class="flex flex-wrap items-center gap-3" role="alert">
			<p class="text-sm text-error-dark">{COPY.loadFailed}</p>
			<Button size="sm" variant="secondary" onclick={() => query.refetch()}>{COPY.retry}</Button>
		</div>
	{:else}
		<div class="flex flex-col gap-1">
			<div class="flex flex-wrap items-center gap-2">
				<h2
					id="campus-title"
					tabindex="-1"
					class="font-sans text-base font-semibold text-foreground focus:outline-none"
				>
					{COPY.title}
				</h2>
				{#if view.badge}
					<Badge tone={view.badge.tone}>{view.badge.label}</Badge>
				{/if}
			</div>
			{#if view.active && status.email}
				<p class="text-sm text-muted" data-testid="campus-claim">
					<strong class="font-semibold wrap-anywhere text-foreground"
						><BreakableUrl text={status.email} /></strong
					>
					{#if institutionLabel(status.institution)}
						<span aria-hidden="true">·</span>
						{institutionLabel(status.institution)}
					{/if}
				</p>
			{:else if view.state === 'none' && !pending}
				<p class="text-sm text-muted">{COPY.lead}</p>
			{/if}
			{#if view.sentence}
				<p class="text-sm wrap-anywhere text-foreground" data-testid="campus-state">
					{view.sentence}
				</p>
			{/if}
			{#if view.adminProfile}
				<p class="text-sm text-foreground" data-testid="campus-admin-profile">
					{COPY.adminProfile}
				</p>
			{/if}
		</div>

		{#if showCodeForm && pending && pendingInfo}
			<form class="flex flex-col gap-4" novalidate onsubmit={handleCodeSubmit}>
				<p class="text-sm wrap-anywhere text-foreground" data-testid="campus-pending">
					{pendingInfo.text}
				</p>
				{#if !pendingInfo.expired}
					<FormField
						id="campus-code"
						label={COPY.codeLabel}
						bind:value={code}
						inputmode="numeric"
						autocomplete="one-time-code"
						spellcheck={false}
						hint="6 angka dari email."
						error={codeError}
						inputClass="max-w-48 font-mono tabular-nums tracking-widest"
						oninput={() => (codeError = null)}
					/>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if !pendingInfo.expired}
						<Button type="submit" disabled={busy} aria-busy={confirmMutation.isPending}>
							{confirmMutation.isPending ? COPY.confirming : COPY.confirm}
						</Button>
					{/if}
					<Button
						variant={pendingInfo.expired ? 'primary' : 'secondary'}
						disabled={busy}
						aria-busy={requestMutation.isPending}
						onclick={() => sendCode(pending.email, 'code')}
					>
						{requestMutation.isPending ? COPY.sending : COPY.resend}
					</Button>
					<Button variant="ghost" disabled={busy} onclick={startChangingEmail}>
						{COPY.changeEmail}
					</Button>
				</div>
			</form>
		{:else if showEmailForm}
			<form class="flex flex-col gap-4" novalidate onsubmit={handleEmailSubmit}>
				<FormField
					id="campus-email"
					type="email"
					label={COPY.emailLabel}
					bind:value={email}
					autocomplete="email"
					spellcheck={false}
					hint={COPY.emailHint}
					error={emailError}
					oninput={() => {
						emailTouched = true;
						emailError = null;
					}}
				/>
				<div class="flex flex-wrap gap-2">
					<Button type="submit" disabled={busy} aria-busy={requestMutation.isPending}>
						{requestMutation.isPending ? COPY.sending : COPY.send}
					</Button>
					{#if changingEmail}
						<Button variant="secondary" disabled={busy} onclick={cancelChangingEmail}>
							{COPY.cancel}
						</Button>
					{/if}
				</div>
			</form>
		{:else if view.active && status.email}
			{@const activeEmail = status.email}
			<div class="flex flex-wrap gap-2">
				{#if view.renewalDue}
					<Button
						disabled={busy}
						aria-busy={requestMutation.isPending}
						onclick={() => sendCode(activeEmail, 'form')}
					>
						{requestMutation.isPending ? COPY.sending : COPY.renew}
					</Button>
				{/if}
				<Button variant="secondary" disabled={busy} onclick={startChangingEmail}>
					{COPY.changeEmail}
				</Button>
			</div>
		{/if}

		{#if formError}
			<p
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-error"
				role="alert"
				data-testid="campus-error"
			>
				{formError}
			</p>
		{/if}

		<LearnMore topic={COPY.learnTopic} testid="campus-learn">
			<ul class="flex list-disc flex-col gap-1 pl-5">
				{#each CAMPUS_LEARN as line (line)}
					<li>{line}</li>
				{/each}
			</ul>
		</LearnMore>
	{/if}
	<span class="sr-only" role="status">{announcement}</span>
</section>
