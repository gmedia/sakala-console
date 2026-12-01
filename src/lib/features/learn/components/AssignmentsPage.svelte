<script lang="ts">
	import Plus from 'phosphor-svelte/lib/Plus';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon, MoveDownIcon, MoveUpIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { buttonClasses } from '$lib/components/ui/button-classes';
	import {
		MAX_ASSIGNMENTS_PER_CLASSROOM,
		assignmentErrorMessage,
		dueView,
		formatDueAt,
		moveAssignment,
		summaryLine
	} from '../assignments';
	import {
		createAssignmentSummariesQuery,
		createAssignmentsQuery,
		createReorderAssignmentsMutation
	} from '../assignment-queries';
	import { classroomPhase, isTeacher } from '../presentation';
	import { assignmentHref, newAssignmentHref } from '../routes';

	/**
	 * The Penugasan tab for staff: each assignment with its due date and a one-line summary of where
	 * the class stands. Teachers create and order them; mentors read.
	 */
	let { classroom }: { classroom: Classroom } = $props();

	const teacher = $derived(isTeacher(classroom));
	const running = $derived(classroomPhase(classroom) === 'active');
	const canManage = $derived(teacher && running);

	const query = createAssignmentsQuery(() => classroom.id);
	const assignments = $derived(query.data ?? []);
	const summaries = createAssignmentSummariesQuery(() => assignments.map((item) => item.id));
	const full = $derived(assignments.length >= MAX_ASSIGNMENTS_PER_CLASSROOM);

	const reorder = createReorderAssignmentsMutation();
	let reorderError = $state<string | null>(null);
	let announcement = $state('');

	async function move(id: string, title: string, offset: -1 | 1) {
		if (reorder.isPending) return;
		const ids = moveAssignment(
			assignments.map((item) => item.id),
			id,
			offset
		);
		if (!ids) return;
		reorderError = null;
		try {
			await reorder.mutateAsync({ classroomId: classroom.id, ids });
			announcement = `${title} dipindah ke urutan ${ids.indexOf(id) + 1}.`;
			// The button pressed may have reached the edge; focus stays on the row's other one.
			const target = document.querySelector<HTMLButtonElement>(
				`[data-move="${offset < 0 ? 'up' : 'down'}"][data-assignment="${id}"]:not(:disabled)`
			);
			(
				target ??
				document.querySelector<HTMLButtonElement>(
					`[data-assignment="${id}"][data-move]:not(:disabled)`
				)
			)?.focus();
		} catch (error) {
			reorderError = assignmentErrorMessage(error, 'reorder');
		}
	}
</script>

{#snippet createLink()}
	<a
		href={newAssignmentHref(classroom.id)}
		class={buttonClasses('primary', 'md', '')}
		data-testid="create-assignment"
	>
		<Plus size={16} weight="bold" aria-hidden="true" />
		Buat penugasan
	</a>
{/snippet}

{#if query.isPending}
	<div class="flex flex-col gap-3" role="status" aria-label="Memuat penugasan">
		<div class="skeleton h-12 w-full"></div>
		<div class="skeleton h-24 w-full"></div>
	</div>
{:else if query.isError}
	<ErrorBlock
		title="Penugasan belum bisa dimuat"
		description={assignmentErrorMessage(query.error, 'load')}
		onRetry={() => query.refetch()}
	/>
{:else if assignments.length === 0}
	<EmptyState
		icon={ClassroomIcon}
		tone={canManage ? 'neutral' : 'muted'}
		title="Belum ada penugasan"
		description="Penugasan berisi judul, tenggat, dan path yang harus menjawab 200. Peserta melihatnya di halaman kelas mereka."
		action={canManage ? createLink : undefined}
	/>
{:else}
	{#snippet toolbar()}
		<div class="flex min-w-0 flex-1 basis-64 flex-col gap-2">
			<p class="flex flex-wrap items-center gap-2">
				<Badge tone={full ? 'warning' : 'neutral'}>
					<span class="tabular-nums" data-testid="assignment-quota"
						>Penugasan {assignments.length} dari {MAX_ASSIGNMENTS_PER_CLASSROOM}</span
					>
				</Badge>
			</p>
			{#if canManage && full}
				<p class="text-sm text-foreground">
					Kelas ini sudah punya {MAX_ASSIGNMENTS_PER_CLASSROOM} penugasan. Hapus yang tidak dipakai dulu.
				</p>
			{/if}
		</div>
		{#if canManage && !full}
			<div class="shrink-0">{@render createLink()}</div>
		{/if}
	{/snippet}

	<ListPageLayout {toolbar}>
		{#if reorderError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
				data-testid="reorder-error"
			>
				{reorderError}
			</p>
		{/if}
		<p class="sr-only" aria-live="polite">{announcement}</p>

		<ol class="flex flex-col gap-3" aria-label="Daftar penugasan" data-testid="assignment-list">
			{#each assignments as assignment, index (assignment.id)}
				{@const summary = summaries[index]?.data}
				{@const due = dueView(assignment.due_at)}
				<li
					class="surface-card relative flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 p-4 transition-colors focus-within:border-primary hover:border-primary sm:p-5"
					data-testid="assignment-row"
				>
					<div class="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
						<a
							href={assignmentHref(classroom.id, assignment.id)}
							class="min-w-0 text-base font-semibold wrap-anywhere text-foreground after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
						>
							<span class="text-muted tabular-nums">{index + 1}.</span>
							{assignment.title}
						</a>
						<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
							<Badge tone={due.tone}>
								<span class="sr-only">Tenggat:</span>
								{formatDueAt(assignment.due_at)} · {due.label}
							</Badge>
							{#if summary}
								<span data-testid="assignment-summary-line">{summaryLine(summary)}</span>
							{:else if summaries[index]?.isPending}
								<span class="skeleton inline-block h-3 w-40" aria-hidden="true"></span>
							{/if}
						</p>
					</div>
					{#if canManage && assignments.length > 1}
						<!-- Above the card's link, so the buttons stay pressable. -->
						<div class="relative z-10 flex gap-1">
							<Button
								variant="ghost"
								size="sm"
								disabled={index === 0}
								aria-label={`Naikkan ${assignment.title}`}
								data-move="up"
								data-assignment={assignment.id}
								onclick={() => move(assignment.id, assignment.title, -1)}
							>
								<MoveUpIcon size={16} aria-hidden="true" />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								disabled={index === assignments.length - 1}
								aria-label={`Turunkan ${assignment.title}`}
								data-move="down"
								data-assignment={assignment.id}
								onclick={() => move(assignment.id, assignment.title, 1)}
							>
								<MoveDownIcon size={16} aria-hidden="true" />
							</Button>
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	</ListPageLayout>
{/if}
