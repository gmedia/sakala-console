<script lang="ts">
	// Every link here comes from routes.ts, which resolves it, plus a query string.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/errors';
	import type { AssignmentParticipant } from '$lib/api/resources/assignments';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon, EditIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import Pagination from '$lib/components/ui/Pagination.svelte';
	import { cn } from '$lib/utils/cn';
	import {
		ASSIGNMENT_PARTICIPANTS_PER_PAGE,
		ASSIGNMENT_STATUS_VIEWS,
		assignmentErrorMessage,
		checkRequestMessage,
		checkRoundMessage,
		dueView,
		failureFigures,
		formatDueAt,
		isAssignmentStatus,
		participantDisplayName,
		statusCountItems
	} from '../assignments';
	import {
		createAssignmentParticipantsQuery,
		createAssignmentQuery,
		createAssignmentSummaryQuery,
		createRequestChecksMutation
	} from '../assignment-queries';
	import { classroomPhase, isStaff, isTeacher } from '../presentation';
	import {
		assignmentHref,
		assignmentParticipantHref,
		classroomAssignmentsHref,
		editAssignmentHref
	} from '../routes';
	import AssignmentParticipantsTable from './AssignmentParticipantsTable.svelte';
	import { snapshotFor, snapshotSentence } from '../lifecycle';
	import { createClassroomSnapshotsQuery } from '../queries';

	/**
	 * The summary of one assignment for staff (design §7, slice C4): counts per status as badges that
	 * filter the table, the most frequent failure as a large number, and every participant with
	 * "Periksa ulang". Teachers and mentors both ask for checks (decision of 1 December 2026).
	 */
	type Props = { classroom: Classroom; assignmentId: string };

	let { classroom, assignmentId }: Props = $props();

	const assignmentQuery = createAssignmentQuery(() => assignmentId);
	const assignment = $derived(assignmentQuery.data);
	const summaryQuery = createAssignmentSummaryQuery(() => assignmentId);
	const summary = $derived(summaryQuery.data);

	// The filter and page live in the address, so a reload or a shared link shows the same rows.
	const status = $derived.by(() => {
		const value = page.url.searchParams.get('status');
		return isAssignmentStatus(value) ? value : '';
	});
	const pageNumber = $derived(Math.max(1, Number(page.url.searchParams.get('page')) || 1));
	const participantsQuery = createAssignmentParticipantsQuery(
		() => assignmentId,
		() => ({ page: pageNumber, status })
	);
	const rows = $derived(participantsQuery.data?.data ?? []);
	const meta = $derived(participantsQuery.data?.meta);

	const canCheck = $derived(isStaff(classroom));
	const canEdit = $derived(isTeacher(classroom) && classroomPhase(classroom) === 'active');
	const baseHref = $derived(assignmentHref(classroom.id, assignmentId));
	const figures = $derived(summary ? failureFigures(summary) : []);

	// The counts the sweep kept at the deadline, read once the deadline passed.
	const pastDue = $derived(assignment ? Date.parse(assignment.due_at) <= Date.now() : false);
	const snapshotsQuery = createClassroomSnapshotsQuery(
		() => classroom.id,
		() => pastDue
	);
	const snapshot = $derived(
		assignment && snapshotsQuery.data ? snapshotFor(snapshotsQuery.data, assignment) : null
	);

	const checks = createRequestChecksMutation();
	let busyId = $state<string | null>(null);
	let roundBusy = $state(false);
	let checkMessage = $state<{ text: string; error: boolean } | null>(null);

	function filterHref(next: string): string {
		return next ? `${baseHref}?status=${next}` : baseHref;
	}

	function navigate(next: { status?: string; page?: number }) {
		const nextStatus = next.status ?? status;
		const nextPage = next.page ?? 1;
		const entries: [string, string][] = [];
		if (nextStatus) entries.push(['status', nextStatus]);
		if (nextPage > 1) entries.push(['page', String(nextPage)]);
		const search = new URLSearchParams(entries).toString();
		void goto(`${baseHref}${search ? `?${search}` : ''}`, {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	async function recheck(row: AssignmentParticipant) {
		if (busyId || roundBusy) return;
		busyId = row.enrollment_id;
		checkMessage = null;
		try {
			const [result] = await checks.mutateAsync({ assignmentId, enrollmentId: row.enrollment_id });
			checkMessage = {
				text: result ? checkRequestMessage(result, participantDisplayName(row)) : 'Cek diminta.',
				error: false
			};
		} catch (error) {
			checkMessage = { text: assignmentErrorMessage(error, 'check'), error: true };
		} finally {
			busyId = null;
		}
	}

	async function recheckAll() {
		if (busyId || roundBusy) return;
		roundBusy = true;
		checkMessage = null;
		try {
			const result = await checks.mutateAsync({ assignmentId, enrollmentId: null });
			checkMessage = { text: checkRoundMessage(result), error: false };
		} catch (error) {
			checkMessage = { text: assignmentErrorMessage(error, 'round'), error: true };
		} finally {
			roundBusy = false;
		}
	}

	const forbidden = $derived(
		assignmentQuery.error instanceof ApiError && assignmentQuery.error.isForbidden
	);
	const missing = $derived(
		assignmentQuery.error instanceof ApiError && assignmentQuery.error.status === 404
	);
</script>

{#if assignmentQuery.isPending}
	<div class="flex flex-col gap-3" role="status" aria-label="Memuat penugasan">
		<div class="skeleton h-10 w-1/2"></div>
		<div class="skeleton h-40 w-full"></div>
	</div>
{:else if missing || forbidden}
	<EmptyState
		icon={ClassroomIcon}
		tone="muted"
		title={missing ? 'Penugasan tidak ditemukan' : 'Penugasan ini bukan untukmu'}
		description={missing
			? 'Penugasan ini mungkin sudah dihapus.'
			: 'Hanya pengajar dan mentor kelas ini yang membuka ringkasannya.'}
	>
		{#snippet action()}
			<Button href={classroomAssignmentsHref(classroom.id)} variant="secondary"
				>Semua penugasan</Button
			>
		{/snippet}
	</EmptyState>
{:else if assignmentQuery.isError || !assignment}
	<ErrorBlock
		title="Penugasan belum bisa dimuat"
		description={assignmentErrorMessage(assignmentQuery.error, 'load')}
		onRetry={() => assignmentQuery.refetch()}
	/>
{:else}
	{@const due = dueView(assignment.due_at)}
	<div class="flex flex-col gap-6">
		<section class="flex min-w-0 flex-col gap-2" aria-labelledby="assignment-title">
			<div class="flex min-w-0 flex-wrap items-start justify-between gap-3">
				<h2
					id="assignment-title"
					class="min-w-0 flex-1 basis-64 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				>
					{assignment.title}
				</h2>
				{#if canEdit}
					<Button
						href={editAssignmentHref(classroom.id, assignment.id)}
						variant="secondary"
						size="sm"
						data-testid="edit-assignment"
					>
						<EditIcon size={16} aria-hidden="true" />
						Ubah
					</Button>
				{/if}
			</div>
			<ul class="flex flex-wrap items-center gap-1.5" aria-label="Fakta penugasan">
				<li>
					<Badge tone={due.tone}>
						<span class="sr-only">Tenggat:</span>
						{formatDueAt(assignment.due_at)} · {due.label}
					</Badge>
				</li>
				<li>
					<Badge tone="neutral">
						<span class="sr-only">Path cek:</span><span class="font-mono"
							>{assignment.check_path}</span
						>
					</Badge>
				</li>
				<li>
					<Badge tone="neutral">
						{assignment.allows_late ? 'Terima terlambat' : 'Tanpa terlambat'}
					</Badge>
				</li>
				{#if assignment.template_repository}
					<li>
						<Badge tone="neutral">
							<span class="sr-only">Template:</span>{assignment.template_repository}
						</Badge>
					</li>
				{/if}
			</ul>
			{#if snapshot}
				<p
					class="text-sm text-foreground"
					data-testid="assignment-snapshot"
					data-suppressed={snapshot.suppressed}
				>
					{snapshotSentence(snapshot)}
				</p>
			{/if}
			{#if assignment.description}
				<LearnMore topic="deskripsi penugasan" label="Deskripsi">
					<p class="wrap-anywhere whitespace-pre-line" data-testid="assignment-description">
						{assignment.description}
					</p>
				</LearnMore>
			{/if}
		</section>

		{#snippet toolbar()}
			<div class="flex min-w-0 flex-1 basis-80 flex-col gap-2">
				{#if summary}
					<ul
						class="flex flex-wrap items-center gap-2"
						aria-label="Peserta per status"
						data-testid="status-counts"
					>
						<li>
							<a
								href={filterHref('')}
								aria-current={status === '' ? 'true' : undefined}
								class={cn(
									'inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap underline-offset-2 hover:underline max-lg:min-h-11',
									status === ''
										? 'border-primary bg-primary-50 text-primary-dark'
										: 'border-border bg-background-soft text-foreground'
								)}
							>
								<span class="tabular-nums">{summary.participants_count}</span> peserta
							</a>
						</li>
						{#each statusCountItems(summary.counts) as item (item.status)}
							<li>
								<a
									href={filterHref(item.status)}
									aria-current={status === item.status ? 'true' : undefined}
									data-status={item.status}
									class={cn(
										'inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap underline-offset-2 hover:underline max-lg:min-h-11',
										status === item.status
											? 'border-primary bg-primary-50 text-primary-dark'
											: item.count > 0 && (item.status === 'failed' || item.status === 'unhealthy')
												? 'border-error/20 bg-error/10 text-error'
												: 'border-border bg-background-soft text-foreground'
									)}
								>
									<span class="tabular-nums">{item.count}</span>
									{item.label}
								</a>
							</li>
						{/each}
					</ul>
					<p class="flex flex-wrap items-center gap-2" data-testid="submission-counts">
						<Badge tone="neutral">
							<span class="tabular-nums">{summary.submitted_count}</span> dikumpulkan
						</Badge>
						{#if summary.late_count > 0}
							<Badge tone="warning">
								<span class="tabular-nums">{summary.late_count}</span> terlambat
							</Badge>
						{/if}
					</p>
				{:else if summaryQuery.isError}
					<p class="text-sm text-error" role="alert">
						{assignmentErrorMessage(summaryQuery.error, 'load')}
					</p>
				{:else}
					<div
						class="skeleton h-8 w-full max-w-xl"
						role="status"
						aria-label="Memuat ringkasan"
					></div>
				{/if}
			</div>
			{#if canCheck && (summary?.participants_count ?? 0) > 0}
				<Button
					variant="secondary"
					disabled={roundBusy || Boolean(busyId)}
					aria-busy={roundBusy}
					onclick={recheckAll}
					data-testid="recheck-all"
				>
					{roundBusy ? 'Meminta...' : 'Periksa ulang semua'}
				</Button>
			{/if}
		{/snippet}

		<ListPageLayout {toolbar}>
			{#if figures.length > 0}
				<dl
					class="flex flex-wrap gap-3"
					aria-label="Kegagalan terbanyak"
					data-testid="failure-figures"
				>
					{#each figures as figure (figure.key)}
						<div class="surface-card flex min-w-40 flex-col gap-1 px-4 py-3">
							<dt class="order-2 text-sm text-muted">{figure.label}</dt>
							<dd class="order-1">
								<a
									href={filterHref(figure.status)}
									class="inline-flex min-h-6 min-w-6 font-display text-3xl font-semibold text-foreground tabular-nums underline-offset-4 hover:underline"
									>{figure.count}</a
								>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}

			{#if checkMessage}
				<p
					role={checkMessage.error ? 'alert' : 'status'}
					class={cn(
						'rounded-control border px-3 py-2 text-sm text-foreground',
						checkMessage.error ? 'border-error/20 bg-error/10' : 'border-border bg-background-soft'
					)}
					data-testid="check-message"
				>
					{checkMessage.text}
				</p>
			{/if}

			<section class="flex min-w-0 flex-col gap-3" aria-labelledby="participants-heading">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h3
						id="participants-heading"
						tabindex="-1"
						class="text-base font-semibold text-foreground outline-none"
					>
						{status ? `Peserta: ${ASSIGNMENT_STATUS_VIEWS[status].label}` : 'Semua peserta'}
					</h3>
					{#if meta && meta.total > ASSIGNMENT_PARTICIPANTS_PER_PAGE}
						<p class="text-sm text-muted" aria-live="polite">
							{meta.from}–{meta.to} dari {meta.total}
						</p>
					{/if}
				</div>

				{#if participantsQuery.isPending}
					<div class="flex flex-col gap-2" role="status" aria-label="Memuat peserta">
						<div class="skeleton h-12 w-full"></div>
						<div class="skeleton h-12 w-full"></div>
						<div class="skeleton h-12 w-full"></div>
					</div>
				{:else if participantsQuery.isError}
					<div class="flex flex-wrap items-center gap-3" role="alert">
						<p class="text-sm text-error">
							{assignmentErrorMessage(participantsQuery.error, 'load')}
						</p>
						<Button variant="secondary" size="sm" onclick={() => participantsQuery.refetch()}
							>Coba lagi</Button
						>
					</div>
				{:else if rows.length === 0}
					<EmptyState
						icon={ClassroomIcon}
						tone="muted"
						title={status ? 'Tidak ada peserta dengan status ini' : 'Belum ada peserta'}
						description={status
							? 'Pilih status lain, atau tampilkan semua peserta.'
							: 'Peserta yang bergabung ke kelas muncul di sini dengan status proyeknya.'}
						class="py-10 sm:py-12"
					>
						{#snippet action()}
							{#if status}
								<Button variant="secondary" onclick={() => navigate({ status: '' })}
									>Tampilkan semua</Button
								>
							{/if}
						{/snippet}
					</EmptyState>
				{:else}
					<AssignmentParticipantsTable
						{rows}
						showStudentNumber={classroom.asks_student_number}
						hrefOf={(row) =>
							assignmentParticipantHref(classroom.id, assignmentId, row.enrollment_id)}
						onRecheck={canCheck ? recheck : undefined}
						{busyId}
						fetching={participantsQuery.isPlaceholderData}
					/>
					{#if meta && meta.last_page > 1}
						<Pagination
							currentPage={meta.current_page}
							totalPages={meta.last_page}
							disabled={participantsQuery.isFetching}
							onPageChange={(next) => navigate({ page: next })}
						/>
					{/if}
				{/if}
			</section>
		</ListPageLayout>
	</div>
{/if}
