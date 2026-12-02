<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import type { ClassroomStaff } from '$lib/api/resources/classroom-roster';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import { ROLE_LABELS } from '$lib/features/learn/presentation';
	import { dateInputValue, endOfDayIso } from '$lib/features/learn/presentation';
	import { validateNewEndDate } from '$lib/features/learn/lifecycle';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminDangerZone from '../AdminDangerZone.svelte';
	import AdminTable from '../AdminTable.svelte';
	import DescriptionList from '../DescriptionList.svelte';
	import ReasonDialog from '../ReasonDialog.svelte';
	import { ADMIN_PANEL_COPY } from '../../panel';
	import { createAdminClassroomQuery, createAdminWorkspaceQuery } from '../../queries';
	import { createAdminClassroomMutation } from '../../mutations';
	import {
		ADMIN_CLASSROOM_COPY as COPY,
		adminClassroomErrorText,
		adminClassroomStatus,
		hasNoTeacher,
		isLastTeacherRow,
		teacherCandidates
	} from '../../classrooms';
	import { formatNumber, formatWibDate } from '../../format';

	/**
	 * One class for an admin (ADR-026, slice C6): its facts, its staff, and a warning when it has no
	 * teacher. Appointing a teacher and reopening sit in the title row; ending the class and taking
	 * staff off are in the danger zone and the staff rows. Every action asks for a reason.
	 */
	let { id }: { id: string } = $props();

	const query = createAdminClassroomQuery(() => id);
	const classroom = $derived(query.data);
	const status = $derived(classroom ? adminClassroomStatus(classroom) : null);
	const noTeacher = $derived(classroom ? hasNoTeacher(classroom) : false);
	const canReopen = $derived(Boolean(classroom?.has_ended) && classroom?.status !== 'purged');
	const canAppoint = $derived(classroom?.status !== 'purged');

	type Acting =
		| { kind: 'end' }
		| { kind: 'reopen' }
		| { kind: 'appoint' }
		| { kind: 'revoke'; staff: ClassroomStaff };
	let acting = $state<Acting | null>(null);
	const mutation = createAdminClassroomMutation();

	// Appointing reads the host's members, only once the dialog opens.
	const hostQuery = createAdminWorkspaceQuery(
		() => classroom?.host.id ?? '',
		() => acting?.kind === 'appoint' && Boolean(classroom)
	);
	const candidates = $derived(
		classroom && hostQuery.data ? teacherCandidates(hostQuery.data.members, classroom.staff) : []
	);
	let candidateId = $state('');
	let endsOn = $state('');
	const today = new Date();
	const minDate = dateInputValue(new Date(today.getTime() + 86_400_000));
	const maxDate = dateInputValue(new Date(today.getTime() + 365 * 86_400_000));

	function open(next: Acting) {
		mutation.reset();
		candidateId = '';
		endsOn = '';
		acting = next;
	}

	const fieldsProblem = $derived.by(() => {
		if (acting?.kind === 'appoint') return candidateId ? null : COPY.candidateMissing;
		if (acting?.kind === 'reopen') return validateNewEndDate(endsOn) ? COPY.endsAtMissing : null;
		return null;
	});

	const dialog = $derived.by(() => {
		if (!classroom || !acting) return null;
		switch (acting.kind) {
			case 'end':
				return {
					title: COPY.endTitle,
					subject: classroom.name,
					consequence: COPY.endConsequence,
					confirm: COPY.end,
					destructive: true
				};
			case 'reopen':
				return {
					title: COPY.reopenTitle,
					subject: classroom.name,
					consequence: COPY.reopenConsequence,
					confirm: COPY.reopen,
					destructive: false
				};
			case 'appoint':
				return {
					title: COPY.appointTitle,
					subject: classroom.name,
					consequence: COPY.appointConsequence,
					confirm: COPY.appoint,
					destructive: false
				};
			case 'revoke':
				return {
					title: COPY.revokeTitle,
					subject: `${acting.staff.user.name} (@${acting.staff.user.username}), ${ROLE_LABELS[acting.staff.role] ?? acting.staff.role} di ${classroom.name}`,
					consequence: !isLastTeacherRow(classroom, acting.staff)
						? COPY.revokeConsequence
						: classroom.has_ended
							? COPY.revokeLastEndedConsequence
							: COPY.revokeLastConsequence,
					confirm: COPY.revoke,
					destructive: true
				};
		}
	});

	async function confirm(reason: string) {
		const target = acting;
		if (!target || !classroom) return;
		try {
			switch (target.kind) {
				case 'end':
					await mutation.mutateAsync({ id: classroom.id, action: 'end', reason });
					toast.success(COPY.ended(classroom.name));
					break;
				case 'reopen': {
					const endsAt = endOfDayIso(endsOn);
					if (!endsAt) return;
					await mutation.mutateAsync({
						id: classroom.id,
						action: 'reopen',
						ends_at: endsAt,
						reason
					});
					toast.success(COPY.reopened(classroom.name));
					break;
				}
				case 'appoint': {
					const candidate = candidates.find((item) => String(item.userId) === candidateId);
					if (!candidate) return;
					await mutation.mutateAsync({
						id: classroom.id,
						action: 'appoint',
						user_id: candidate.userId,
						reason
					});
					toast.success(COPY.appointed(candidate.name));
					break;
				}
				case 'revoke':
					await mutation.mutateAsync({
						id: classroom.id,
						action: 'revoke',
						staff_id: target.staff.id,
						reason
					});
					toast.success(COPY.revoked(target.staff.user.name));
					break;
			}
			acting = null;
		} catch {
			// The dialog shows the error from the mutation.
		}
	}

	const steps = $derived(
		classroom
			? [
					{
						id: 'host',
						label: 'Buka tim host',
						href: resolve(`/admin/workspaces/${classroom.host.id}`)
					},
					...(classroom.snapshots_count > 0
						? [
								{
									id: 'metrics',
									label: 'Lihat metrik kelas',
									href: `${resolve('/admin/classrooms/metrics')}?${new URLSearchParams({ classroom_id: classroom.id })}`
								}
							]
						: [])
				]
			: []
	);
