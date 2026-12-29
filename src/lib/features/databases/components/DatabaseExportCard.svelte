<script lang="ts">
	import { tick } from 'svelte';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import Warning from 'phosphor-svelte/lib/Warning';
	import { toast } from 'svelte-sonner';
	import { DATABASE_EXPORT_STATUS } from '$lib/api/resources/database-exports';
	import type { Database } from '$lib/api/resources/databases';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { DATABASE_CONTENTS_GUIDE_URL } from '$lib/config/project';
	import StepUpDialog from '$lib/features/two-factor/components/StepUpDialog.svelte';
	import { createStepUp, StepUpCancelledError } from '$lib/features/two-factor/step-up.svelte';
	import { formatBytes } from '$lib/utils/bytes';
	import {
		EXPORT_COPY as COPY,
		EXPORT_TITLE_ID,
		databaseExportView,
		exportActor,
		exportErrorMessage,
		exportLimitLines,
		isExportOpen,
		isExportsOff,
		linksClosed,
		shownRefusal
	} from '../exports';
	import {
		createDeleteDatabaseExportMutation,
		createDownloadDatabaseExportMutation,
		createRequestDatabaseExportMutation
	} from '../mutations';
	import { createDatabaseExportQuery } from '../queries';
	import { databaseHref } from '../routes';
	import CredentialRow from './CredentialRow.svelte';
	import DeleteExportDialog from './DeleteExportDialog.svelte';
	import RequestExportDialog from './RequestExportDialog.svelte';

	/** Mounted only where `showsDatabaseExport()` holds, so a viewer never asks for the status. */
	type Props = {
		database: Database;
		workspaceId: string;
		/** See `createDatabaseExportQuery()`. Nothing shows until the answer says that exports are on. */
		outsider?: boolean;
	};

	let { database, workspaceId, outsider = false }: Props = $props();

	const target = $derived({ workspaceId, databaseId: database.id });
	const exportQuery = createDatabaseExportQuery(
		() => workspaceId,
		() => database.id,
		() => ({ enabled: true, outsider })
	);
	const requestMutation = createRequestDatabaseExportMutation();
	const downloadMutation = createDownloadDatabaseExportMutation();
	const deleteMutation = createDeleteDatabaseExportMutation();
	/** Asking needs a recent confirmation, and a link one made after the export was asked for. */
	const stepUp = createStepUp();

	// Exports went off while the page was open: the section goes, as if it had been off all along.
	const off = $derived(isExportsOff(exportQuery.error));
	const status = $derived(exportQuery.data);
	const item = $derived(status?.export ?? null);
	const view = $derived(status && databaseExportView(status));
	const refusal = $derived(status ? shownRefusal(status) : null);
	const isOpen = $derived(item !== null && isExportOpen(item));
	const isReady = $derived(item?.status === DATABASE_EXPORT_STATUS.ready);

	let requestOpen = $state(false);
	let requestTrigger = $state<HTMLElement | null>(null);
	let requestError = $state<string | null>(null);
	const requesting = $derived(
		requestMutation.isPending || (requestOpen && stepUp.request !== null)
	);

	let deleteOpen = $state(false);
	/** What the open dialog asks about. Polling may replace the export underneath it. */
	let deleting = $state<{ exportId: string; stopping: boolean } | null>(null);
	let deleteTrigger = $state<HTMLElement | null>(null);
	let deleteError = $state<string | null>(null);

	let downloadButton = $state<HTMLElement | null>(null);
	/** Also while the confirmation is open, waiting to ask for the link again. */
	let downloading = $state(false);
	let downloadError = $state<string | null>(null);

	/** The button that opened a dialog, or the section's title once that button is gone or off. */
	function backTo(trigger: HTMLElement | null): HTMLElement | null {
		return trigger?.isConnected && !trigger.matches(':disabled')
			? trigger
			: document.getElementById(EXPORT_TITLE_ID);
	}

	function openRequest() {
		requestError = null;
		downloadError = null;
		requestOpen = true;
	}

	async function request() {
		requestError = null;
		try {
			await stepUp.run(() => requestMutation.mutateAsync(target));
			requestOpen = false;
		} catch (error) {
			if (error instanceof StepUpCancelledError) return;
			requestError = exportErrorMessage(error, COPY.requestFailed);
		}
	}

	async function download() {
		if (downloading || !item) return;
		const exportId = item.id;
		downloading = true;
		downloadError = null;
		try {
			// Answers nothing: the browser is already on its way to the file.
			await stepUp.run(() => downloadMutation.mutateAsync({ ...target, exportId }));
			toast.success(COPY.started);
		} catch (error) {
			if (error instanceof StepUpCancelledError) return;
			// The status was read again. Without a file, or with links closed, it already says why, and the
			// button is gone or off.
			if (isReady && status && !linksClosed(status)) {
				downloadError = exportErrorMessage(error, COPY.downloadFailed);
			} else {
				await tick();
				backTo(downloadButton)?.focus();
			}
		} finally {
			downloading = false;
		}
	}

	function openDelete() {
		if (!item) return;
		deleting = { exportId: item.id, stopping: isOpen };
		deleteError = null;
		downloadError = null;
		deleteOpen = true;
	}

	async function remove() {
		if (!deleting) return;
		if (item?.id !== deleting.exportId || isOpen !== deleting.stopping) {
			deleteError = COPY.changed;
			return;
		}
		deleteError = null;
		try {
			await deleteMutation.mutateAsync({ ...target, exportId: deleting.exportId });
			deleteOpen = false;
		} catch (error) {
			deleteError = exportErrorMessage(error, COPY.removeFailed);
		}
	}
