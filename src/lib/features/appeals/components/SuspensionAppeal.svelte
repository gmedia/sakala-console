<script lang="ts">
	import { tick } from 'svelte';
	import Copy from 'phosphor-svelte/lib/Copy';
	import { toast } from 'svelte-sonner';
	import type { ProjectAppeal } from '$lib/api/resources/appeals';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import type { NavigationTarget } from '$lib/components/leave-guard/leave-guard';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { getFieldError } from '$lib/api/errors';
	import { ABUSE_EMAIL } from '$lib/config/project';
	import { copyWithToast } from '$lib/utils/clipboard';
	import { formatShortDateTime } from '$lib/utils/date';
	import {
		APPEAL_COPY,
		appealProblem,
		appealState,
		currentAppeal,
		decisionLabel,
		describeAppealRefusal,
		type AppealRefusal
	} from '../presentation';
	import { createSendAppealMutation } from '../queries';

	type Props = {
		projectId: string;
		suspendedAt: string | null;
		maxLength: number;
		appeals: ProjectAppeal[] | undefined;
		loadFailed: boolean;
		onRetry: () => void;
	};
	let { projectId, suspendedAt, maxLength, appeals, loadFailed, onRetry }: Props = $props();

	const uid = $props.id();
	const mutation = createSendAppealMutation();

	const current = $derived(currentAppeal(appeals ?? [], suspendedAt));
	const status = $derived(appealState(current));
	const earlier = $derived((appeals ?? []).filter((appeal) => appeal.id !== current?.id));
	const canAppeal = $derived(status === 'none' || status === 'upheld');

	let writing = $state(false);
	let message = $state('');
	let attempted = $state(false);
	let sending = $state(false);
	let refusal = $state.raw<AppealRefusal | null>(null);
	let serverProblem = $state<string | null>(null);
	let field = $state<HTMLTextAreaElement | null>(null);
	let heading = $state<HTMLHeadingElement | null>(null);

	const tooLong = $derived(message.length > maxLength);
	const problem = $derived(
		(attempted || tooLong ? appealProblem(message, maxLength) : null) ?? serverProblem
	);
	/** Our own words waiting there: it arrived, though the answer to sending it got lost. */
	const arrived = $derived(status === 'waiting' && current?.message === message.trim());
	/** Typed, but someone else's appeal got there first: kept, so it is not lost. */
	const unsent = $derived(
		writing && !sending && !arrived && status === 'waiting' ? message.trim() : ''
	);

	async function start() {
		writing = true;
		await tick();
		field?.focus();
	}

	async function settle() {
		writing = false;
		message = '';
		attempted = false;
		refusal = null;
		serverProblem = null;
		// The form that held focus is gone; the card's heading is what now says how it stands.
		await tick();
		heading?.focus();
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		// The flag stops a double submit: the disabled button only arrives with the next render.
		if (sending) return;
		attempted = true;
		refusal = null;
		serverProblem = null;
		if (appealProblem(message, maxLength)) {
			await tick();
			field?.focus();
			return;
		}
		const text = message.trim();
		sending = true;
		try {
			await mutation.mutateAsync({ projectId, message: text });
			toast.success(APPEAL_COPY.sent);
			await settle();
		} catch (error) {
			// The list was read again by now. Our own words waiting there mean it did arrive.
			if (current?.decision === null && current.message === text) {
				toast.success(APPEAL_COPY.sent);
				await settle();
				return;
			}
			serverProblem = getFieldError(error, 'message') ?? null;
			refusal = serverProblem ? null : describeAppealRefusal(error);
		} finally {
			sending = false;
			await tick();
			if (document.activeElement === document.body) (field ?? heading)?.focus();
		}
	}

	/** This card stays on every tab of the project, and so does what was typed. */
	const samePage = (to: NavigationTarget) =>
		to?.url.pathname === `/projects/${projectId}` ||
		to?.url.pathname.startsWith(`/projects/${projectId}/`) === true;

	const UNSENT_COPIED = {
		success: 'Pesan disalin.',
		failure: 'Browser menolak akses clipboard. Salin pesannya secara manual.'
	};
</script>

<LeaveGuard
	dirty={writing && !arrived && status !== 'lifted' && message.trim() !== ''}
	keepsInput={samePage}
	description={APPEAL_COPY.leave}
/>

