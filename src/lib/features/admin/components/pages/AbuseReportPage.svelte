<script lang="ts">
	// The links with a query string are resolve() output, which the rule cannot follow.

	import { resolve } from '$app/paths';
	import Copy from 'phosphor-svelte/lib/Copy';
	import { toast } from 'svelte-sonner';
	import { ApiError } from '$lib/api/errors';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { AbuseReportIcon, ReloadIcon } from '$lib/components/icons';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelCard from '$lib/components/panel/PanelCard.svelte';
	import PanelHelp from '$lib/components/panel/PanelHelp.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { customDomainsEnabled } from '$lib/features/domains/presentation';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import { copyWithToast } from '$lib/utils/clipboard';
	import {
		ABUSE_COPY,
		abuseCategoryLabel,
		abuseReportsEnabled,
		abuseSourceLabel,
		describeAbuseProblem,
		isDetectorReport,
		isOpenReport,
		isSuspended,
		ownerProjectsToSuspend,
		reportTitle,
		workspaceName
	} from '../../abuse';
	import type { ReportAction } from '../../abuse-actions';
	import { formatNumber, formatWibDateTime } from '../../format';
	import { createAbuseReportMutation } from '../../mutations';
	import { ADMIN_PANEL_COPY, deriveAbuseReportSteps } from '../../panel';
	import { createAbuseReportQuery } from '../../queries';
	import AdminError from '../AdminError.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AppealReview from '../abuse/AppealReview.svelte';
	import DetectorEvidence from '../abuse/DetectorEvidence.svelte';
	import ReportActionDialog from '../abuse/ReportActionDialog.svelte';
	import ReportBadges from '../abuse/ReportBadges.svelte';
	import ReportOwners from '../abuse/ReportOwners.svelte';
	import ReportResources from '../abuse/ReportResources.svelte';
	import ReportTimeline from '../abuse/ReportTimeline.svelte';
	import ReportedAddress from '../abuse/ReportedAddress.svelte';
	import ReportedText from '../abuse/ReportedText.svelte';
	import TriageDialog from '../abuse/TriageDialog.svelte';

	let { id }: { id: string } = $props();

	const limitsQuery = createPilotLimitsQuery();
	const enabled = $derived(abuseReportsEnabled(limitsQuery.data));
	const query = createAbuseReportQuery(
		() => id,
		() => enabled
	);
	const currentUser = useCurrentUser();
	const mutation = createAbuseReportMutation();

	const detail = $derived(query.data);
	const report = $derived(detail?.report);
	const open = $derived(report ? isOpenReport(report) : false);
	const appeal = $derived(detail?.appeal ?? null);
	const mine = $derived(
		report?.assigned_to != null && report.assigned_to.id === currentUser.data?.id
	);
	const detector = $derived(report ? isDetectorReport(report) : false);
	const hasReporter = $derived(
		Boolean(report?.has_reporter_contact || detail?.reporter.name || detail?.reporter.email)
	);

	let actions = $state<ReturnType<typeof ReportActionDialog> | null>(null);
	let triage = $state<ReturnType<typeof TriageDialog> | null>(null);
	let taking = $state(false);
	let takeProblem = $state('');

	const act = (action: ReportAction) => actions?.open(action);
	const reload = () => void query.refetch();

	async function take() {
		if (taking || !report) return;
		taking = true;
		takeProblem = '';
		try {
			await mutation.mutateAsync({ id: report.id, action: 'triage' });
			toast.success('Laporan ini sekarang kamu tangani.');
		} catch (error) {
			takeProblem = describeAbuseProblem(error, { safeToRepeat: true }).message;
		} finally {
			taking = false;
		}
	}

	const EMAIL_COPIED = {
		success: 'Email disalin.',
		failure: 'Browser menolak akses clipboard. Salin email-nya secara manual.'
	};
</script>

<!-- The heading, the tab title, and the URL carry the report number only: never the reported address
     or who reported it, which would land in the browser's history. -->
<AdminPageHeader
	title={report ? reportTitle(report) : 'Laporan'}
	crumbs={[
		{ label: ABUSE_COPY.title, href: resolve('/admin/abuse') },
		{ label: report?.reference ?? '...' }
	]}
