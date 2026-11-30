<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import UserPlus from 'phosphor-svelte/lib/UserPlus';
	import { toast } from 'svelte-sonner';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import type { ClassroomStaff, ClassroomStaffRole } from '$lib/api/resources/classroom-roster';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { createWorkspaceMembersQuery } from '$lib/features/workspaces/queries';
	import { initialsOf } from '$lib/features/projects/project-avatar';
	import {
		createAddStaffMutation,
		createChangeStaffRoleMutation,
		createRemoveStaffMutation
	} from '../mutations';
	import { ROLE_LABELS, isTeacher } from '../presentation';
	import { createClassroomStaffQuery } from '../queries';
	import {
		STAFF_COPY,
		isLastTeacher,
		staffCandidates,
		staffErrorMessage,
		type StaffCandidate
	} from '../roster';
	import StaffRoleOptions from './StaffRoleOptions.svelte';

	/**
	 * The class's teachers and mentors. Teachers add someone from the host team, change a role, or
	 * remove one; a mentor reads the same list without the buttons. The class always keeps a teacher.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const teacher = $derived(isTeacher(classroom));
	const userQuery = useCurrentUser();
	const myId = $derived(userQuery.data?.id);
	const staffQuery = createClassroomStaffQuery(() => classroom.id);
	const staff = $derived(staffQuery.data ?? []);

	const addStaff = createAddStaffMutation();
	const changeRole = createChangeStaffRoleMutation();
	const removeStaff = createRemoveStaffMutation();

	// Adding: the host's members who are not staff yet. Read only once the dialog opens.
	let addOpen = $state(false);
	const membersQuery = createWorkspaceMembersQuery(() =>
		addOpen ? classroom.host_workspace_id : null
	);
	const candidates = $derived(staffCandidates(membersQuery.data ?? [], staff));
	let selectedUserId = $state('');
	let addRole = $state<ClassroomStaffRole>('mentor');
	let addError = $state<string | null>(null);
	let addTrigger = $state<HTMLElement | null>(null);
	const selected = $derived<StaffCandidate | undefined>(
		candidates.find((candidate) => String(candidate.userId) === selectedUserId)
	);
	const addDisabled = $derived<Partial<Record<ClassroomStaffRole, string>>>(
		selected && !selected.canTeach ? { teacher: STAFF_COPY.viewerCannotTeach } : {}
	);

	/** A viewer of the host can only mentor: the choice moves off Pengajar when one is picked. */
	function pickMember() {
		const picked = candidates.find((candidate) => String(candidate.userId) === selectedUserId);
		if (picked && !picked.canTeach) addRole = 'mentor';
	}

	function openAdd() {
		selectedUserId = '';
		addRole = 'mentor';
		addError = null;
		addOpen = true;
	}

	async function submitAdd() {
		if (addStaff.isPending) return;
		if (!selected) {
			addError = 'Pilih anggota tim yang ditambahkan.';
			document.getElementById('staff-member')?.focus();
			return;
		}
		addError = null;
		try {
			await addStaff.mutateAsync({
				classroomId: classroom.id,
				userId: selected.userId,
				role: addRole
			});
			addOpen = false;
			toast.success(`${selected.name} sekarang ${ROLE_LABELS[addRole].toLowerCase()} kelas ini.`);
		} catch (error) {
			addError = staffErrorMessage(error, 'Staf belum ditambahkan. Coba lagi.');
		}
	}

	// Changing a role.
	let roleTarget = $state<ClassroomStaff | null>(null);
	let roleOpen = $state(false);
	let role = $state<ClassroomStaffRole>('mentor');
	let roleError = $state<string | null>(null);
	let rowTrigger: HTMLElement | null = null;
	const roleDisabled = $derived<Partial<Record<ClassroomStaffRole, string>>>(
		roleTarget && isLastTeacher(roleTarget, staff) ? { mentor: STAFF_COPY.lastTeacher } : {}
	);

	function openRole(row: ClassroomStaff, trigger: HTMLElement) {
		roleTarget = row;
		role = row.role === 'teacher' ? 'teacher' : 'mentor';
		roleError = null;
		rowTrigger = trigger;
		roleOpen = true;
	}

	async function submitRole() {
		const row = roleTarget;
		if (!row || changeRole.isPending) return;
		if (row.role === role) {
			roleOpen = false;
			return;
		}
		roleError = null;
		try {
			await changeRole.mutateAsync({ classroomId: classroom.id, staffId: row.id, role });
			roleOpen = false;
			toast.success(`Peran ${row.user.name} sekarang ${ROLE_LABELS[role].toLowerCase()}.`);
		} catch (error) {
			roleError = staffErrorMessage(error, 'Peran belum diubah. Coba lagi.');
		}
	}

	// Removing.
	let removeTarget = $state<ClassroomStaff | null>(null);
	let removeOpen = $state(false);
	let removeError = $state<string | null>(null);
	const removingSelf = $derived(removeTarget !== null && removeTarget.user.id === myId);

	function openRemove(row: ClassroomStaff, trigger: HTMLElement) {
		removeTarget = row;
		removeError = null;
		rowTrigger = trigger;
		removeOpen = true;
	}

	async function submitRemove() {
		const row = removeTarget;
		if (!row || removeStaff.isPending) return;
		removeError = null;
		const self = row.user.id === myId;
		try {
			await removeStaff.mutateAsync({ classroomId: classroom.id, staffId: row.id });
			// The row and its button are gone, so focus lands on the card's heading instead.
			rowTrigger = document.getElementById('staff-heading');
			removeOpen = false;
			if (self) {
				toast.success(`Kamu bukan staf ${classroom.name} lagi.`);
				await goto(resolve('/kelas'));
				return;
			}
			toast.success(`${row.user.name} dicabut dari staf kelas.`);
		} catch (error) {
			removeError = staffErrorMessage(error, 'Staf belum dicabut. Coba lagi.');
		}
	}