{#snippet email()}
	<a
		href={`mailto:${ABUSE_EMAIL}`}
		class="font-medium text-primary-dark underline underline-offset-2">{ABUSE_EMAIL}</a
	>
{/snippet}

{#snippet words(text: string)}
	<p class="text-sm wrap-anywhere whitespace-pre-wrap text-foreground"><bdi>{text}</bdi></p>
{/snippet}

<section
	aria-labelledby={`${uid}-title`}
	class="flex min-w-0 flex-col gap-3 rounded-control border border-border bg-surface p-4"
	data-testid="suspension-appeal"
>
	<div class="flex flex-wrap items-center gap-2">
		<h2
			id={`${uid}-title`}
			bind:this={heading}
			tabindex="-1"
			class="font-sans text-base font-semibold text-foreground focus:outline-none"
		>
			{APPEAL_COPY.title}
		</h2>
		{#if current && status !== 'none'}
			<Badge tone={status === 'waiting' ? 'queued' : status === 'lifted' ? 'success' : 'warning'}
				>{decisionLabel(current.decision)}</Badge
			>
		{/if}
	</div>

	{#if appeals === undefined}
		{#if loadFailed}
			<div class="flex flex-col items-start gap-2 text-sm" role="alert">
				<p>{APPEAL_COPY.loadFailed} Kamu juga bisa menulis ke {@render email()}.</p>
				<Button variant="secondary" size="sm" onclick={onRetry}>Coba lagi</Button>
			</div>
		{:else}
			<div class="skeleton h-10 w-full" role="status" aria-label="Memuat status banding"></div>
		{/if}
	{:else}
		{#if current && status !== 'none'}
			<div class="flex min-w-0 flex-col gap-2" data-testid="current-appeal">
				<p class="text-sm text-foreground">
					{status === 'waiting'
						? APPEAL_COPY.waiting
						: status === 'upheld'
							? APPEAL_COPY.upheld
							: `${APPEAL_COPY.lifted}. ${APPEAL_COPY.liftedNext}`}
				</p>
				{#if current.decision_message}
					<div class="border-l-2 border-border-strong pl-3" data-testid="appeal-answer">
						<p class="text-xs text-muted">Jawaban admin</p>
						{@render words(current.decision_message)}
					</div>
				{/if}
				{#if status === 'waiting' && current.message}
					<div class="border-l-2 border-border pl-3">
						<p class="text-xs text-muted">
							{current.appellant ? `Dikirim ${current.appellant.name}` : 'Pesan yang dikirim'}
						</p>
						{@render words(current.message)}
					</div>
				{/if}
				<p class="text-xs text-muted">
					{current.reference}{current.decided_at
						? `, dijawab ${formatShortDateTime(current.decided_at)}`
						: current.created_at
							? `, dikirim ${formatShortDateTime(current.created_at)}`
							: ''}
				</p>
			</div>
		{/if}

		{#if unsent}
			<div
				class="flex flex-col items-start gap-2 rounded-control border border-warning/30 bg-accent-soft p-3"
				data-testid="unsent-appeal"
			>
				<p role="alert" class="text-sm text-foreground">{APPEAL_COPY.overtaken}</p>
				{@render words(unsent)}
				<div class="flex flex-wrap gap-2">
					<Button
						variant="secondary"
						size="sm"
						onclick={() => copyWithToast(unsent, UNSENT_COPIED)}
					>
						<Copy size={16} aria-hidden="true" />
						Salin pesanku
					</Button>
					<Button variant="ghost" size="sm" onclick={settle}>Buang</Button>
				</div>
			</div>
		{:else if canAppeal && writing}
			<form class="flex flex-col gap-1.5" onsubmit={send} novalidate>
				<label for={`${uid}-message`} class="text-sm font-medium text-foreground"
					>{APPEAL_COPY.field}</label
				>
				<p id={`${uid}-hint`} class="text-xs text-foreground/70">{APPEAL_COPY.hint}</p>
				<textarea
					id={`${uid}-message`}
					bind:this={field}
					bind:value={message}
					rows="5"
					readonly={sending}
					aria-invalid={problem ? 'true' : undefined}
					aria-describedby={`${uid}-hint ${uid}-status`}
					class="control-input resize-y"></textarea>
				<p id={`${uid}-status`} class="flex justify-between gap-3 text-xs">
					<span class="text-error-base">{problem ?? ''}</span>
					<span class="shrink-0 {tooLong ? 'text-error-base' : 'text-muted'}"
						>{message.length}/{maxLength}</span
					>
				</p>
				{#if refusal}
					<p role="alert" class="text-sm text-error-dark">
						{refusal.message}{#if refusal.kind === 'gone'}&nbsp;{@render email()}{/if}
					</p>
				{/if}
				<div class="mt-1 flex flex-col-reverse gap-2 sm:flex-row">
					<Button variant="secondary" disabled={sending} onclick={settle}
						>{APPEAL_COPY.cancel}</Button
					>
					<Button type="submit" disabled={sending}>
						{sending ? APPEAL_COPY.sending : APPEAL_COPY.send}
					</Button>
				</div>
			</form>
		{:else if canAppeal}
			{#if status === 'none'}
				<p class="text-sm text-foreground">{APPEAL_COPY.invite}</p>
			{/if}
			<Button variant="secondary" class="self-start max-sm:w-full" onclick={start}>
				{status === 'upheld' ? APPEAL_COPY.again : APPEAL_COPY.start}
			</Button>
		{/if}

		{#if earlier.length > 0}
			<details class="text-sm" data-testid="earlier-appeals">
				<summary
					class="inline-flex min-h-6 cursor-pointer items-center font-medium text-primary-dark underline underline-offset-2"
					>{APPEAL_COPY.history(earlier.length)}</summary
				>
				<ul class="mt-3 flex flex-col gap-4">
					{#each earlier as appeal (appeal.id)}
						<li class="flex min-w-0 flex-col gap-1 border-l-2 border-border pl-3">
							<p class="font-medium">{appeal.reference}, {decisionLabel(appeal.decision)}</p>
							{#if appeal.message}{@render words(appeal.message)}{/if}
							{#if appeal.decision_message}
								<p class="text-xs text-muted">Jawaban admin</p>
								{@render words(appeal.decision_message)}
							{/if}
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}
</section>
