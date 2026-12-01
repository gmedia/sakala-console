<script lang="ts">
	// Every link here comes from routes.ts, which resolves it.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { toast } from 'svelte-sonner';
	import { ApiError } from '$lib/api/errors';
	import { queryKeys } from '$lib/api/query-keys';
	import type { Assignment } from '$lib/api/resources/assignments';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelHelp from '$lib/components/panel/PanelHelp.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { createListProjectsQuery } from '$lib/features/projects/queries';
	import { assignmentErrorMessage, dueView, formatDueAt } from '../assignments';
	import {
		createAssignmentQuery,
		createLinkProjectMutation,
		createMySubmissionChecksQuery,
		createMySubmissionQuery,
		createSubmitAssignmentMutation
	} from '../assignment-queries';
	import { classroomEnded, useParticipantSeat } from '../participant-context.svelte';
	import { LEARN_COPY } from '../presentation';
	import { classroomHref } from '../routes';
	import AssignmentStatusBadge from './AssignmentStatusBadge.svelte';
	import CheckHistory from './CheckHistory.svelte';
	import ParticipantAssignmentSteps from './ParticipantAssignmentSteps.svelte';

	/**
	 * One assignment as its participant sees it (design §7, form template): the description as plain
	 * text, the numbered steps, and the history of checks.
	 */
	type Props = { classroomId: string; assignmentId: string };

	let { classroomId, assignmentId }: Props = $props();

	const client = useQueryClient();
	const seat = useParticipantSeat(() => classroomId);
	const assignmentQuery = createAssignmentQuery(() => assignmentId);
	const assignment = $derived(assignmentQuery.data);
	const submissionQuery = createMySubmissionQuery(() => assignmentId);
	const progress = $derived(submissionQuery.data);
	const checksQuery = createMySubmissionChecksQuery(() => assignmentId);
	// The API's largest page of projects; a class seat holds 2 by default (docs/LEARN.md).
	const SEAT_PROJECTS_PAGE = 6;
	const projectsQuery = createListProjectsQuery(
		() => ({ workspace_id: seat.seatId ?? '', per_page: SEAT_PROJECTS_PAGE }),
		() => ({ enabled: Boolean(seat.seatId) })
	);
	const projects = $derived(
		seat.seatId
			? (projectsQuery.data?.projects.map((item) => ({ id: item.id, name: item.name })) ?? null)
			: []
	);

	const linkMutation = createLinkProjectMutation();
	const submitMutation = createSubmitAssignmentMutation();
	let linkError = $state<string | null>(null);
	let submitError = $state<string | null>(null);

	/** The title of another assignment of the class, from the participant's own list when cached. */
	function titleOf(id: string): string | null {
		const rows = client.getQueryData<{ assignment: Assignment }[]>(
			queryKeys.classrooms.myAssignments(classroomId)
		);
		return rows?.find((row) => row.assignment.id === id)?.assignment.title ?? null;
	}

	async function link(projectId: string) {
		if (!assignment || linkMutation.isPending) return;
		linkError = null;
		try {
			await linkMutation.mutateAsync({ assignment, projectId });
			toast.success('Proyek ditautkan.');
		} catch (error) {
			linkError = assignmentErrorMessage(error, 'link', titleOf);
		}
	}

	async function submit() {
		if (!assignment || submitMutation.isPending) return;
		submitError = null;
		try {
			const result = await submitMutation.mutateAsync({ assignment });
			toast.success(result.late ? 'Dikumpulkan, ditandai terlambat.' : 'Penugasan dikumpulkan.');
		} catch (error) {
			submitError = assignmentErrorMessage(error, 'submit');
		}
	}

	function newProject() {
		seat.selectSeat();
		void goto(resolve('/projects/new'));
	}

	const forbidden = $derived(
		(assignmentQuery.error instanceof ApiError && assignmentQuery.error.isForbidden) ||
			(submissionQuery.error instanceof ApiError && submissionQuery.error.isForbidden)
	);
	const missing = $derived(
		assignmentQuery.error instanceof ApiError && assignmentQuery.error.status === 404
	);
</script>

