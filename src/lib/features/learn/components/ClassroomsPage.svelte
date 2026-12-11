<script lang="ts">
	// Every link here comes from routes.ts, which resolves it.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Plus from 'phosphor-svelte/lib/Plus';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { buttonClasses } from '$lib/components/ui/button-classes';
	import { formatDate } from '$lib/utils/date';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { classroomStageBadges } from '../lifecycle';
	import { limitsWorkspaceId, projectCountLabel } from '$lib/features/workspaces/presentation';
	import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
	import {
		LEARN_COPY,
		ROLE_LABELS,
		canCreateClassroom,
		classroomQuota,
		isClassroomFull,
		isStaff,
		learnEnabled,
		learnErrorMessage,
		participantsLabel,
		quotaLabel
	} from '../presentation';
	import { createClassroomsQuery } from '../queries';
	import { classroomHref, newClassroomHref } from '../routes';

	const workspaces = useActiveWorkspace();
	const active = $derived(workspaces.active);
	const isTeam = $derived(active?.type === 'team');

	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(active),
		() => ({ enabled: Boolean(active) })
	);
	const limits = $derived(limitsQuery.data);
	const enabled = $derived(learnEnabled(limits));
	const classroomsQuery = createClassroomsQuery(
		() => (isTeam ? (active?.id ?? null) : null),
		() => ({ enabled })
	);
	const classrooms = $derived(classroomsQuery.data ?? []);
	const quota = $derived(classroomQuota(limits));
	const canCreate = $derived(canCreateClassroom(active?.role));
	const closed = $derived(quota?.max === 0);

	// Class seats this user reads as staff. They are kept out of the switcher, so they open here.
	const seats = $derived(
		workspaces.workspaces.filter(
			(workspace) => workspace.type === 'class_seat' && workspace.role === 'viewer'
		)
	);

	const loading = $derived(
		!workspaces.isSettled ||
			(active && limitsQuery.isPending) ||
			(isTeam && enabled && classroomsQuery.isPending)
	);

	function openSeat(id: string) {
		workspaces.select(id);
		void goto(resolve('/projects'));
	}
</script>

