<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { ApiError, getErrorMessage, WAITING_PUSH_GONE } from '$lib/api/errors';
	import { WaitingIcon } from '$lib/components/icons';
	import Button from '$lib/components/ui/Button.svelte';
	import { formatShortDateTime } from '$lib/utils/date';
	import { createCancelWaitingPushMutation } from '../../mutations';
	import type { WaitingPush } from '../../type';
	import { summarizeWaitingPush, WAITING_PUSH_COPY, waitingPushReason } from '../../waiting-push';

	type Props = {
		projectId: string;
		push: WaitingPush;
		/** Who may cancel a deployment: owners and members. */
		canCancel: boolean;
	};

	let { projectId, push, canCancel }: Props = $props();

	const summary = $derived(summarizeWaitingPush(push));
	const cancelPush = createCancelWaitingPushMutation();
	let errorMessage = $state('');

	let notice = $state<HTMLElement>();

	/**
	 * The button goes with this notice; the keyboard goes on from the page, not from the top.
	 * Whoever moved on to something else while the answer was on its way stays there.
	 */
	function keepFocus() {
		const focused = document.activeElement;
		if (focused && focused !== document.body && !notice?.contains(focused)) return;
		document.getElementById('main-content')?.focus();
	}

	// Awaited, not mutate() callbacks: the answer removes this notice, and callbacks of an unmounted
	// component never run.
	async function cancel() {
		if (cancelPush.isPending) return;
		errorMessage = '';
		const { sha } = summary;
		try {
			await cancelPush.mutateAsync({ projectId, deliveryId: push.delivery_id });
			toast.success(WAITING_PUSH_COPY.cancelled(sha));
			keepFocus();
		} catch (error) {
			// The project is read again, so this notice goes or shows the newer push.
			if (error instanceof ApiError && error.code === WAITING_PUSH_GONE) {
				toast.info(WAITING_PUSH_COPY.gone);
				keepFocus();
				return;
			}
			errorMessage = getErrorMessage(error, WAITING_PUSH_COPY.cancelFailed);
		}
	}
</script>

<!-- Calm on purpose: this resolves by itself. The only thing to do is to change one's mind. -->
<section
	bind:this={notice}
	aria-labelledby="waiting-push-title"
	class="flex flex-col gap-3 rounded-control border border-info/20 bg-info/10 px-4 py-3 md:flex-row md:items-center md:justify-between"
	data-testid="waiting-push-notice"
>
	<div class="flex min-w-0 items-start gap-2">
		<WaitingIcon size={20} weight="bold" class="mt-0.5 shrink-0 text-info" aria-hidden="true" />
		<div class="min-w-0 space-y-1 text-sm text-foreground">
			<h2 id="waiting-push-title" class="font-sans text-sm font-semibold text-foreground">
				{WAITING_PUSH_COPY.title}
			</h2>
			<p class="wrap-anywhere" data-testid="waiting-push-commit">
				<span class="font-mono">{summary.sha}</span>
				{#if summary.message}<bdi>{summary.message}</bdi>{/if}
			</p>
			<p>{waitingPushReason(push.waiting_for)}</p>
			<p class="wrap-anywhere">
				{#if summary.by}<bdi>{summary.by}</bdi>.{/if}
				<time datetime={push.waiting_since}
					>{WAITING_PUSH_COPY.since(formatShortDateTime(push.waiting_since))}</time
				>.
			</p>
			{#if errorMessage}
				<p role="alert" class="text-error-dark">{errorMessage}</p>
			{/if}
		</div>
	</div>

	{#if canCancel}
		<Button
			variant="secondary"
			size="sm"
			class="shrink-0 whitespace-nowrap max-md:w-full"
			onclick={cancel}
			disabled={cancelPush.isPending}
			aria-busy={cancelPush.isPending}
		>
			{cancelPush.isPending ? WAITING_PUSH_COPY.cancelling : WAITING_PUSH_COPY.cancel}
		</Button>
	{/if}
</section>
