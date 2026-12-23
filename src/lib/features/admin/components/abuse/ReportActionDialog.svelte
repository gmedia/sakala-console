<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Badge, { type BadgeTone } from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { getFieldError } from '$lib/api/errors';
	import type { AbuseReport, OwnerSuspension } from '$lib/api/resources/admin/abuse-reports';
	import { describeAbuseProblem, isSuspended } from '../../abuse';
	import {
		actionRequest,
		describeAction,
		isSafeToRepeat,
		type ReportAction
	} from '../../abuse-actions';
	import { createRequestKey } from '../../idempotency';
	import { createAbuseReportMutation, createSuspendOwnerProjectsMutation } from '../../mutations';
	import ReasonDialog from '../ReasonDialog.svelte';
	import ReportPicker from './ReportPicker.svelte';
	import type { PickerItem } from './SearchPicker.svelte';

	type Props = {
		report: AbuseReport;
		/** Reads the report again, after the API said the page was out of date. */
		onReload: () => void;
	};

	let { report, onReload }: Props = $props();

	const mutation = createAbuseReportMutation();
	const ownerMutation = createSuspendOwnerProjectsMutation();

	let action = $state.raw<ReportAction | null>(null);
	/** The report the action was opened on, so nothing that arrives later changes the target. */
	let reportId = '';
	let requestKey = createRequestKey();
	let error = $state.raw<unknown>(null);
	let original = $state.raw<PickerItem | null>(null);
	let results = $state.raw<OwnerSuspension[] | null>(null);
	let retrying = $state(false);
	/** What the owner's projects were suspended with, for trying the failed ones again. */
	let lastReason = '';

	export function open(next: ReportAction) {
		reportId = report.id;
		requestKey = createRequestKey();
		error = null;
		original = null;
		results = null;
		action = next;
	}

	function close() {
		action = null;
	}

	const view = $derived(action ? describeAction(action) : null);
	const problem = $derived(
		error && action ? describeAbuseProblem(error, { safeToRepeat: isSafeToRepeat(action) }) : null
	);
	const duplicateError = $derived(getFieldError(error, 'duplicate_of') ?? null);
	const isStale = $derived(problem?.kind === 'stale' && !results);
	// Each refusal is said once: in the stale notice, on the field it is about, or under the form.
	const saidElsewhere = $derived(isStale || duplicateError !== null);
	const onTextField = $derived(
		problem?.kind === 'text' || Boolean(view && getFieldError(error, view.text.name))
	);

	const OUTCOMES: Record<string, { label: string; tone: BadgeTone }> = {
		suspended: { label: 'Ditangguhkan', tone: 'success' },
		already_suspended: { label: 'Sudah ditangguhkan', tone: 'muted' },
		failed: { label: 'Gagal', tone: 'error' }
	};
	const failed = $derived(results?.filter((item) => item.outcome === 'failed') ?? []);

	async function suspendOwner(owner: { id: number }, reason: string) {
		const body = { user_id: owner.id, reason };
		results = await ownerMutation.mutateAsync({
			id: reportId,
			...body,
			idempotencyKey: requestKey(body)
		});
	}

	async function confirm(text: string) {
		const current = action;
		if (!current) return;
		error = null;
		try {
			if (current.kind === 'suspend-owner') {
				lastReason = text;
				await suspendOwner(current.owner, text);
				return;
			}
			await mutation.mutateAsync({
				id: reportId,
				...actionRequest(current, text, { key: requestKey, duplicateOf: original?.id ?? null })
			});
			toast.success(describeAction(current).done);
			close();
		} catch (caught) {
			error = caught;
		}
	}

	async function retryFailed() {
		if (retrying || action?.kind !== 'suspend-owner') return;
		retrying = true;
		error = null;
		try {
			await suspendOwner(action.owner, lastReason);
		} catch (caught) {
			error = caught;
		} finally {
			retrying = false;
		}
	}

	function reload() {
		close();
		onReload();
	}
