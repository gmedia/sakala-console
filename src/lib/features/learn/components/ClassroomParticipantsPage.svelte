<script lang="ts">
	// Hrefs come from resolveRoute() in ../routes, plus a query string.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import type { ClassroomParticipant } from '$lib/api/resources/classroom-roster';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Pagination from '$lib/components/ui/Pagination.svelte';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import {
		createRemoveParticipantMutation,
		createResendInvitationMutation,
		createRevokeInvitationMutation
	} from '../mutations';
	import { REMOVE_COPY, removeErrorMessage } from '../lifecycle';
	import { classroomPhase, isTeacher, learnErrorMessage } from '../presentation';
	import { createClassroomParticipantsQuery } from '../queries';
	import {
		PARTICIPANTS_PER_PAGE,
		PARTICIPANT_FILTERS,
		ROSTER_COPY,
		isParticipantStatus,
		participantName,
		rosterErrorMessage,
		seatUsage
	} from '../roster';
	import { JOIN_LINK_ANCHOR, classroomImportHref, classroomParticipantsHref } from '../routes';
	import ClassroomJoinLinkCard from './ClassroomJoinLinkCard.svelte';
	import ParticipantsTable from './ParticipantsTable.svelte';
	import SeatUsageMeter from './SeatUsageMeter.svelte';

	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const workspaces = useActiveWorkspace();
	const teacher = $derived(isTeacher(classroom));
	const running = $derived(classroomPhase(classroom) === 'active');
	const canManage = $derived(teacher && running);
	const usage = $derived(seatUsage(classroom));

	// The filter and page live in the address, so a reload or a shared link shows the same rows.
	const status = $derived.by(() => {
		const value = page.url.searchParams.get('status');
		return isParticipantStatus(value) ? value : '';
	});
	const pageNumber = $derived(Math.max(1, Number(page.url.searchParams.get('page')) || 1));

	const query = createClassroomParticipantsQuery(
		() => classroom.id,
		() => ({ page: pageNumber, status })
	);
	const rows = $derived(query.data?.data ?? []);
	const meta = $derived(query.data?.meta);
	// Filtering helps once the roster is longer than a page, while a filter is on, or once someone
	// was taken out, so the removed rows can be listed apart.
	const showFilter = $derived(
		Boolean(status) ||
			(meta?.total ?? 0) > PARTICIPANTS_PER_PAGE ||
			rows.some((row) => row.status === 'removed')
	);
	const canRemove = $derived(teacher && classroom.status !== 'purged');
	const removeMutation = createRemoveParticipantMutation();
	let removeTarget = $state<ClassroomParticipant | null>(null);
	let removeOpen = $state(false);
	let removeTrigger: HTMLElement | null = null;
	let removeError = $state<string | null>(null);

	function askRemove(row: ClassroomParticipant, trigger: HTMLElement) {
		actionError = null;
		removeError = null;
		removeTarget = row;
		removeTrigger = trigger;
		removeOpen = true;
	}

	async function handleRemove() {
		const row = removeTarget;
		if (!row || busyId) return;
		busyId = row.id;
		removeError = null;
		try {
			await removeMutation.mutateAsync({ classroomId: classroom.id, enrollmentId: row.id });
			// The row stays, now removed, without the button: focus goes to the list's heading.
			removeTrigger = document.getElementById('roster-heading');
			removeOpen = false;
			toast.success(REMOVE_COPY.done(participantName(row)));
		} catch (error) {
			removeError = removeErrorMessage(error);
		} finally {
			busyId = null;
		}
	}

	const resend = createResendInvitationMutation();
	const revoke = createRevokeInvitationMutation();

	let busyId = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let revokeTarget = $state<ClassroomParticipant | null>(null);
	let revokeOpen = $state(false);
	let revokeTrigger: HTMLElement | null = null;

	function navigate(next: { status?: string; page?: number }) {
		const nextStatus = next.status ?? status;
		const nextPage = next.page ?? 1;
		const entries: [string, string][] = [];
		if (nextStatus) entries.push(['status', nextStatus]);
		if (nextPage > 1) entries.push(['page', String(nextPage)]);
		const search = new URLSearchParams(entries).toString();
		void goto(`${classroomParticipantsHref(classroom.id)}${search ? `?${search}` : ''}`, {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	async function handleResend(row: ClassroomParticipant) {
		if (busyId) return;
		busyId = row.id;
		actionError = null;
		try {
			await resend.mutateAsync({ classroomId: classroom.id, invitationId: row.id });
			toast.success(`Undangan untuk ${participantName(row)} dikirim ulang.`);
		} catch (error) {
			actionError = rosterErrorMessage(error, 'resend');
		} finally {
			busyId = null;
		}
	}

	function askRevoke(row: ClassroomParticipant, trigger: HTMLElement) {
		actionError = null;
		revokeTarget = row;
		revokeTrigger = trigger;
		revokeOpen = true;
	}

	async function handleRevoke() {
		const row = revokeTarget;
		if (!row || busyId) return;
		busyId = row.id;
		try {
			await revoke.mutateAsync({ classroomId: classroom.id, invitationId: row.id });
			// The row and its button are gone, so focus lands on the list's heading instead.
			revokeTrigger = document.getElementById('roster-heading');
			revokeOpen = false;
			toast.success(`Undangan untuk ${participantName(row)} dicabut.`);
		} catch (error) {
			revokeOpen = false;
			actionError = rosterErrorMessage(error, 'revoke');
		} finally {
			busyId = null;
		}
	}

	function openSeat(row: ClassroomParticipant) {
		if (!row.seat_workspace_id) return;
		workspaces.select(row.seat_workspace_id);
		void goto(resolve('/projects'));
	}
</script>

{#snippet toolbar()}
	<SeatUsageMeter
		{usage}
		expiredHref={`${classroomParticipantsHref(classroom.id)}?status=expired`}
		class="w-full sm:w-80"
	/>
	{#if canManage}
		<Button href={classroomImportHref(classroom.id)} data-testid="import-roster">Unggah CSV</Button>
	{/if}
{/snippet}

{#snippet controls()}
	<div class="flex min-w-0 flex-col gap-1">
		<label for="participant-status" class="text-xs font-medium text-muted">Status</label>
		<select
			id="participant-status"
			class="control-input w-full cursor-pointer pr-9 sm:w-56"
			value={status}
			onchange={(event) => navigate({ status: event.currentTarget.value })}
			data-testid="participant-status-filter"
		>
			<option value="">Semua</option>
			{#each PARTICIPANT_FILTERS as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
		</select>
	</div>
	{#if meta && meta.total > 0}
		<p class="text-sm text-muted" aria-live="polite" data-testid="participant-count">
			{meta.from}–{meta.to} dari {meta.total} baris
		</p>
	{/if}
{/snippet}

<ListPageLayout {toolbar} controls={showFilter ? controls : undefined}>
	<ClassroomJoinLinkCard {classroom} anchor={JOIN_LINK_ANCHOR} headingLevel={2} />

	<section class="flex min-w-0 flex-col gap-3" aria-labelledby="roster-heading">
		<h2
			id="roster-heading"
			tabindex="-1"
			class="text-base font-semibold text-foreground outline-none"
		>
			Daftar peserta
		</h2>

		{#if actionError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
				data-testid="roster-action-error"
			>
				{actionError}
			</p>
		{/if}

		{#if query.isPending}
			<div class="flex flex-col gap-2" role="status" aria-label="Memuat peserta">
				<div class="skeleton h-12 w-full"></div>
				<div class="skeleton h-12 w-full"></div>
				<div class="skeleton h-12 w-full"></div>
			</div>
		{:else if query.isError}
			<div class="flex flex-wrap items-center gap-3" role="alert">
				<p class="text-sm text-error">
					{learnErrorMessage(query.error, 'load', 'Daftar peserta belum bisa dimuat.')}
				</p>
				<Button variant="secondary" size="sm" onclick={() => query.refetch()}>Coba lagi</Button>
			</div>
		{:else if rows.length === 0}
			<EmptyState
				icon={ClassroomIcon}
				tone="muted"
				title={status ? ROSTER_COPY.emptyFilterTitle : ROSTER_COPY.emptyTitle}
				description={status ? ROSTER_COPY.emptyFilterBody : ROSTER_COPY.emptyBody}
				class="py-10 sm:py-12"
			>
				{#snippet action()}
					{#if status}
						<Button variant="secondary" onclick={() => navigate({ status: '' })}
							>Tampilkan semua</Button
						>
					{:else if canManage}
						<Button href={classroomImportHref(classroom.id)} variant="secondary">Unggah CSV</Button>
					{/if}
				{/snippet}
			</EmptyState>
		{:else}
			<ParticipantsTable
				{rows}
				showStudentNumber={classroom.asks_student_number}
				{canManage}
				{busyId}
				fetching={query.isPlaceholderData}
				onResend={handleResend}
				onRevoke={askRevoke}
				onOpenSeat={openSeat}
				{canRemove}
				onRemove={askRemove}
			/>
			{#if meta}
				<Pagination
					currentPage={meta.current_page}
					totalPages={meta.last_page}
					disabled={query.isFetching}
					onPageChange={(next) => navigate({ page: next })}
				/>
			{/if}
		{/if}
	</section>
</ListPageLayout>

<Dialog
	bind:open={revokeOpen}
	variant="destructive"
	title={`Cabut undangan untuk ${revokeTarget ? participantName(revokeTarget) : 'peserta ini'}?`}
	confirmLabel={revoke.isPending ? 'Mencabut...' : 'Cabut undangan'}
	loading={revoke.isPending}
	returnFocus={() => revokeTrigger}
	onConfirm={handleRevoke}
>
	<p class="text-sm text-foreground" data-testid="revoke-invitation-dialog">
		Tautan di email undangan langsung tidak berlaku dan tempatnya kosong lagi. Nama, email, dan NIM
		dari CSV ikut dihapus.
	</p>
</Dialog>

<Dialog
	bind:open={removeOpen}
	variant="destructive"
	title={REMOVE_COPY.title(removeTarget ? participantName(removeTarget) : 'peserta ini')}
	confirmLabel={removeMutation.isPending ? REMOVE_COPY.busy : REMOVE_COPY.action}
	loading={removeMutation.isPending}
	returnFocus={() => removeTrigger}
	onConfirm={handleRemove}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="remove-participant-dialog">
		<ul class="list-disc space-y-1 pl-5">
			{#each REMOVE_COPY.consequences as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
		{#if removeError}
			<p role="alert" class="rounded-control border border-error/20 bg-error/10 px-3 py-2">
				{removeError}
			</p>
		{/if}
	</div>
</Dialog>