</script>

{#snippet requestButton(label: string)}
	<Button
		variant="secondary"
		size="sm"
		bind:ref={requestTrigger}
		disabled={refusal !== null}
		aria-describedby={refusal ? 'database-export-refusal' : undefined}
		onclick={openRequest}
		data-testid="request-export"
	>
		{label}
	</Button>
{/snippet}

{#snippet deleteButton(label: string, variant: 'secondary' | 'ghost')}
	<Button
		{variant}
		size="sm"
		bind:ref={deleteTrigger}
		onclick={openDelete}
		data-testid="delete-export"
	>
		{label}
	</Button>
{/snippet}

{#if !off && (status || !outsider)}
	<section
		class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-6"
		aria-labelledby={EXPORT_TITLE_ID}
		data-testid="database-export"
	>
		<div class="flex min-w-0 flex-wrap items-start justify-between gap-3">
			<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<h2 id={EXPORT_TITLE_ID} tabindex="-1" class="scroll-mt-4 text-base text-foreground">
						{COPY.title}
					</h2>
					{#if view?.badge}
						<Badge tone={view.badge.tone}>{view.badge.label}</Badge>
					{/if}
				</div>
				<p class="text-sm text-muted">{COPY.lead}</p>
			</div>
			{#if status}
				{#if isReady && status.can_request}
					<!-- Not `disabled` while it works, or the confirmation could not give the focus back. -->
					<Button
						size="sm"
						bind:ref={downloadButton}
						disabled={linksClosed(status)}
						aria-disabled={downloading || undefined}
						aria-describedby={linksClosed(status) ? 'database-export-refusal' : undefined}
						onclick={download}
						data-testid="download-export"
					>
						<DownloadSimple size={16} aria-hidden="true" />
						{downloading ? COPY.preparing : COPY.download}
					</Button>
				{:else if isOpen && status.can_delete}
					{@render deleteButton(COPY.stop, 'secondary')}
				{:else if !isOpen && status.can_request}
					{@render requestButton(COPY.request)}
				{/if}
			{/if}
		</div>

		<!-- Polite, so a finished or failed export is heard without moving focus. -->
		<div aria-live="polite" data-testid="database-export-status">
			{#if view?.failed}
				<p
					class="flex items-start gap-2 rounded-control border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-foreground"
				>
					<Warning size={18} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
					{view.text}
				</p>
			{:else if view}
				<p class="text-sm text-foreground">{view.text}</p>
			{/if}
		</div>

		{#if !status && exportQuery.isPending}
			<div class="skeleton h-6 w-full" role="status" aria-label={COPY.loading}></div>
		{:else if !status}
			<div class="flex flex-wrap items-center gap-3">
				<p role="alert" class="text-sm text-error-dark">{COPY.loadFailed}</p>
				<Button variant="secondary" size="sm" onclick={() => exportQuery.refetch()}>
					{COPY.retry}
				</Button>
			</div>
		{:else}
			{#if item}
				<dl class="grid gap-4 sm:grid-cols-3" data-testid="database-export-facts">
					{#if isReady && item.size_bytes !== null}
						<div class="flex min-w-0 flex-col gap-1">
							<dt class="text-xs text-muted">{COPY.size}</dt>
							<dd class="text-sm text-foreground tabular-nums">{formatBytes(item.size_bytes)}</dd>
						</div>
					{/if}
					<div class="flex min-w-0 flex-col gap-1">
						<dt class="text-xs text-muted">{COPY.requested}</dt>
						<dd class="text-sm wrap-anywhere text-foreground">
							{exportActor(item.requested_by, item.created_at)}
						</dd>
					</div>
					{#if isReady || item.last_link}
						<div class="flex min-w-0 flex-col gap-1">
							<dt class="text-xs text-muted">{COPY.lastLink}</dt>
							<dd class="text-sm wrap-anywhere text-foreground">
								{item.last_link ? exportActor(item.last_link.by, item.last_link.at) : COPY.noLink}
							</dd>
						</div>
					{/if}
				</dl>
			{/if}

			{#if downloadError}
				<p role="alert" class="text-sm text-error-dark">{downloadError}</p>
			{/if}

			{#if isReady && (status.can_request || status.can_delete)}
				<div class="flex flex-wrap gap-2">
					{#if status.can_request}
						{@render requestButton(COPY.requestAgain)}
					{/if}
					{#if status.can_delete}
						{@render deleteButton(COPY.remove, status.can_request ? 'ghost' : 'secondary')}
					{/if}
				</div>
			{/if}

			{#if !status.can_request}
				<p class="text-sm text-muted" data-testid="export-owner-only">{COPY.ownerOnly}</p>
			{:else if refusal}
				<p
					id="database-export-refusal"
					class="text-sm text-foreground"
					data-testid="database-export-refusal"
				>
					{refusal}
				</p>
			{/if}

			<!-- What few people need stays folded; an opened one takes its own line. -->
			<div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 [&>details[open]]:basis-full">
				<LearnMore label={COPY.limits} topic={COPY.limitsTopic} testid="database-export-limits">
					{#each exportLimitLines(status.limits) as line (line)}
						<p>{line}</p>
					{/each}
				</LearnMore>
				{#if item?.sha256}
					<LearnMore label={COPY.restore} topic={COPY.restore} testid="database-export-restore">
						<dl><CredentialRow label={COPY.checksum} value={item.sha256} /></dl>
						<p>{COPY.checksumHint}</p>
						<p class="flex flex-col gap-1">
							<span>{COPY.restoreHint}</span>
							<code
								class="rounded-control bg-background-soft px-2 py-1 font-mono text-xs wrap-anywhere text-foreground"
								>{COPY.restoreCommand}</code
							>
						</p>
					</LearnMore>
				{/if}
				<Button variant="link" externalHref={DATABASE_CONTENTS_GUIDE_URL}>
					{COPY.guide}<span class="sr-only">&nbsp;(buka di tab baru)</span>
				</Button>
			</div>
		{/if}
	</section>

	{#if status}
		<RequestExportDialog
			bind:open={requestOpen}
			replacesOwn={isReady}
			lifetimeHours={status.limits.lifetime_hours}
			loading={requesting}
			error={requestError}
			returnFocus={() => backTo(requestTrigger)}
			onConfirm={request}
		/>
		<DeleteExportDialog
			bind:open={deleteOpen}
			stopping={deleting?.stopping ?? false}
			loading={deleteMutation.isPending}
			error={deleteError}
			returnFocus={() => backTo(deleteTrigger)}
			onConfirm={remove}
		/>
	{/if}
	<StepUpDialog
		controller={stepUp}
		returnTo={databaseHref(workspaceId, database.id)}
		returnFocus={() => (requestOpen ? null : backTo(downloadButton))}
	/>
{/if}
