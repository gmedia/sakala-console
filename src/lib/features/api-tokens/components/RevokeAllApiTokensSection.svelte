<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { getErrorMessage } from '$lib/api/errors';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { API_TOKEN_COPY as COPY } from '../copy';
	import { createApiTokensQuery, createRevokeAllApiTokensMutation } from '../queries';

	/**
	 * "Cabut semua token": the Token API tab's danger zone, one row last on the tab
	 * (docs/UI_GUIDELINES.md). Shown only while the account has a token; it reads the tab's list.
	 */
	const tokens = createApiTokensQuery(() => true);
	const revokeAll = createRevokeAllApiTokensMutation();

	const count = $derived(tokens.data?.data.length ?? 0);
	let open = $state(false);
	let error = $state('');
	let trigger = $state<HTMLElement | null>(null);

	async function confirm() {
		if (revokeAll.isPending) return;
		error = '';
		try {
			await revokeAll.mutateAsync();
			open = false;
			toast.success(COPY.revokedAll);
		} catch (caught) {
			error = getErrorMessage(caught, COPY.revokeAllFailed);
		}
	}
</script>

{#if count > 0}
	<section
		class="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-card border border-error/30 bg-surface p-4 sm:p-5"
		aria-labelledby="api-tokens-revoke-all-title"
		data-testid="api-tokens-danger-zone"
	>
		<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
			<h2 id="api-tokens-revoke-all-title" class="text-base text-error-dark">
				{COPY.revokeAllTitle}
			</h2>
			<p class="text-sm text-foreground">{COPY.passwordNote}</p>
		</div>
		<Button
			variant="danger"
			size="sm"
			bind:ref={trigger}
			onclick={() => {
				error = '';
				open = true;
			}}
		>
			{COPY.revokeAll}
		</Button>
	</section>
{/if}

<Dialog
	bind:open
	title={COPY.revokeAllDialogTitle}
	description={COPY.revokeAllBody(count)}
	confirmLabel={COPY.revokeAll}
	cancelLabel={COPY.cancel}
	variant="destructive"
	loading={revokeAll.isPending}
	returnFocus={() => document.getElementById('api-tokens-title') ?? trigger}
	onConfirm={confirm}
>
	{#if error}
		<p role="alert" class="text-sm text-error-dark">{error}</p>
	{/if}
</Dialog>