>
	<!-- Beside the badges, so it does not take a row of its own above what an admin came to see. -->
	{#if enabled}
		<div class="flex items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-2">
				{#if report}
					<Badge tone="neutral">{abuseCategoryLabel(report.category)}</Badge>
					<ReportBadges {report} decision={appeal?.decision} />
				{/if}
			</div>
			<Button
				variant="ghost"
				size="icon"
				disabled={query.isFetching}
				onclick={reload}
				aria-label="Muat ulang laporan"
			>
				<ReloadIcon size={18} aria-hidden="true" />
			</Button>
		</div>
	{/if}
</AdminPageHeader>

{#if limitsQuery.isPending}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else if limitsQuery.isError && !limitsQuery.data}
	<AdminError error={limitsQuery.error} what="laporan" onRetry={() => limitsQuery.refetch()} />
{:else if !enabled}
	<EmptyState icon={AbuseReportIcon} title={ABUSE_COPY.off} description={ABUSE_COPY.offText} />
{:else if query.isError && !detail}
	<AdminError error={query.error} what="laporan" onRetry={reload} />
{:else if !detail || !report}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else}
	{#snippet panel()}
		<PanelCard title="Ringkasan">
			<dl class="flex flex-col gap-2 text-sm">
				{#each [{ label: 'Sumber', value: abuseSourceLabel(report.source) }, { label: 'Masuk', value: formatWibDateTime(report.created_at) }, ...(report.occurrences > 1 ? [{ label: 'Terulang', value: `${formatNumber(report.occurrences)} kali, terakhir ${formatWibDateTime(report.last_seen_at)}` }] : []), { label: 'Penanggung jawab', value: report.assigned_to?.name ?? 'Belum ada' }] as item (item.label)}
					<div>
						<dt class="text-xs text-muted">{item.label}</dt>
						<dd class="wrap-anywhere text-foreground">{item.value}</dd>
					</div>
				{/each}
			</dl>
		</PanelCard>
		<PanelNextSteps steps={deriveAbuseReportSteps(report)} />
		<PanelHelp>
			<LearnMore topic="tindakan laporan" label="Pilih tindakan">
				<p>
					Tangguhkan proyek kalau aplikasinya yang bermasalah. Nonaktifkan domain atau kunci bucket
					kalau cukup itu yang dihentikan.
				</p>
				<p>Laporan tetap terbuka setelah tindakan. Tutup dengan Selesaikan.</p>
			</LearnMore>
		</PanelHelp>
	{/snippet}

	{#snippet closing()}
		{#if open && !appeal}
			<section
				aria-labelledby="report-close"
				class="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5"
			>
				<h2 id="report-close" class="text-base">Tutup laporan</h2>
				<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
					{#if !(report.project && isSuspended(report.project))}
						<Button
							variant="secondary"
							onclick={() => act({ kind: 'resolve', reference: report.reference })}
							>Selesaikan</Button
						>
					{/if}
					<Button
						variant="secondary"
						onclick={() => act({ kind: 'dismiss', reference: report.reference, detector })}
						>Tolak laporan</Button
					>
					<Button
						variant="secondary"
						onclick={() => act({ kind: 'duplicate', reference: report.reference })}
						>Tandai duplikat</Button
					>
				</div>
			</section>
		{/if}
	{/snippet}

	<FormPageLayout panelLabel={ADMIN_PANEL_COPY.label} {panel} after={closing}>
		{#if query.isError}
			<p
				role="alert"
				class="rounded-control border border-warning/30 bg-accent-soft px-3 py-2 text-sm text-foreground"
			>
				{query.error instanceof ApiError && query.error.status === 404
					? 'Laporan ini tidak bisa dibaca lagi. Mungkin sudah dihapus, atau fiturnya baru dimatikan.'
					: 'Gagal memuat ulang. Yang tampil mungkin sudah berubah.'}
			</p>
		{/if}

		{#if !open}
			<section
				aria-labelledby="report-outcome"
				class="surface-card flex min-w-0 flex-col gap-2 p-4 sm:p-5"
				data-testid="report-outcome"
			>
				<h2 id="report-outcome" class="text-base">Hasil</h2>
				{#if detail.duplicate_of}
					<p class="text-sm">
						Duplikat dari
						<a
							href={resolve(`/admin/abuse/${detail.duplicate_of.id}`)}
							class="inline-flex min-h-6 items-center font-medium text-primary-dark underline underline-offset-2"
							>{detail.duplicate_of.reference}</a
						>.
					</p>
				{/if}
				{#if detail.resolution}<ReportedText text={detail.resolution} />{/if}
				<p class="text-xs text-muted">
					{formatWibDateTime(report.resolved_at)}{detail.resolved_by
						? `, oleh ${detail.resolved_by.name}`
						: ''}
				</p>
			</section>
		{/if}

		<section
			aria-labelledby="report-subject"
			class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-5"
		>
			<h2 id="report-subject" class="text-base">
				{appeal ? 'Proyek' : 'Yang dilaporkan'}
			</h2>
			{#if report.target_url}
				<ReportedAddress url={report.target_url} />
			{/if}
			{#if report.project}
				<div class="flex flex-wrap items-center gap-2 text-sm">
					<a
						href={resolve(`/admin/projects/${report.project.id}`)}
						class="inline-flex min-h-6 items-center font-semibold wrap-anywhere text-primary-dark underline underline-offset-2"
						>{report.project.name}</a
					>
					{#if detail.workspace}
						<span class="wrap-anywhere text-muted">{workspaceName(detail.workspace)}</span>
					{/if}
					{#if isSuspended(report.project)}<Badge tone="warning">Ditangguhkan</Badge>{/if}
				</div>
			{:else}
				<p class="text-sm text-foreground">
					Belum terhubung ke proyek{open ? ', jadi belum ada yang bisa ditindak' : ''}.
				</p>
			{/if}

			{#if open}
				<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap" data-testid="report-actions">
					{#if !appeal}
						{#if !report.project}
							{#if !isDetectorReport(report)}
								<Button onclick={() => triage?.open()}>Pilih proyek</Button>
							{/if}
						{:else if isSuspended(report.project)}
							<Button onclick={() => act({ kind: 'resolve', reference: report.reference })}
								>Selesaikan laporan</Button
							>
						{:else}
							{@const project = report.project}
							<Button
								variant="danger"
								class="wrap-anywhere"
								onclick={() =>
									act({ kind: 'suspend-project', project, template: detail.reason_template })}
							>
								Tangguhkan {project.name}
							</Button>
						{/if}
					{/if}
					<!-- A report an admin took can be new again, when its finding got worse. -->
					{#if !mine || report.status === 'new'}
						<Button variant="secondary" disabled={taking} onclick={take}>
							{taking ? 'Mengambil...' : 'Ambil laporan'}
						</Button>
					{/if}
					{#if report.project || isDetectorReport(report)}
						<Button variant="ghost" onclick={() => triage?.open()}>Ubah triase</Button>
					{/if}
				</div>
				{#if report.status === 'new' && report.assigned_to}
					<p class="text-sm text-foreground" data-testid="report-new-again">
						Baru lagi setelah ditangani {report.assigned_to.name}: temuannya memburuk atau proyeknya
						ditangguhkan otomatis.
					</p>
				{/if}
				{#if takeProblem}
					<p role="alert" class="text-sm text-error-dark">{takeProblem}</p>
				{/if}
			{/if}
		</section>

		{#if appeal}
			<AppealReview {detail} {appeal} onAction={open ? act : null} />
		{:else if detector}
			<DetectorEvidence {detail} />
		{/if}
		{#if !appeal && (!detector || detail.description || hasReporter)}
			<section
				aria-labelledby="report-content"
				class="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5"
			>
				<h2 id="report-content" class="text-base">Isi laporan</h2>
				{#if detail.description}
					<ReportedText text={detail.description} testid="report-description" />
				{:else}
					<p class="text-sm text-muted">Pelapor tidak menulis keterangan.</p>
				{/if}
				{#if hasReporter}
					<div
						class="flex min-w-0 flex-col gap-1 border-t border-border pt-3"
						data-testid="reporter"
					>
						<h3 class="text-sm font-semibold text-foreground">Pelapor</h3>
						{#if detail.reporter.name}<ReportedText text={detail.reporter.name} />{/if}
						{#if detail.reporter.email}
							{@const email = detail.reporter.email}
							<div class="flex flex-wrap items-center gap-2">
								<ReportedText text={email} />
								<Button
									variant="secondary"
									size="sm"
									onclick={() => copyWithToast(email, EMAIL_COPIED)}
								>
									<Copy size={16} aria-hidden="true" />
									Salin email
								</Button>
							</div>
						{/if}
						<p class="text-xs text-muted">Rahasia: jangan teruskan ke pengelola proyek.</p>
					</div>
				{/if}
			</section>
		{/if}

		{#if detail.owners.length > 0}
			<ReportOwners
				{detail}
				onSuspendAll={open && !appeal
					? (owner) =>
							ownerProjectsToSuspend(owner).length > 0 &&
							act({ kind: 'suspend-owner', owner, template: detail.reason_template })
					: undefined}
			/>
		{/if}
		{#if !appeal}
			<ReportResources
				{detail}
				canAct={open && report.project !== null}
				domainsEnabled={customDomainsEnabled(limitsQuery.data)}
				onAction={act}
			/>
		{/if}
		<ReportTimeline {detail} />
	</FormPageLayout>

	<ReportActionDialog bind:this={actions} {report} onReload={reload} />
	<TriageDialog bind:this={triage} {report} onReload={reload} />
{/if}
