<script lang="ts">
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { getErrorMessage } from '$lib/api/errors';
	import type { ApiToken, IssuedApiToken } from '$lib/api/resources/api-tokens';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { settingsHref } from '$lib/features/settings/tabs';
	import StepUpDialog from '$lib/features/two-factor/components/StepUpDialog.svelte';
	import { createStepUp, StepUpCancelledError } from '$lib/features/two-factor/step-up.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import { createWorkspacesQuery } from '$lib/features/workspaces/queries';
	import {
		resolveActiveWorkspace,
		workspaceSelection
	} from '$lib/features/workspaces/selection.svelte';
	import { API_TOKEN_COPY as COPY } from '../copy';
	import { apiTokenSettings, tokenWorkspaceName } from '../presentation';
	import {
		createApiTokensQuery,
		createRegenerateApiTokenMutation,
		createRevokeApiTokenMutation
	} from '../queries';
	import ApiTokenRow from './ApiTokenRow.svelte';
	import CreateApiTokenForm from './CreateApiTokenForm.svelte';
	import NewTokenPanel from './NewTokenPanel.svelte';

	/** How often "2 jam yang lalu" and "Berakhir 3 hari lagi" move without a reload. */
	const CLOCK_TICK_MS = 60_000;
	const TITLE_ID = 'api-tokens-title';

	const limits = createPilotLimitsQuery();
	const settings = $derived(apiTokenSettings(limits.data));
	const tokens = createApiTokensQuery(() => settings !== null);
	const workspacesQuery = createWorkspacesQuery();
	const currentUser = useCurrentUser();

	/**
	 * The one place a plaintext token lives: this component's state, from the API's answer until
	 * "Sudah kusimpan" or until the tab closes. Never a query, a store, or storage.
	 */
	type Shown = { id: ApiToken['id']; name: string; token: string; at: number };
	let shown = $state<Shown | null>(null);
	let formOpen = $state(false);
	let now = $state(Date.now());

	type Pending = { kind: 'revoke' | 'regenerate'; token: ApiToken; trigger: HTMLElement | null };
	let pending = $state<Pending | null>(null);
	let dialogOpen = $state(false);
	let dialogError = $state('');
	/** Whether the dialog closed because its action went through, which decides where focus goes. */
	let dialogDone = false;

	function reveal(issued: IssuedApiToken) {
		shown = {
			id: issued.token.id,
			name: issued.token.name,
			token: issued.plain_text_token,
			at: Date.now()
		};
		formOpen = false;
	}

	const regenerateMutation = createRegenerateApiTokenMutation(reveal);
	const revokeMutation = createRevokeApiTokenMutation();
	/** With two-factor on, a new plaintext needs a recent login or confirmation. */
	const stepUp = createStepUp();

	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), CLOCK_TICK_MS);
		return () => clearInterval(timer);
	});

	// A token revoked while its plaintext is still on screen (here, or with "Cabut semua token")
	// takes the panel with it; only a list read after the reveal can say so.
	$effect(() => {
		const list = tokens.data;
		if (!shown || !list || tokens.dataUpdatedAt <= shown.at) return;
		if (!list.data.some((token) => token.id === shown?.id)) shown = null;
	});

	const list = $derived(tokens.data?.data ?? []);
	const meta = $derived(tokens.data?.meta);
	const atLimit = $derived(meta ? meta.unexpired_count >= meta.limit : false);
	const workspaces = $derived(workspacesQuery.data ?? []);
	const initialWorkspaceId = $derived(
		resolveActiveWorkspace(workspaces, workspaceSelection.get(currentUser.data?.id))?.id ?? null
	);
	/** Also while the step-up is open above it, waiting to run the action again. */
	const dialogBusy = $derived(
		regenerateMutation.isPending || revokeMutation.isPending || stepUp.request !== null
	);

	async function focus(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function openForm() {
		formOpen = true;
	}

	function closeForm() {
		formOpen = false;
		void focus(TITLE_ID);
	}

	function done() {
		const id = shown?.id;
		shown = null;
		void focus(
			id !== undefined && list.some((token) => token.id === id) ? `api-token-${id}` : TITLE_ID
		);
	}

	function ask(kind: Pending['kind'], token: ApiToken, trigger: HTMLElement | null) {
		pending = { kind, token, trigger };
		dialogDone = false;
		dialogError = '';
		dialogOpen = true;
	}

	async function confirm() {
		if (!pending || dialogBusy) return;
		const { kind, token } = pending;
		dialogError = '';
		try {
			if (kind === 'regenerate') {
				await stepUp.run(() => regenerateMutation.mutateAsync(token.id));
				dialogDone = true;
				dialogOpen = false;
			} else {
				await revokeMutation.mutateAsync(token.id);
				if (shown?.id === token.id) shown = null;
				dialogDone = true;
				dialogOpen = false;
				toast.success(COPY.revoked(token.name));
			}
		} catch (error) {
			if (error instanceof StepUpCancelledError) return;
			dialogError = getErrorMessage(
				error,
				kind === 'regenerate' ? COPY.regenerateFailed : COPY.revokeFailed
			);
		}
	}

	/**
	 * Cancelled: back to the button that opened the dialog. Regenerated: the new token's panel.
	 * Revoked: the row is gone, so the tab's title.
	 */
	function returnFocus(): HTMLElement | null {
		if (!dialogDone) return pending?.trigger ?? null;
		if (pending?.kind === 'regenerate' && shown) {
			return document.getElementById('new-api-token-title');
		}
		return document.getElementById(TITLE_ID);
	}
</script>

<div class="flex flex-col gap-4" data-testid="api-tokens-tab">
	<section aria-labelledby={TITLE_ID} class="surface-card flex flex-col gap-3 p-4 sm:p-6">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex min-w-0 flex-wrap items-center gap-2">
				<h2
					id={TITLE_ID}
					tabindex="-1"
					class="font-sans text-base font-semibold text-foreground focus:outline-none"
				>
					{COPY.title}
				</h2>
				{#if meta && list.length > 0}
					<Badge tone={atLimit ? 'warning' : 'neutral'}>
						{COPY.activeCount(meta.unexpired_count, meta.limit)}
					</Badge>
				{/if}
			</div>
			<!-- Not beside a new token: a second one would replace a plaintext nobody saved yet. -->
			{#if tokens.isSuccess && list.length > 0 && !formOpen && !shown}
				<Button
					disabled={atLimit}
					aria-describedby={atLimit ? 'api-tokens-at-limit' : undefined}
					onclick={openForm}
				>
					{COPY.create}
				</Button>
			{/if}
		</div>
		<p class="text-sm text-muted">{COPY.intro}</p>

		{#if settings === null || tokens.isPending}
			<div class="flex flex-col gap-2" role="status" aria-label={COPY.loading}>
				<div class="skeleton h-5 w-2/3"></div>
				<div class="skeleton h-10 w-full"></div>
			</div>
		{:else if tokens.isError}
			<div class="flex flex-wrap items-center gap-3" role="alert">
				<p class="text-sm text-error-dark">
					{getErrorMessage(tokens.error, COPY.loadFailed)}
				</p>
				<Button size="sm" variant="secondary" onclick={() => tokens.refetch()}>{COPY.retry}</Button>
			</div>
		{:else if atLimit}
			<p id="api-tokens-at-limit" class="text-sm text-foreground" data-testid="api-tokens-at-limit">
				{COPY.atLimit(meta?.limit ?? 0)}
			</p>
		{:else if list.length === 0 && !formOpen && !shown}
			<div class="flex flex-col items-start gap-3" data-testid="api-tokens-empty">
				<p class="text-sm text-foreground">{COPY.emptyBody}</p>
				<Button onclick={openForm}>{COPY.create}</Button>
			</div>
		{/if}
	</section>

	{#if shown}
		<NewTokenPanel name={shown.name} token={shown.token} onDone={done} />
	{/if}

	{#if formOpen && settings}
		{#if workspacesQuery.isPending}
			<div class="surface-card p-4 sm:p-6" role="status" aria-label={COPY.loading}>
				<div class="skeleton h-40 w-full"></div>
			</div>
		{:else if workspaces.length === 0}
			<!-- Not `isError`: a failed refetch keeps its data, and the form with it. -->
			<div class="surface-card flex flex-wrap items-center gap-3 p-4 sm:p-6" role="alert">
				<p class="text-sm text-error-dark">{COPY.workspacesFailed}</p>
				<Button size="sm" variant="secondary" onclick={() => workspacesQuery.refetch()}>
					{COPY.retry}
				</Button>
				<Button size="sm" variant="ghost" onclick={closeForm}>{COPY.cancel}</Button>
			</div>
		{:else}
			<CreateApiTokenForm
				{settings}
				{workspaces}
				{initialWorkspaceId}
				{reveal}
				{stepUp}
				onCancel={closeForm}
			/>
		{/if}
	{/if}

	{#if list.length > 0}
		<section
			aria-labelledby="api-tokens-list-title"
			class="surface-card flex flex-col gap-4 p-4 sm:p-6"
		>
			<h2 id="api-tokens-list-title" class="font-sans text-base font-semibold text-foreground">
				{COPY.listTitle}
			</h2>
			<ul class="flex flex-col divide-y divide-border" data-testid="api-token-list">
				{#each list as token (token.id)}
					<ApiTokenRow
						{token}
						{settings}
						{now}
						busyWithId={shown
							? 'new-api-token-title'
							: formOpen
								? 'api-token-form-title'
								: undefined}
						workspaceName={tokenWorkspaceName(token, workspaces)}
						onRegenerate={(item, trigger) => ask('regenerate', item, trigger)}
						onRevoke={(item, trigger) => ask('revoke', item, trigger)}
					/>
				{/each}
			</ul>
		</section>
	{/if}
</div>

{#if pending}
	<Dialog
		bind:open={dialogOpen}
		title={pending.kind === 'revoke'
			? COPY.revokeTitle(pending.token.name)
			: COPY.regenerateTitle(pending.token.name)}
		description={pending.kind === 'revoke' ? COPY.revokeBody : COPY.regenerateBody}
		confirmLabel={pending.kind === 'revoke' ? COPY.revokeConfirm : COPY.regenerateConfirm}
		cancelLabel={COPY.cancel}
		variant={pending.kind === 'revoke' ? 'destructive' : 'default'}
		initialFocus="cancel"
		loading={dialogBusy}
		{returnFocus}
		onConfirm={confirm}
	>
		{#if dialogError}
			<p role="alert" class="text-sm text-error-dark">{dialogError}</p>
		{/if}
	</Dialog>
{/if}

<StepUpDialog controller={stepUp} returnTo={settingsHref('api-tokens')} />