</script>

<section
	class="surface-card flex flex-col gap-4 p-4 sm:p-6"
	aria-labelledby="staff-heading"
	data-testid="staff-card"
>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2
			id="staff-heading"
			tabindex="-1"
			class="text-base font-semibold text-foreground outline-none"
		>
			Staf kelas{staff.length ? ` (${staff.length})` : ''}
		</h2>
		{#if teacher}
			<Button size="sm" bind:ref={addTrigger} onclick={openAdd} data-testid="add-staff">
				<UserPlus size={16} aria-hidden="true" />
				Tambah staf
			</Button>
		{/if}
	</div>

	{#if staffQuery.isPending}
		<div class="skeleton h-24 w-full" role="status" aria-label="Memuat staf"></div>
	{:else if staffQuery.isError}
		<div class="flex flex-wrap items-center gap-3" role="alert">
			<p class="text-sm text-error">
				{staffErrorMessage(staffQuery.error, 'Daftar staf belum bisa dimuat.')}
			</p>
			<Button variant="secondary" size="sm" onclick={() => staffQuery.refetch()}>Coba lagi</Button>
		</div>
	{:else}
		<ul class="divide-y divide-border border-t border-border" data-testid="staff-list">
			{#each staff as row (row.id)}
				{@const self = row.user.id === myId}
				{@const last = isLastTeacher(row, staff)}
				<li class="flex flex-wrap items-center gap-3 py-3" data-testid="staff-row">
					{#if row.user.avatar_url}
						<img
							src={row.user.avatar_url}
							alt=""
							class="size-9 shrink-0 rounded-full object-cover ring-1 ring-border"
						/>
					{:else}
						<span
							class="flex size-9 shrink-0 items-center justify-center rounded-full bg-background-soft text-sm font-semibold text-foreground"
							aria-hidden="true"
						>
							{initialsOf(row.user.name) ?? '?'}
						</span>
					{/if}
					<div class="flex min-w-0 flex-1 basis-40 flex-col">
						<span class="truncate text-sm font-medium text-foreground">
							<bdi>{row.user.name}</bdi>
							{#if self}<span class="font-normal text-muted">(kamu)</span>{/if}
						</span>
						<span class="truncate text-xs text-muted">@{row.user.username}</span>
					</div>
					<Badge tone={row.role === 'teacher' ? 'running' : 'neutral'}>
						{ROLE_LABELS[row.role] ?? row.role}
					</Badge>
					{#if teacher}
						<div class="flex gap-2">
							<Button
								variant="secondary"
								size="sm"
								aria-label={`Ubah peran ${row.user.name}`}
								onclick={(event) => openRole(row, event.currentTarget)}
								data-testid="change-staff-role"
							>
								Ubah peran
							</Button>
							<Button
								variant="ghost"
								size="sm"
								disabled={last}
								aria-describedby={last ? `last-teacher-${row.id}` : undefined}
								aria-label={`Cabut ${row.user.name} dari staf`}
								onclick={(event) => openRemove(row, event.currentTarget)}
								data-testid="remove-staff"
							>
								Cabut
							</Button>
						</div>
						{#if last}
							<p id={`last-teacher-${row.id}`} class="basis-full text-xs text-muted">
								{STAFF_COPY.lastTeacher}
							</p>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
		{#if !teacher}
			<p class="text-sm text-muted" data-testid="staff-read-only">{STAFF_COPY.readOnly}</p>
		{/if}
	{/if}

	<LearnMore topic="peran staf kelas">
		<p>
			Pengajar mengelola peserta, undangan, staf, dan kelas; mentor hanya melihat. Keduanya membuka
			proyek, deployment, dan log peserta sebagai viewer, tanpa nilai secret atau credential
			database.
		</p>
		<p>
			Staf dipilih dari anggota tim tempat kelas ini berada. Pengajar harus pemilik atau anggota
			tim; viewer tim hanya bisa menjadi mentor.
		</p>
	</LearnMore>
</section>

<Dialog
	bind:open={addOpen}
	title="Tambah staf kelas"
	confirmLabel={addStaff.isPending ? 'Menambahkan...' : 'Tambah staf'}
	loading={addStaff.isPending}
	hideConfirm={membersQuery.isSuccess && candidates.length === 0}
	returnFocus={() => addTrigger}
	onConfirm={submitAdd}
	class="max-w-lg"
>
	<div class="flex flex-col gap-4" data-testid="add-staff-dialog">
		{#if membersQuery.isPending}
			<div class="skeleton h-20 w-full" role="status" aria-label="Memuat anggota tim"></div>
		{:else if membersQuery.isError}
			<p role="alert" class="text-sm text-error">
				Anggota tim belum bisa dimuat. Tutup, lalu coba lagi.
			</p>
		{:else if candidates.length === 0}
			<p class="text-sm text-foreground" data-testid="no-staff-candidates">
				{STAFF_COPY.noCandidates}
			</p>
			<Button
				href={resolve(`/workspaces/${classroom.host_workspace_id}`)}
				variant="secondary"
				size="sm"
				class="w-fit">Buka anggota tim</Button
			>
		{:else}
			<div class="flex flex-col gap-1.5">
				<label for="staff-member" class="text-sm font-medium text-foreground">Anggota tim</label>
				<select
					id="staff-member"
					class="control-input w-full cursor-pointer pr-9"
					bind:value={selectedUserId}
					onchange={pickMember}
					aria-invalid={addError && !selected ? 'true' : undefined}
					data-testid="staff-member"
				>
					<option value="" disabled>Pilih orang</option>
					{#each candidates as candidate (candidate.userId)}
						<option value={String(candidate.userId)}>
							{candidate.name} (@{candidate.username}){candidate.canTeach ? '' : ' · viewer tim'}
						</option>
					{/each}
				</select>
			</div>
			<StaffRoleOptions name="add-staff-role" bind:value={addRole} disabled={addDisabled} />
		{/if}
		{#if addError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
			>
				{addError}
			</p>
		{/if}
	</div>
</Dialog>

<Dialog
	bind:open={roleOpen}
	title={`Ubah peran ${roleTarget?.user.name ?? ''}`.trim()}
	confirmLabel={changeRole.isPending ? 'Menyimpan...' : 'Simpan peran'}
	loading={changeRole.isPending}
	initialFocus="cancel"
	returnFocus={() => rowTrigger}
	onConfirm={submitRole}
	class="max-w-lg"
>
	<div class="flex flex-col gap-3">
		<StaffRoleOptions name="staff-role" bind:value={role} disabled={roleDisabled} />
		{#if roleTarget && roleTarget.user.id === myId && role === 'mentor' && roleTarget.role === 'teacher'}
			<p
				class="rounded-control border border-warning/40 bg-accent-soft p-3 text-sm text-foreground"
			>
				Setelah ini kamu tidak bisa lagi mengubah peserta, undangan, atau staf kelas ini.
			</p>
		{/if}
		{#if roleError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
			>
				{roleError}
			</p>
		{/if}
	</div>
</Dialog>

<Dialog
	bind:open={removeOpen}
	variant="destructive"
	title={removingSelf
		? 'Keluar dari staf kelas?'
		: `Cabut ${removeTarget?.user.name ?? 'staf'} dari staf?`}
	confirmLabel={removeStaff.isPending ? 'Mencabut...' : removingSelf ? 'Keluar dari staf' : 'Cabut'}
	loading={removeStaff.isPending}
	returnFocus={() => rowTrigger}
	onConfirm={submitRemove}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="remove-staff-dialog">
		<p>
			{removingSelf ? 'Kamu' : (removeTarget?.user.name ?? 'Orang ini')} langsung kehilangan akses ke
			kelas ini dan ke ruang peserta-nya. Keanggotaan di tim tidak berubah.
		</p>
		{#if removeError}
			<p role="alert" class="rounded-control border border-error/20 bg-error/10 px-3 py-2">
				{removeError}
			</p>
		{/if}
	</div>
</Dialog>
