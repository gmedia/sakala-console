<script lang="ts">
	// classroomsHref() resolves its route.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { resolve } from '$app/paths';
	import { ApiError } from '$lib/api/errors';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { formatDate } from '$lib/utils/date';
	import {
		LEARN_COPY,
		PHASE_BADGES,
		ROLE_LABELS,
		classroomPhase,
		deriveClassroomSteps,
		isClassroomFull,
		isTeacher,
		learnErrorMessage,
		participantsLabel
	} from '../presentation';
	import { createClassroomQuery } from '../queries';
	import { classroomsHref } from '../routes';
	import ClassroomDangerZone from './ClassroomDangerZone.svelte';
	import ClassroomJoinLinkCard from './ClassroomJoinLinkCard.svelte';

	type Props = { classroomId: string };

	let { classroomId }: Props = $props();

	const LINK_ANCHOR = 'tautan-kelas';

	const query = createClassroomQuery(() => classroomId);
	const classroom = $derived(query.data);
	const steps = $derived(classroom ? deriveClassroomSteps(classroom, LINK_ANCHOR) : []);
	const forbidden = $derived(query.error instanceof ApiError && query.error.isForbidden);
	const missing = $derived(query.error instanceof ApiError && query.error.status === 404);
</script>

{#if query.isPending}
	<div class="flex flex-col gap-4" role="status" aria-label="Memuat kelas">
		<div class="skeleton h-10 w-1/3"></div>
		<div class="skeleton h-40 w-full"></div>
	</div>
{:else if forbidden || missing}
	<EmptyState
		icon={ClassroomIcon}
		tone="muted"
		title={forbidden ? 'Kelas ini bukan untukmu' : 'Kelas tidak ditemukan'}
		description={forbidden
			? LEARN_COPY.notStaff
			: 'Kelas ini mungkin sudah dihapus, atau fitur Kelas sedang dimatikan.'}
	>
		{#snippet action()}
			<Button href={resolve('/kelas')} variant="secondary">Semua kelas</Button>
		{/snippet}
	</EmptyState>
{:else if query.isError || !classroom}
	<ErrorBlock
		title="Kelas belum bisa dimuat"
		description={learnErrorMessage(
			query.error,
			'load',
			'Kelas belum bisa dimuat. Muat ulang halaman.'
		)}
		onRetry={() => query.refetch()}
	/>
{:else}
	{@const phase = PHASE_BADGES[classroomPhase(classroom)]}
	{#snippet panel()}
		<PanelNextSteps {steps} />
	{/snippet}
	{#snippet danger()}
		<ClassroomDangerZone {classroom} />
	{/snippet}
	<!-- The form template: the class and its link left, the next step right, deleting last. -->
	<FormPageLayout
		panelLabel="Langkah kelas"
		panel={steps.length > 0 ? panel : undefined}
		after={isTeacher(classroom) ? danger : undefined}
	>
		<section class="flex min-w-0 flex-col gap-2" aria-labelledby="classroom-title">
			<h2
				id="classroom-title"
				class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
			>
				{classroom.name}
			</h2>
			<ul
				class="flex flex-wrap items-center gap-1.5"
				aria-label="Fakta kelas"
				data-testid="classroom-facts"
			>
				<li><Badge tone={phase.tone}>{phase.label}</Badge></li>
				<li>
					<Badge tone={isClassroomFull(classroom) ? 'warning' : 'neutral'}>
						{participantsLabel(classroom)}{#if isClassroomFull(classroom)}, penuh{/if}
					</Badge>
				</li>
				<li><Badge tone="neutral">Selesai {formatDate(classroom.ends_at)}</Badge></li>
				<li><Badge tone="neutral">Arsip {classroom.archive_days} hari</Badge></li>
				{#if classroom.asks_student_number}
					<li><Badge tone="neutral">NIM diminta</Badge></li>
				{/if}
				{#if classroom.role}
					<li>
						<Badge tone="running">
							<span class="sr-only">Peranmu:</span>
							{ROLE_LABELS[classroom.role] ?? classroom.role}
						</Badge>
					</li>
				{/if}
			</ul>
		</section>

		<ClassroomJoinLinkCard {classroom} anchor={LINK_ANCHOR} />

		<section
			class="surface-card flex flex-col gap-2 p-4 sm:p-6"
			aria-labelledby="participants-heading"
			data-testid="participants-card"
		>
			<h3 id="participants-heading" class="text-base font-semibold text-foreground">Peserta</h3>
			<p class="text-sm text-foreground">
				{classroom.participants_count} dari {classroom.max_participants} peserta sudah bergabung.
			</p>
			<p class="text-sm text-muted">
				{LEARN_COPY.participantsLater} Ruang peserta bisa dibuka dari
				<a
					href={classroomsHref()}
					class="font-medium text-primary-dark underline underline-offset-2">halaman Kelas</a
				>.
			</p>
		</section>
	</FormPageLayout>
{/if}
