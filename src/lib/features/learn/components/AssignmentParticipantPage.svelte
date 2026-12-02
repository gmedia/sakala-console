<script lang="ts">
	// Every link here comes from routes.ts, which resolves it.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import { ApiError } from '$lib/api/errors';
	import { formatDate } from '$lib/utils/date';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelHelp from '$lib/components/panel/PanelHelp.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { cn } from '$lib/utils/cn';
	import { formatRelativeTime } from '$lib/utils/date';
	import {
		assignmentErrorMessage,
		formatDueAt,
		checkRequestMessage,
		checkResultText,
		deploymentStatusLabel,
		participantDisplayName,
		shortSha
	} from '../assignments';
	import {
		createAssignmentParticipantQuery,
		createAssignmentQuery,
		createParticipantChecksQuery,
		createRequestChecksMutation
	} from '../assignment-queries';
	import { isStaff } from '../presentation';
	import { assignmentHref, deploymentHref, projectHref } from '../routes';
	import AssignmentStatusBadge from './AssignmentStatusBadge.svelte';
	import CheckHistory from './CheckHistory.svelte';

	/**
	 * One participant on one assignment, for staff (design §7): badges, the facts a teacher reviews
	 * (repository, address, the commit submitted next to the one running, the latest check), the
	 * check history as technical states, and links to the deployment pages that already exist, where
	 * staff read the logs as viewers.
	 */
	type Props = { classroom: Classroom; assignmentId: string; enrollmentId: string };

	let { classroom, assignmentId, enrollmentId }: Props = $props();

	const workspaces = useActiveWorkspace();
	const assignmentQuery = createAssignmentQuery(() => assignmentId);
	const participantQuery = createAssignmentParticipantQuery(
		() => assignmentId,
		() => enrollmentId
	);
	const row = $derived(participantQuery.data ?? null);
	const progress = $derived(row?.progress ?? null);
	const checksQuery = createParticipantChecksQuery(
		() => assignmentId,
		() => enrollmentId
	);
	// The repository and branch deployed come with the progress (sakala-api #236).
	const repositoryUrl = $derived(progress?.project?.repository_url ?? null);
	const repository = $derived(repositoryUrl?.replace(/^https:\/\/github\.com\//, '') ?? null);
	// An enrollment no longer active answers a bare 404, said like a missing row.
	const gone = $derived(
		participantQuery.error instanceof ApiError && participantQuery.error.status === 404
	);

	const checks = createRequestChecksMutation();
	let checkMessage = $state<{ text: string; error: boolean } | null>(null);

	const backHref = $derived(assignmentHref(classroom.id, assignmentId));
	const name = $derived(row ? participantDisplayName(row) : '');

	/** Staff open the participant's project as viewers of its seat; it becomes the active workspace. */
	function enterSeat() {
		if (row?.seat_workspace_id) workspaces.select(row.seat_workspace_id);
	}

	function commitOf(deploymentId: string): string | null {
		const latest = progress?.latest_deployment;
		if (latest?.id === deploymentId) return latest.commit_sha;
		if (progress?.submitted_deployment_id === deploymentId) return progress.submitted_commit_sha;
		return null;
	}

	async function recheck() {
		if (!row || checks.isPending) return;
		checkMessage = null;
		try {
			const [result] = await checks.mutateAsync({ assignmentId, enrollmentId });
			checkMessage = {
				text: result ? checkRequestMessage(result, name) : 'Cek diminta.',
				error: false
			};
		} catch (error) {
			checkMessage = { text: assignmentErrorMessage(error, 'check'), error: true };
		}
	}
</script>

{#snippet panel()}
	<PanelHelp>
		<LearnMore topic="status peserta" label="Arti status">
			<p>
				Sehat: deploy terakhir berhasil dan path cek menjawab 2xx. Tidak sehat: deploy berhasil
				tetapi cek gagal. Belum dicek: deploy berhasil, cek belum jalan.
			</p>
			<p>Cek adalah status teknis, bukan nilai.</p>
		</LearnMore>
	</PanelHelp>
{/snippet}

<div class="flex flex-col gap-4">
	<a
		href={backHref}
		class="inline-flex min-h-control-sm w-fit items-center gap-1.5 rounded-control text-sm font-medium text-foreground/70 hover:text-foreground max-lg:min-h-control-lg"
	>
		<ArrowLeft size={16} aria-hidden="true" />
		{assignmentQuery.data ? assignmentQuery.data.title : 'Ringkasan penugasan'}
	</a>

	{#if participantQuery.isPending}
		<div class="flex flex-col gap-3" role="status" aria-label="Memuat peserta">
			<div class="skeleton h-10 w-1/3"></div>
			<div class="skeleton h-48 w-full"></div>
		</div>
	{:else if participantQuery.isError && !gone}
		<ErrorBlock
			title="Peserta belum bisa dimuat"
			description={assignmentErrorMessage(participantQuery.error, 'load')}
			onRetry={() => participantQuery.refetch()}
		/>
	{:else if gone || !row || !progress}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title="Peserta tidak ditemukan"
			description="Peserta ini mungkin sudah keluar dari kelas, atau akunnya dihapus."
		>
			{#snippet action()}
				<Button href={backHref} variant="secondary">Kembali ke ringkasan</Button>
			{/snippet}
		</EmptyState>
	{:else}
		<FormPageLayout panelLabel="Bantuan peserta" {panel}>
			<section class="flex min-w-0 flex-col gap-2" aria-labelledby="participant-title">
				<h2
					id="participant-title"
					class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				>
					<bdi>{name}</bdi>
				</h2>
				<ul
					class="flex flex-wrap items-center gap-1.5"
					aria-label="Status peserta"
					data-testid="participant-badges"
				>
					<li><AssignmentStatusBadge {progress} /></li>
					<li>
						<Badge tone={progress.submitted ? 'success' : 'muted'}>
							{progress.submitted ? 'Dikumpulkan' : 'Belum dikumpulkan'}
						</Badge>
					</li>
					{#if progress.late}
						<li><Badge tone="warning">Terlambat</Badge></li>
					{/if}
					{#if row.account}
						<li><Badge tone="neutral">@{row.account.username}</Badge></li>
					{/if}
					{#if row.student_number}
						<li>
							<Badge tone="neutral"
								><span class="sr-only">NIM:</span><span class="font-mono">{row.student_number}</span
								></Badge
							>
						</li>
					{/if}
				</ul>
			</section>

			<section
				class="surface-card flex flex-col gap-4 p-4 sm:p-6"
				aria-labelledby="facts-heading"
				data-testid="participant-facts"
			>
				<h3 id="facts-heading" class="text-base font-semibold text-foreground">Proyek</h3>
				{#if !progress.project && progress.project_moved_at}
					<p class="text-sm text-foreground" data-testid="participant-project-moved">
						Peserta memindahkan proyeknya ke workspace pribadi {formatDate(
							progress.project_moved_at
						)}, jadi proyeknya tidak bisa dibuka lagi. Yang sudah dikumpulkan tetap tercatat.
					</p>
				{:else if !progress.project}
					<p class="text-sm text-muted">Peserta ini belum menautkan proyek.</p>
				{:else}
					<dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
						<dt class="text-muted">Proyek</dt>
						<dd class="min-w-0 wrap-anywhere">
							<a
								href={projectHref(progress.project.id)}
								onclick={enterSeat}
								class="inline-flex min-h-6 items-center font-medium text-foreground underline underline-offset-2 hover:text-primary-dark"
								>{progress.project.name}</a
							>
						</dd>

						<dt class="text-muted">Repository</dt>
						<dd class="min-w-0 wrap-break-word">
							{#if repositoryUrl}
								<a
									href={repositoryUrl}
									target="_blank"
									rel="external noopener noreferrer"
									class="inline-flex min-h-6 items-center font-mono text-foreground underline underline-offset-2 hover:text-primary-dark"
									>{repository}<span class="sr-only">&nbsp;(tab baru)</span></a
								>
								{#if progress.project.branch}
									<span class="text-muted">
										· branch <span class="font-mono">{progress.project.branch}</span></span
									>
								{/if}
							{:else}
								<span class="text-muted">-</span>
							{/if}
						</dd>

						<dt class="text-muted">URL</dt>
						<dd class="min-w-0 wrap-break-word">
							<a
								href={progress.project.public_url}
								target="_blank"
								rel="external noopener noreferrer"
								class="inline-flex min-h-6 items-center text-foreground underline underline-offset-2 hover:text-primary-dark"
								><BreakableUrl text={progress.project.public_url} /><span class="sr-only"
									>&nbsp;(tab baru)</span
								></a
							>
						</dd>

						<dt class="text-muted">Dikumpulkan</dt>
						<dd class="min-w-0" data-testid="submitted-commit">
							{#if progress.submitted && progress.submitted_at}
								{#if progress.submitted_commit_sha && progress.submitted_deployment_id}
									<a
										href={deploymentHref(progress.project.id, progress.submitted_deployment_id)}
										onclick={enterSeat}
										class="inline-flex min-h-6 items-center font-mono text-foreground underline underline-offset-2 hover:text-primary-dark"
										>{shortSha(progress.submitted_commit_sha)}</a
									>
								{:else}
									<span class="text-muted">commit menyusul</span>
								{/if}
								<span class="text-muted">
									· <time datetime={progress.submitted_at}
										>{formatDueAt(progress.submitted_at)}</time
									></span
								>
							{:else}
								<span class="text-muted">Belum</span>
							{/if}
						</dd>

						<dt class="text-muted">Berjalan</dt>
						<dd class="min-w-0" data-testid="running-commit">
							{#if progress.running_commit_sha}
								<span class="font-mono text-foreground"
									>{shortSha(progress.running_commit_sha)}</span
								>
								{#if progress.submitted_commit_sha && progress.running_commit_sha !== progress.submitted_commit_sha}
									<Badge tone="info" class="ml-1">Beda dengan yang dikumpulkan</Badge>
								{/if}
							{:else}
								<span class="text-muted">Tidak ada yang berjalan</span>
							{/if}
						</dd>

						<dt class="text-muted">Deployment terakhir</dt>
						<dd class="min-w-0">
							{#if progress.latest_deployment}
								<a
									href={deploymentHref(progress.project.id, progress.latest_deployment.id)}
									onclick={enterSeat}
									class="inline-flex min-h-6 items-center text-foreground underline underline-offset-2 hover:text-primary-dark"
									>#{progress.latest_deployment.sequence} · {deploymentStatusLabel(
										progress.latest_deployment.status
									)}</a
								>
								{#if progress.latest_deployment.created_at}
									<span class="text-muted">
										· {formatRelativeTime(progress.latest_deployment.created_at)}</span
									>
								{/if}
							{:else}
								<span class="text-muted">Belum pernah deploy</span>
							{/if}
						</dd>

						<dt class="text-muted">Cek terakhir</dt>
						<dd class="min-w-0">
							{#if progress.last_check}
								{checkResultText(progress.last_check, assignmentQuery.data?.check_path)}
								<span class="text-muted"
									>· {formatRelativeTime(progress.last_check.checked_at)}</span
								>
							{:else}
								<span class="text-muted">Belum ada cek</span>
							{/if}
						</dd>
					</dl>
				{/if}
			</section>

			<section
				class="surface-card flex flex-col gap-3 p-4 sm:p-6"
				aria-labelledby="checks-heading"
				data-testid="participant-checks"
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h3 id="checks-heading" class="text-base font-semibold text-foreground">Riwayat cek</h3>
					{#if isStaff(classroom) && progress.project}
						<Button
							variant="secondary"
							size="sm"
							disabled={checks.isPending}
							aria-busy={checks.isPending}
							onclick={recheck}
							data-testid="recheck-participant"
						>
							{checks.isPending ? 'Meminta...' : 'Periksa ulang'}
						</Button>
					{/if}
				</div>
				{#if checkMessage}
					<p
						role={checkMessage.error ? 'alert' : 'status'}
						class={cn(
							'rounded-control border px-3 py-2 text-sm text-foreground',
							checkMessage.error
								? 'border-error/20 bg-error/10'
								: 'border-border bg-background-soft'
						)}
						data-testid="check-message"
					>
						{checkMessage.text}
					</p>
				{/if}
				{#if checksQuery.isPending}
					<div class="skeleton h-20 w-full" role="status" aria-label="Memuat riwayat cek"></div>
				{:else if checksQuery.isError}
					<p class="text-sm text-error" role="alert">
						{assignmentErrorMessage(checksQuery.error, 'load')}
					</p>
				{:else}
					<CheckHistory
						checks={checksQuery.data ?? []}
						checkPath={assignmentQuery.data?.check_path ?? '/'}
						deploymentCommit={commitOf}
					/>
				{/if}
			</section>
		</FormPageLayout>
	{/if}
</div>