{#snippet panel()}
	<PanelHelp>
		<LearnMore topic={LEARN_COPY.staffSeesTopic} label="Data yang dilihat pengajar">
			<p>{LEARN_COPY.staffSees}</p>
		</LearnMore>
		<LearnMore topic="cek otomatis" label="Cara cek bekerja">
			<p>
				Setiap deploy berhasil, Sakala membuka alamat proyekmu ditambah path cek. Jawaban 2xx dalam
				10 detik berarti sehat. Redirect tidak diikuti.
			</p>
		</LearnMore>
	</PanelHelp>
{/snippet}

<div class="flex flex-col gap-4">
	<a
		href={classroomHref(classroomId)}
		class="inline-flex min-h-control-sm w-fit items-center gap-1.5 rounded-control text-sm font-medium text-foreground/70 hover:text-foreground max-lg:min-h-control-lg"
	>
		<ArrowLeft size={16} aria-hidden="true" />
		{seat.className ?? 'Kelas'}
	</a>

	{#if assignmentQuery.isPending || submissionQuery.isPending}
		<div class="flex flex-col gap-3" role="status" aria-label="Memuat penugasan">
			<div class="skeleton h-10 w-1/2"></div>
			<div class="skeleton h-64 w-full"></div>
		</div>
	{:else if forbidden || missing}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title={missing ? 'Penugasan tidak ditemukan' : 'Penugasan ini bukan untukmu'}
			description={missing
				? 'Penugasan ini mungkin sudah dihapus pengajar.'
				: 'Hanya peserta kelas ini yang mengerjakannya.'}
		>
			{#snippet action()}
				<Button href={resolve('/kelas')} variant="secondary">Semua kelas</Button>
			{/snippet}
		</EmptyState>
	{:else if !assignment || !progress}
		<ErrorBlock
			title="Penugasan belum bisa dimuat"
			description={assignmentErrorMessage(assignmentQuery.error ?? submissionQuery.error, 'load')}
			onRetry={() => {
				void assignmentQuery.refetch();
				void submissionQuery.refetch();
			}}
		/>
	{:else}
		{@const due = dueView(assignment.due_at)}
		<FormPageLayout panelLabel="Bantuan penugasan" {panel}>
			<section class="flex min-w-0 flex-col gap-2" aria-labelledby="assignment-title">
				<h2
					id="assignment-title"
					class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				>
					{assignment.title}
				</h2>
				<ul class="flex flex-wrap items-center gap-1.5" aria-label="Fakta penugasan">
					<li><AssignmentStatusBadge {progress} /></li>
					{#if progress.submitted}
						<li>
							<Badge tone={progress.late ? 'warning' : 'success'}
								>{progress.late ? 'Dikumpulkan terlambat' : 'Dikumpulkan'}</Badge
							>
						</li>
					{/if}
					<li>
						<Badge tone={due.tone} class="max-w-full">
							<span class="sr-only">Tenggat:</span>
							{formatDueAt(assignment.due_at)} · {due.label}
						</Badge>
					</li>
				</ul>
			</section>

			{#if assignment.description}
				<section
					class="surface-card flex flex-col gap-2 p-4 sm:p-6"
					aria-labelledby="description-heading"
				>
					<h3 id="description-heading" class="text-base font-semibold text-foreground">
						Deskripsi
					</h3>
					<!-- Plain text from the teacher, never HTML: line breaks are kept, nothing is parsed. -->
					<p
						class="text-sm wrap-anywhere whitespace-pre-line text-foreground"
						data-testid="assignment-description"
					>
						{assignment.description}
					</p>
				</section>
			{/if}

			<ParticipantAssignmentSteps
				{assignment}
				{progress}
				{projects}
				onNewProject={newProject}
				onLink={link}
				onSubmit={submit}
				linking={linkMutation.isPending}
				submitting={submitMutation.isPending}
				{linkError}
				{submitError}
				ended={classroomEnded(seat.classroom)}
			/>

			{#if progress.project}
				<section
					class="surface-card flex flex-col gap-3 p-4 sm:p-6"
					aria-labelledby="my-checks-heading"
				>
					<h3 id="my-checks-heading" class="text-base font-semibold text-foreground">
						Riwayat cek
					</h3>
					{#if checksQuery.isPending}
						<div class="skeleton h-16 w-full" role="status" aria-label="Memuat riwayat cek"></div>
					{:else if checksQuery.isError}
						<p class="text-sm text-error" role="alert">
							{assignmentErrorMessage(checksQuery.error, 'load')}
						</p>
					{:else}
						<CheckHistory checks={checksQuery.data ?? []} checkPath={assignment.check_path} />
					{/if}
				</section>
			{/if}
		</FormPageLayout>
	{/if}
</div>