</script>

{#snippet stale()}
	<div class="flex flex-col items-start gap-3" data-testid="report-action-stale">
		<p role="alert" class="text-sm text-error-dark">{problem?.message}</p>
		<Button variant="secondary" onclick={reload}>Muat ulang laporan</Button>
	</div>
{/snippet}

{#snippet outcome()}
	{#if action?.kind === 'suspend-owner' && results}
		<div class="flex flex-col gap-3" data-testid="owner-suspension-results">
			<p role="status" class="text-sm font-medium text-foreground">
				{failed.length
					? `${failed.length} dari ${results.length} proyek belum ditangguhkan.`
					: 'Semua proyeknya sudah ditangguhkan.'}
			</p>
			<ul class="divide-y divide-border rounded-control border border-border">
				{#each results as item (item.project_id)}
					{@const state = OUTCOMES[item.outcome] ?? { label: item.outcome, tone: 'neutral' }}
					<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
						<span class="min-w-0 wrap-anywhere">{item.slug}</span>
						<Badge tone={state.tone}>{state.label}</Badge>
					</li>
				{/each}
			</ul>
			{#if failed.length}
				<Button variant="danger" disabled={retrying} onclick={retryFailed}>
					{retrying ? 'Mencoba lagi...' : 'Coba lagi yang gagal'}
				</Button>
			{/if}
		</div>
	{/if}
{/snippet}

{#if action && view}
	<ReasonDialog
		open={true}
		id={`report-${action.kind}`}
		title={results ? 'Hasil penangguhan' : view.title}
		subject={view.subject}
		consequence={results
			? 'Laporan ini masih terbuka. Selesaikan setelah semuanya beres.'
			: view.consequence}
		confirmLabel={view.confirmLabel}
		variant={view.destructive ? 'destructive' : 'default'}
		reasonHint={view.hint}
		text={view.text}
		readFirst={view.destructive || action.kind === 'duplicate'}
		error={saidElsewhere ? null : error}
		textError={problem?.kind === 'text' ? problem.message : null}
		errorText={problem && !saidElsewhere && !onTextField ? problem.message : null}
		fieldsProblem={action.kind === 'duplicate' && !original ? 'Pilih laporan aslinya.' : null}
		unavailable={results ? outcome : isStale ? stale : undefined}
		onConfirm={confirm}
		onCancel={close}
	>
		{#snippet fields({ showErrors })}
			{#if action?.kind === 'duplicate'}
				<ReportPicker
					id="report-original"
					legend="Laporan asli"
					{report}
					selected={original}
					onSelect={(item) => (original = item)}
					error={duplicateError ?? (showErrors && !original ? 'Pilih satu laporan.' : null)}
				/>
			{:else if action?.kind === 'suspend-owner'}
				<div class="flex flex-col gap-2">
					<p class="text-sm font-medium text-foreground">Proyek yang ikut</p>
					<ul
						class="max-h-48 divide-y divide-border overflow-y-auto rounded-control border border-border"
					>
						{#each action.owner.projects as project (project.id)}
							<li class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
								<span class="min-w-0 text-sm">
									<span class="block wrap-anywhere">{project.name}</span>
									<span class="block text-xs wrap-anywhere text-muted"
										>{project.workspace?.type === 'team' ? 'Tim ' : ''}{project.workspace?.name ??
											''}</span
									>
								</span>
								{#if isSuspended(project)}
									<Badge tone="muted">Sudah ditangguhkan</Badge>
								{/if}
							</li>
						{/each}
					</ul>
					{#if action.owner.projects.some((project) => project.workspace?.type === 'team')}
						<p class="text-xs text-foreground/70">
							Proyek tim ikut ditangguhkan, juga kalau timnya punya owner lain.
						</p>
					{/if}
				</div>
			{/if}
		{/snippet}
	</ReasonDialog>
{/if}
