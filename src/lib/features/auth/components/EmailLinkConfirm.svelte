<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { emailLinkFailure } from '../email-link-confirm';
	import AuthStatusScreen from './AuthStatusScreen.svelte';

	type Props = {
		title: string;
		description: string;
		confirmLabel: string;
		pendingLabel: string;
		/** Read before the button and announced with it, on every state that has the button. */
		notice: Snippet;
		/** Sends the link. The caller decides where a success leads. */
		confirm: () => Promise<void>;
		/** The link cannot be used any more. */
		onInvalid: () => Promise<void>;
	};

	let { title, description, confirmLabel, pendingLabel, notice, confirm, onInvalid }: Props =
		$props();

	// Mail scanners open every link, so opening this page changes nothing: only `press` sends.
	let pending = $state(false);
	let failure = $state<{ title: string; description: string } | null>(null);

	async function press() {
		if (pending) return;
		pending = true;
		try {
			await confirm();
		} catch (error) {
			const result = emailLinkFailure(error);
			if (result.kind === 'invalid') await onInvalid();
			else failure = result;
		} finally {
			pending = false;
		}
	}

	const noticeId = $props.id();
</script>

<AuthStatusScreen
	tone={failure ? 'error' : 'unknown'}
	title={failure?.title ?? title}
	description={failure?.description ?? description}
	focusHeading={failure !== null && !pending}
>
	<div id={noticeId}>{@render notice()}</div>
	<Button
		size="lg"
		class="w-full"
		onclick={press}
		disabled={pending}
		aria-busy={pending}
		aria-describedby={noticeId}
	>
		{pending ? pendingLabel : failure ? 'Coba lagi' : confirmLabel}
	</Button>
</AuthStatusScreen>
