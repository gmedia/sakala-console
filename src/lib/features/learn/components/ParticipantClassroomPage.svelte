<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ApiError } from '$lib/api/errors';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon, ProjectIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { assignmentErrorMessage, dueView, formatDueAt } from '../assignments';
	import { createMyAssignmentsQuery } from '../assignment-queries';
	import { useParticipantSeat } from '../participant-context.svelte';
	import { LEARN_COPY } from '../presentation';
	import { assignmentHref } from '../routes';
	import AssignmentStatusBadge from './AssignmentStatusBadge.svelte';
	import ClassSeatNotice from './ClassSeatNotice.svelte';

	/**
	 * The class as a participant sees it (design §7): their assignments, each with its due date, the
	 * status of their own project, and whether it was submitted.
	 */
	let { classroomId }: { classroomId: string } = $props();

	const seat = useParticipantSeat(() => classroomId);
	const query = createMyAssignmentsQuery(() => classroomId);
	const rows = $derived(query.data ?? []);
	const forbidden = $derived(query.error instanceof ApiError && query.error.isForbidden);
	const missing = $derived(query.error instanceof ApiError && query.error.status === 404);
	// A participant taken out no longer reads the assignments (403), but still owns the seat.
	const removed = $derived(seat.classroom?.seat_status === 'removed');

	function openSeat() {
		seat.selectSeat();
		void goto(resolve('/projects'));
	}
</script>

{#if query.isPending}
	<div class="flex flex-col gap-3" role="status" aria-label="Memuat kelas">
		<div class="skeleton h-10 w-1/3"></div>
		<div class="skeleton h-24 w-full"></div>
	</div>
{:else if forbidden && removed}
	<div class="flex flex-col gap-6" data-testid="participant-removed">
		<h2 class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground">
			{seat.className ?? 'Kelasmu'}
		</h2>
		<ClassSeatNotice classroom={seat.classroom} />
		<div>
			<Button variant="secondary" onclick={openSeat} data-testid="open-own-seat">
				<ProjectIcon size={16} aria-hidden="true" />
				Proyek di ruang kelas
			</Button>
		</div>
	</div>
{:else if forbidden || missing}
	<EmptyState
		icon={ClassroomIcon}
		tone="muted"
		title={forbidden ? 'Kelas ini bukan untukmu' : 'Kelas tidak ditemukan'}
		description={forbidden
			? 'Hanya peserta, pengajar, dan mentor kelas ini yang membukanya. Bergabung lewat tautan kelas dari pengajarmu.'
			: 'Kelas ini mungkin sudah dihapus, atau fitur Kelas sedang dimatikan.'}
	>
		{#snippet action()}
			<Button href={resolve('/kelas')} variant="secondary">Semua kelas</Button>
		{/snippet}
	</EmptyState>
{:else if query.isError}
	<ErrorBlock
		title="Penugasan belum bisa dimuat"
		description={assignmentErrorMessage(query.error, 'load')}
		onRetry={() => query.refetch()}
	/>
{:else}
	{#snippet toolbar()}
		<div class="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
			<h2
				class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				data-testid="participant-classroom-title"
			>
				{seat.className ?? 'Kelasmu'}
			</h2>
			<p class="flex flex-wrap items-center gap-2">
				<Badge tone="info">Peserta</Badge>
				<Badge tone="neutral" class="tabular-nums">{rows.length} penugasan</Badge>
			</p>
		</div>
		{#if seat.seatId}
			<Button variant="secondary" onclick={openSeat} data-testid="open-own-seat">
				<ProjectIcon size={16} aria-hidden="true" />
				Proyek di ruang kelas
			</Button>
		{/if}
	{/snippet}

	<ListPageLayout {toolbar}>
		<ClassSeatNotice classroom={seat.classroom} />
		{#if rows.length === 0}
			<EmptyState
				icon={ClassroomIcon}
				tone="muted"
				title="Belum ada penugasan"
				description="Pengajar belum membuat penugasan di kelas ini. Proyekmu tetap bisa di-deploy di ruang kelas."
			/>
		{:else}
			<ul class="flex flex-col gap-3" aria-label="Penugasanmu" data-testid="my-assignments">
				{#each rows as row (row.assignment.id)}
					{@const due = dueView(row.assignment.due_at)}
					<li
						class="surface-card relative flex min-w-0 flex-col gap-2 p-4 transition-colors focus-within:border-primary hover:border-primary sm:p-5"
						data-testid="my-assignment-row"
					>
						<a
							href={assignmentHref(classroomId, row.assignment.id)}
							class="min-w-0 text-base font-semibold wrap-anywhere text-foreground after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
						>
							{row.assignment.title}
						</a>
						<ul class="flex flex-wrap items-center gap-1.5" aria-label="Status penugasan">
							<li><AssignmentStatusBadge progress={row.progress} /></li>
							{#if row.progress.submitted}
								<li>
									<Badge tone={row.progress.late ? 'warning' : 'success'}>
										{row.progress.late ? 'Dikumpulkan terlambat' : 'Dikumpulkan'}
									</Badge>
								</li>
							{/if}
							<li>
								<Badge tone={row.progress.submitted ? 'neutral' : due.tone}>
									<span class="sr-only">Tenggat:</span>
									{due.past ? due.label : `${due.label} · ${formatDueAt(row.assignment.due_at)}`}
								</Badge>
							</li>
						</ul>
					</li>
				{/each}
			</ul>
		{/if}
		<LearnMore topic={LEARN_COPY.staffSeesTopic} label="Data yang dilihat pengajar">
			<p>{LEARN_COPY.staffSees}</p>
		</LearnMore>
	</ListPageLayout>
{/if}