</script>

<AdminPageHeader
	title={classroom?.name ?? 'Kelas'}
	documentTitle={classroom ? `${classroom.name} · Kelas` : 'Kelas'}
	crumbs={[
		{ label: COPY.title, href: resolve('/admin/classrooms') },
		{ label: classroom?.name ?? '...' }
	]}
>
	{#snippet actions()}
		{#if classroom}
			{#if canReopen}
				<Button
					variant="secondary"
					size="sm"
					onclick={() => open({ kind: 'reopen' })}
					data-testid="admin-reopen-classroom">{COPY.reopen}</Button
				>
			{/if}
			{#if canAppoint}
				<Button
					variant={noTeacher ? 'primary' : 'secondary'}
					size="sm"
					onclick={() => open({ kind: 'appoint' })}
					data-testid="admin-appoint-teacher">{COPY.appoint}</Button
				>
			{/if}
		{/if}
	{/snippet}
	{#if classroom && status}
		<ul class="flex flex-wrap items-center gap-1.5" aria-label="Fakta kelas">
			<li><Badge tone={status.tone}>{status.label}</Badge></li>
			{#if classroom.ended_by_admin_at}
				<li><Badge tone="warning">Diakhiri admin</Badge></li>
			{/if}
			{#if noTeacher}
				<li><Badge tone="error">Tanpa pengajar</Badge></li>
			{/if}
			{#if classroom.asks_student_number}
				<li><Badge tone="neutral">NIM diminta</Badge></li>
			{/if}
		</ul>
	{/if}
</AdminPageHeader>

{#if query.isError}
	<AdminError error={query.error} what="kelas" onRetry={() => query.refetch()} />
{:else if !classroom}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else}
	{#snippet panel()}
		<PanelNextSteps {steps} />
	{/snippet}
	{#snippet danger()}
		<AdminDangerZone
			body="Mengakhiri kelas menidurkan proyek peserta dan menutup deploy di ruang kelas."
			actions={classroom.has_ended
				? []
				: [{ id: 'end', label: COPY.end, onclick: () => open({ kind: 'end' }) }]}
		/>
	{/snippet}

	<FormPageLayout panelLabel={ADMIN_PANEL_COPY.label} {panel} after={danger}>
		{#if noTeacher}
			<p
				class="rounded-control border border-error/20 bg-error/10 px-4 py-3 text-sm text-foreground"
				role="status"
				data-testid="admin-classroom-no-teacher"
			>
				{COPY.noTeacher}
			</p>
		{/if}

		<DescriptionList
			columns={2}
			items={[
				{ label: 'Tim host', content: hostLink },
				{ label: 'Selesai', value: formatWibDate(classroom.ends_at) },
				{ label: 'Masa arsip', value: `${classroom.archive_days} hari` },
				{
					label: 'Data peserta dihapus',
					value: classroom.purge_at ? formatWibDate(classroom.purge_at) : '-'
				},
				{ label: 'Peserta aktif', value: formatNumber(classroom.participants_count) },
				{ label: 'Undangan hidup', value: formatNumber(classroom.invitations_count) },
				{ label: 'Penugasan', value: formatNumber(classroom.assignments_count) },
				{ label: 'Snapshot tenggat', value: formatNumber(classroom.snapshots_count) },
				...(classroom.ended_by_admin_at
					? [{ label: 'Diakhiri admin', value: formatWibDate(classroom.ended_by_admin_at) }]
					: []),
				{ label: 'Dibuat', value: formatWibDate(classroom.created_at) }
			]}
		/>

		<section aria-labelledby="admin-classroom-staff" class="flex min-w-0 flex-col gap-3">
			<h2 id="admin-classroom-staff" class="text-base">Staf kelas</h2>
			<AdminTable
				caption="Staf kelas"
				columns={[
					{ label: 'Nama' },
					{ label: 'Peran' },
					{ label: 'Sejak' },
					{ label: 'Aksi', srOnly: true }
				]}
				empty={classroom.staff.length === 0}
				emptyTitle="Tidak ada staf"
				emptyText="Tunjuk pengajar dari anggota tim host."
			>
				{#snippet rows()}
					{#each classroom.staff as member (member.id)}
						<tr data-testid="admin-classroom-staff-row">
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/users/${String(member.user.id)}`)}
									class="inline-flex min-h-6 items-center font-medium underline underline-offset-2"
									>{member.user.name}</a
								>
								<p class="text-xs text-muted">@{member.user.username}</p>
							</td>
							<td class="px-4 py-3">{ROLE_LABELS[member.role] ?? member.role}</td>
							<td class="px-4 py-3 whitespace-nowrap">{formatWibDate(member.added_at)}</td>
							<td class="px-4 py-3 text-right">
								<Button
									variant="secondary"
									size="sm"
									class="text-error hover:border-error hover:text-error"
									onclick={() => open({ kind: 'revoke', staff: member })}
									aria-label={`${COPY.revoke} ${member.user.name} dari staf kelas`}
									data-testid="admin-revoke-staff">{COPY.revoke}</Button
								>
							</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
		</section>
	</FormPageLayout>
{/if}

{#snippet hostLink()}
	{#if classroom}
		<a
			href={resolve(`/admin/workspaces/${classroom.host.id}`)}
			class="inline-flex min-h-6 items-center underline underline-offset-2">{classroom.host.name}</a
		>
	{/if}
{/snippet}

<ReasonDialog
	open={acting !== null}
	id="admin-classroom-{acting?.kind ?? 'end'}"
	title={dialog?.title ?? ''}
	subject={dialog?.subject ?? ''}
	consequence={dialog?.consequence ?? ''}
	confirmLabel={dialog?.confirm ?? ''}
	variant={dialog?.destructive ? 'destructive' : 'default'}
	error={mutation.error}
	errorText={adminClassroomErrorText(mutation.error)}
	fields={acting?.kind === 'appoint' || acting?.kind === 'reopen' ? fields : undefined}
	{fieldsProblem}
	unavailable={acting?.kind === 'appoint' && hostQuery.isSuccess && candidates.length === 0
		? noCandidates
		: undefined}
	onConfirm={confirm}
	onCancel={() => {
		mutation.reset();
		acting = null;
	}}
/>

{#snippet noCandidates()}
	<p class="text-sm text-foreground">{COPY.noCandidates}</p>
	{#if classroom}
		<a
			href={resolve(`/admin/workspaces/${classroom.host.id}`)}
			class="inline-flex min-h-6 items-center text-sm underline underline-offset-2">Buka tim host</a
		>
	{/if}
{/snippet}

{#snippet fields({ showErrors }: { showErrors: boolean })}
	{#if acting?.kind === 'appoint'}
		<div class="space-y-1.5">
			<label for="admin-teacher-candidate" class="block text-sm font-medium">
				{COPY.candidateLabel}
			</label>
			{#if hostQuery.isPending}
				<div class="skeleton h-10 w-full" role="status" aria-label="Memuat anggota tim"></div>
			{:else}
				<select
					id="admin-teacher-candidate"
					class="control-input cursor-pointer"
					bind:value={candidateId}
					aria-invalid={showErrors && !candidateId ? 'true' : undefined}
				>
					<option value="">Pilih anggota</option>
					{#each candidates as candidate (candidate.userId)}
						<option value={String(candidate.userId)}>
							{candidate.name} (@{candidate.username})
						</option>
					{/each}
				</select>
			{/if}
		</div>
	{:else if acting?.kind === 'reopen'}
		<div class="space-y-1.5">
			<label for="admin-classroom-ends" class="block text-sm font-medium">
				{COPY.endsAtLabel}
			</label>
			<input
				id="admin-classroom-ends"
				type="date"
				class="control-input max-w-56"
				bind:value={endsOn}
				min={minDate}
				max={maxDate}
				aria-invalid={showErrors && fieldsProblem ? 'true' : undefined}
				aria-describedby="admin-classroom-ends-hint"
			/>
			<p id="admin-classroom-ends-hint" class="text-xs text-foreground/70">{COPY.endsAtHint}</p>
		</div>
	{/if}
{/snippet}