{#snippet createLink()}
	<a
		href={newClassroomHref()}
		class={buttonClasses('primary', 'md', '')}
		data-testid="create-classroom"
	>
		<Plus size={16} weight="bold" aria-hidden="true" />
		{LEARN_COPY.create}
	</a>
{/snippet}

{#snippet seatList()}
	{#if enabled && seats.length > 0}
		<section class="flex flex-col gap-3" aria-labelledby="seats-heading" data-testid="staff-seats">
			<div class="flex flex-col gap-1">
				<h2 id="seats-heading" class="text-base font-semibold text-foreground">
					{LEARN_COPY.seatsTitle} ({seats.length})
				</h2>
				<p class="text-sm text-muted">{LEARN_COPY.seatsIntro}</p>
			</div>
			<ul
				class="surface-card flex flex-col divide-y divide-border"
				aria-label={LEARN_COPY.seatsTitle}
			>
				{#each seats as seat (seat.id)}
					<li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
						<div class="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
							<span class="min-w-0 font-medium wrap-anywhere text-foreground">{seat.name}</span>
							<span class="text-xs text-muted">{projectCountLabel(seat.projects_count)}</span>
						</div>
						<Button
							variant="secondary"
							size="sm"
							onclick={() => openSeat(seat.id)}
							aria-label={`${LEARN_COPY.openSeat} ${seat.name}`}
						>
							{LEARN_COPY.openSeat}
						</Button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	{#if loading}
		<div class="flex flex-col gap-3" role="status" aria-label="Memuat kelas">
			<div class="skeleton h-12 w-full"></div>
			<div class="skeleton h-24 w-full"></div>
		</div>
	{:else if !active}
		<ErrorBlock
			title="Workspace belum bisa dimuat"
			description="Kelas milik workspace tim, jadi daftar ini menunggu daftar workspace kamu. Muat ulang halaman."
			onRetry={() => location.reload()}
		/>
	{:else if limitsQuery.isError}
		<ErrorBlock
			title="Kelas belum bisa dimuat"
			description="Batas workspace belum bisa dibaca, jadi Console belum tahu apakah kelas tersedia. Muat ulang halaman."
			onRetry={() => limitsQuery.refetch()}
		/>
	{:else if !enabled}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title={LEARN_COPY.disabledTitle}
			description={LEARN_COPY.disabledBody}
		/>
	{:else if !isTeam}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title="Kelas ada di workspace tim"
			description="Pilih workspace tim yang dibuka untuk kelas lewat pemilih workspace."
		/>
	{:else if classroomsQuery.isError}
		<ErrorBlock
			title="Kelas belum bisa dimuat"
			description={learnErrorMessage(
				classroomsQuery.error,
				'load',
				'Daftar kelas belum bisa dimuat. Muat ulang halaman.'
			)}
			onRetry={() => classroomsQuery.refetch()}
		/>
	{:else if classrooms.length === 0 && closed}
		<div data-testid="classrooms-closed">
			<EmptyState
				icon={ClassroomIcon}
				tone="muted"
				title={LEARN_COPY.closedTitle}
				description={LEARN_COPY.closedBody}
			/>
		</div>
	{:else if classrooms.length === 0}
		<EmptyState
			icon={ClassroomIcon}
			tone={canCreate ? 'neutral' : 'muted'}
			title={LEARN_COPY.emptyTitle}
			description={LEARN_COPY.emptyBody}
			action={canCreate && !quota?.reached ? createLink : undefined}
		/>
	{:else}
		{#snippet toolbar()}
			<div class="flex min-w-0 flex-1 basis-64 flex-col gap-2">
				{#if quota}
					<p class="flex flex-wrap items-center gap-2">
						<Badge tone={quota.reached ? 'warning' : 'neutral'}>
							<span data-testid="classroom-quota">{quotaLabel(quota)}</span>
						</Badge>
					</p>
				{/if}
				{#if canCreate && quota?.reached}
					<p class="text-sm text-foreground" data-testid="classroom-quota-reached">
						Batas kelas workspace ini sudah tercapai. Hapus kelas yang tidak dipakai, atau minta
						admin Sakala menaikkan batasnya.
					</p>
				{/if}
			</div>
			{#if canCreate && !quota?.reached}
				<div class="shrink-0">{@render createLink()}</div>
			{/if}
		{/snippet}
		<ListPageLayout {toolbar}>
			<ul class="flex flex-col gap-3" aria-label="Daftar kelas" data-testid="classroom-list">
				{#each classrooms as classroom (classroom.id)}
					<li
						class="surface-card relative flex min-w-0 flex-col gap-2 p-4 transition-colors sm:p-5 {isStaff(
							classroom
						)
							? 'focus-within:border-primary hover:border-primary'
							: ''}"
						data-testid="classroom-row"
					>
						<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
							{#if isStaff(classroom)}
								<a
									href={classroomHref(classroom.id)}
									class="min-w-0 text-base font-semibold wrap-anywhere text-foreground after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
								>
									{classroom.name}
								</a>
							{:else}
								<span class="min-w-0 text-base font-semibold wrap-anywhere text-foreground">
									{classroom.name}
								</span>
							{/if}
							{#each classroomStageBadges(classroom) as badge (badge.key)}
								<Badge tone={badge.tone}>{badge.label}</Badge>
							{/each}
						</div>
						<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
							<span class={isClassroomFull(classroom) ? 'font-medium text-warning' : ''}>
								{participantsLabel(classroom)}
							</span>
							<span>Selesai {formatDate(classroom.ends_at)}</span>
							{#if classroom.role}
								<span>{ROLE_LABELS[classroom.role] ?? classroom.role}</span>
							{:else}
								<span>{LEARN_COPY.notStaff}</span>
							{/if}
						</p>
					</li>
				{/each}
			</ul>
		</ListPageLayout>
	{/if}

	{@render seatList()}
</div>
