<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import UserPlus from 'phosphor-svelte/lib/UserPlus';
	import UsersThree from 'phosphor-svelte/lib/UsersThree';
	import type { WorkspaceInvitation, WorkspaceMember } from '$lib/api/resources/workspaces';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import InlineEditButton from '$lib/components/ui/InlineEditButton.svelte';
	import InlineRenameForm from '$lib/components/ui/InlineRenameForm.svelte';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { formatDate } from '$lib/utils/date';
	import { useActiveWorkspace } from '../access.svelte';
	import {
		createDeleteWorkspaceMutation,
		createInviteMutation,
		createLeaveWorkspaceMutation,
		createRenameWorkspaceMutation,
		createRevokeInvitationMutation
	} from '../mutations';
	import { limitBadgeLabel, workspaceLimitRows } from '../limits';
	import { WORKSPACE_NAME_MAX_LENGTH, WORKSPACE_PAGE_COPY as COPY } from '../panel';
	import {
		ROLE_DESCRIPTIONS,
		ROLE_LABELS,
		canManageWorkspace,
		deleteGuard,
		isClassSeat,
		leaveGuard,
		limitsWorkspaceId,
		memberGuard,
		workspaceCountsLabel,
		workspaceErrorMessage
	} from '../presentation';
	import {
		createWorkspaceInvitationsQuery,
		createWorkspaceLimitsQuery,
		createWorkspaceMembersQuery
	} from '../queries';
	import ChangeRoleDialog from './ChangeRoleDialog.svelte';
	import CreateWorkspaceDialog from './CreateWorkspaceDialog.svelte';
	import InviteMemberDialog from './InviteMemberDialog.svelte';
	import RemoveMemberDialog from './RemoveMemberDialog.svelte';
	import WorkspacePanel from './WorkspacePanel.svelte';
	import { LEARN_COPY } from '$lib/features/learn/presentation';
	import { usageAvailable } from '$lib/features/usage/periods';
	import { workspaceUsageHref } from '$lib/features/usage/routes';
	import WorkspaceNav from './WorkspaceNav.svelte';

	let { workspaceId }: { workspaceId: string } = $props();

	const userQuery = useCurrentUser();
	const workspaces = useActiveWorkspace();
	const workspace = $derived(workspaces.workspaces.find((item) => item.id === workspaceId) ?? null);
	const isTeam = $derived(workspace?.type === 'team');
	// A class seat (ADR-026) has members too, but the class manages them: nothing here changes it.
	const isSeat = $derived(isClassSeat(workspace));
	const isOwner = $derived(isTeam && canManageWorkspace(workspace?.role));

	const membersQuery = createWorkspaceMembersQuery(() => (isTeam || isSeat ? workspaceId : null));
	const invitationsQuery = createWorkspaceInvitationsQuery(
		() => workspaceId,
		() => isTeam && isOwner
	);
	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(workspace),
		() => ({
			enabled: Boolean(workspace)
		})
	);

	const members = $derived(membersQuery.data ?? []);
	const invitations = $derived(invitationsQuery.data ?? []);
	const myId = $derived(userQuery.data?.id);
	const leaveBlocked = $derived(leaveGuard(workspace?.role, members));
	const deleteBlocked = $derived(
		deleteGuard(
			limitsQuery.data?.quotas.current_projects_count,
			limitsQuery.data?.learn?.current_classrooms_count
		)
	);
	const limitRows = $derived(limitsQuery.data ? workspaceLimitRows(limitsQuery.data) : []);

	const showUsage = $derived(usageAvailable(limitsQuery.data));
	const isPersonal = $derived(workspace?.type === 'personal');

	// A personal workspace has no members to show, but emails about its limits link here: open what
	// they are about. An API without usage keeps the explanation below.
	$effect(() => {
		if (isPersonal && showUsage) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveRoute() output
			void goto(workspaceUsageHref(workspaceId), { replaceState: true });
		}
	});

	const RENAME_EDITOR_ID = 'workspace-rename';
	const renameMutation = createRenameWorkspaceMutation();

	// Renaming is rare and one field, so it opens in place under the name instead of a card.
	let renaming = $state(false);
	let renameTrigger = $state<HTMLElement | null>(null);

	async function closeRename() {
		renaming = false;
		await tick();
		renameTrigger?.focus();
	}

	let inviteOpen = $state(false);
	let createOpen = $state(false);
	let roleTarget = $state<WorkspaceMember | null>(null);
	let roleOpen = $state(false);
	let removeTarget = $state<WorkspaceMember | null>(null);
	let removeOpen = $state(false);
	let revokeTarget = $state<WorkspaceInvitation | null>(null);
	let revokeOpen = $state(false);
	let leaveOpen = $state(false);
	let deleteOpen = $state(false);
	let lastTrigger: HTMLElement | null = null;

	const revokeMutation = createRevokeInvitationMutation(() => workspaceId);
	const resendMutation = createInviteMutation(() => workspaceId);
	const leaveMutation = createLeaveWorkspaceMutation();
	const deleteMutation = createDeleteWorkspaceMutation();

	let revokeError = $state<string | null>(null);
	let leaveError = $state<string | null>(null);
	let deleteError = $state<string | null>(null);
	let busy = false;

	function remember(event: Event) {
		lastTrigger = event.currentTarget as HTMLElement;
	}

	function openRole(event: Event, member: WorkspaceMember) {
		remember(event);
		roleTarget = member;
		roleOpen = true;
	}

	function openRemove(event: Event, member: WorkspaceMember) {
		remember(event);
		removeTarget = member;
		removeOpen = true;
	}

	function openRevoke(event: Event, invitation: WorkspaceInvitation) {
		remember(event);
		revokeTarget = invitation;
		revokeError = null;
		revokeOpen = true;
	}

	const isExpired = (invitation: WorkspaceInvitation) =>
		new Date(invitation.expires_at).getTime() <= Date.now();
	const hasExpired = $derived(invitations.some(isExpired));

	/** The invitation being sent again, for its button's state. */
	let resendingId = $state<string | null>(null);

	// Inviting the same address again is how the API renews an invitation: a new link and expiry,
	// with the same role, and the old one closed. Nobody has to type the address again.
	async function handleResend(invitation: WorkspaceInvitation) {
		if (resendingId) return;
		resendingId = invitation.id;
		try {
			const renewed = await resendMutation.mutateAsync({
				email: invitation.email,
				role: invitation.role
			});
			toast.success(
				`Undangan baru dikirim ke ${renewed.email}, berlaku sampai ${formatDate(renewed.expires_at)}.`
			);
		} catch (error) {
			toast.error(
				workspaceErrorMessage(error, `Undangan untuk ${invitation.email} belum terkirim.`)
			);
		} finally {
			resendingId = null;
		}
	}

	async function handleRevoke() {
		if (busy || !revokeTarget) return;
		busy = true;
		revokeError = null;
		try {
			await revokeMutation.mutateAsync(revokeTarget.id);
			revokeOpen = false;
			toast.success(`Undangan untuk ${revokeTarget.email} dibatalkan.`);
		} catch (error) {
			revokeError = workspaceErrorMessage(error, 'Undangan belum bisa dibatalkan.');
		} finally {
			busy = false;
		}
	}

	// Leaving or deleting ends access here. The mutation already forgot the workspace and made the
	// personal one active (see forget.ts), so this page has nothing left to show.
	function backToPersonal() {
		void goto(resolve('/projects'), { replaceState: true });
	}

	async function handleLeave() {
		if (busy || !workspace) return;
		busy = true;
		leaveError = null;
		const name = workspace.name;
		try {
			await leaveMutation.mutateAsync(workspaceId);
			leaveOpen = false;
			toast.success(`Kamu sudah keluar dari ${name}.`);
			backToPersonal();
		} catch (error) {
			leaveError = workspaceErrorMessage(error, 'Kamu belum bisa keluar dari workspace ini.');
		} finally {
			busy = false;
		}
	}

	async function handleDelete() {
		if (busy || !workspace) return;
		busy = true;
		deleteError = null;
		const name = workspace.name;
		try {
			await deleteMutation.mutateAsync(workspaceId);
			deleteOpen = false;
			toast.success(`Workspace ${name} dihapus.`);
			backToPersonal();
		} catch (error) {
			deleteError = workspaceErrorMessage(error, 'Workspace belum bisa dihapus.');
		} finally {
			busy = false;
		}
	}

	const initials = (name: string) =>
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('');
</script>

{#snippet errorNote(message: string | null)}
	{#if message}
		<p
			role="alert"
			class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
		>
			{message}
		</p>
	{/if}
{/snippet}

{#if !workspaces.isSettled || (isPersonal && (limitsQuery.isPending || showUsage))}
	<div class="flex flex-col gap-4" role="status" aria-label="Memuat workspace">
		<div class="skeleton h-10 w-1/3"></div>
		<div class="skeleton h-40 w-full"></div>
	</div>
{:else if !workspace}
	<EmptyState
		icon={UsersThree}
		tone="muted"
		title="Workspace tidak ditemukan"
		description="Workspace ini mungkin sudah dihapus, atau kamu bukan anggotanya lagi."
	>
		{#snippet action()}
			<Button href={resolve('/projects')} variant="secondary">Kembali ke proyek</Button>
		{/snippet}
	</EmptyState>
{:else if workspace.type === 'personal'}
	<EmptyState
		icon={UsersThree}
		title="Workspace pribadi tidak punya anggota"
		description="Proyek di workspace pribadi hanya bisa dibuka olehmu. Buat workspace tim untuk mengerjakan proyek bersama orang lain."
	>
		{#snippet action()}
			<Button onclick={() => (createOpen = true)}>Buat workspace tim</Button>
		{/snippet}
	</EmptyState>
	<CreateWorkspaceDialog bind:open={createOpen} />
{:else}
	{#snippet panel()}
		<WorkspacePanel limits={limitsQuery.data} />
	{/snippet}

	{#snippet danger()}
		<!-- The page's danger zone (docs/UI_GUIDELINES.md): one row each, the reason under a button
		     that cannot be used yet. -->
		<div
			class="flex min-w-0 flex-col divide-y divide-error/20 rounded-card border border-error/30 bg-surface"
			data-testid="workspace-danger-zone"
		>
			<section class="flex min-w-0 flex-col gap-3 p-4 sm:p-5" aria-labelledby="leave-heading">
				<div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
					<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
						<h2 id="leave-heading" class="text-base text-error-dark">{COPY.leaveTitle}</h2>
						<p class="text-sm text-foreground">{COPY.leaveBody}</p>
					</div>
					<Button
						variant="secondary"
						size="sm"
						disabled={Boolean(leaveBlocked)}
						aria-describedby={leaveBlocked ? 'leave-blocked' : undefined}
						onclick={(event) => {
							remember(event);
							leaveError = null;
							leaveOpen = true;
						}}
					>
						Keluar dari workspace
					</Button>
				</div>
				{#if leaveBlocked}
					<p id="leave-blocked" class="text-sm text-foreground" data-testid="leave-blocked">
						{leaveBlocked}
					</p>
				{/if}
			</section>
			{#if isOwner}
				<section class="flex min-w-0 flex-col gap-3 p-4 sm:p-5" aria-labelledby="delete-heading">
					<div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
						<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
							<h2 id="delete-heading" class="text-base text-error-dark">{COPY.deleteTitle}</h2>
							<p class="text-sm text-foreground">{COPY.deleteBody}</p>
						</div>
						<Button
							variant="danger"
							size="sm"
							disabled={Boolean(deleteBlocked)}
							aria-describedby={deleteBlocked ? 'delete-blocked' : undefined}
							onclick={(event) => {
								remember(event);
								deleteError = null;
								deleteOpen = true;
							}}
						>
							Hapus workspace
						</Button>
					</div>
					{#if deleteBlocked}
						<p id="delete-blocked" class="text-sm text-foreground" data-testid="delete-blocked">
							{deleteBlocked}
						</p>
					{/if}
				</section>
			{/if}
		</div>
	{/snippet}

	<!-- The form template: the workspace's people left, how roles and limits work right, leaving and
	     deleting last on every screen. -->
	<FormPageLayout panelLabel={COPY.panelLabel} {panel} after={isSeat ? undefined : danger}>
		<section class="flex min-w-0 flex-col gap-2" aria-labelledby="workspace-title">
			<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
				<h2
					id="workspace-title"
					class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				>
					{workspace.name}
				</h2>
				{#if isOwner}
					<InlineEditButton
						subject="nama workspace"
						expanded={renaming}
						controls={RENAME_EDITOR_ID}
						onclick={() => (renaming = !renaming)}
						bind:ref={renameTrigger}
						testid="edit-workspace-name"
					/>
				{/if}
			</div>
			{#if renaming}
				<InlineRenameForm
					id={RENAME_EDITOR_ID}
					label="Nama workspace"
					hint={COPY.renameHint(workspace.slug)}
					value={workspace.name}
					maxLength={WORKSPACE_NAME_MAX_LENGTH}
					noun="workspace"
					save={(name) => renameMutation.mutateAsync({ workspaceId: workspace.id, name })}
					errorMessage={(error) => workspaceErrorMessage(error, COPY.renameFallback)}
					onClose={closeRename}
					testid="workspace-rename"
				/>
			{/if}
			<p
				class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted"
				data-testid="workspace-facts"
			>
				<Badge tone={workspace.role === 'owner' ? 'running' : 'neutral'}>
					<span class="sr-only">{COPY.yourRole}</span>
					{ROLE_LABELS[workspace.role]}
				</Badge>
				{#if isSeat}
					<Badge tone="info">{LEARN_COPY.seatBadge}</Badge>
					<span class="text-foreground">{LEARN_COPY.seatType}</span>
				{:else}
					<span class="text-foreground">{COPY.team}</span>
				{/if}
				<span aria-hidden="true">·</span>
				{#if limitsQuery.data}
					<span data-testid="limit-profile">
						{limitsQuery.data.limit_profile
							? COPY.profile(limitsQuery.data.limit_profile.name)
							: COPY.defaultProfile}
					</span>
				{:else}
					<span data-testid="workspace-counts">{workspaceCountsLabel(workspace)}</span>
				{/if}
			</p>
			{#if limitsQuery.isPending}
				<div
					class="skeleton h-6 w-64 max-w-full"
					role="status"
					aria-label={COPY.loadingLimits}
				></div>
			{:else if limitRows.length > 0}
				<ul
					class="flex flex-wrap items-center gap-1.5"
					aria-label={COPY.quotasLabel}
					data-testid="workspace-quotas"
				>
					{#each limitRows as row (row.label)}
						<li>
							<Badge tone={row.reached ? 'warning' : 'neutral'}>
								{limitBadgeLabel(row)}{#if row.reached}, {COPY.full}{/if}
							</Badge>
						</li>
					{/each}
				</ul>
			{/if}
			{#if showUsage}
				<WorkspaceNav {workspaceId} current="members" />
			{/if}
		</section>

		{#if isSeat}
			<p class="text-sm text-muted" data-testid="seat-managed-note">{LEARN_COPY.seatManaged}</p>
		{/if}
		{#if workspace.role === 'viewer'}
			<p class="text-sm text-muted" data-testid="viewer-note">
				Kamu pengamat di workspace ini. {ROLE_DESCRIPTIONS.viewer}
			</p>
		{/if}

		<section class="surface-card flex flex-col gap-4 p-4 sm:p-6" aria-labelledby="members-heading">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h3 id="members-heading" class="text-base font-semibold text-foreground">
					Anggota{members.length ? ` (${members.length})` : ''}
				</h3>
				{#if isOwner}
					<Button size="sm" onclick={() => (inviteOpen = true)}>
						<UserPlus size={16} aria-hidden="true" />
						Undang anggota
					</Button>
				{/if}
			</div>

			{#if membersQuery.isPending}
				<div class="skeleton h-24 w-full" role="status" aria-label="Memuat anggota"></div>
			{:else if membersQuery.isError}
				<div class="flex flex-wrap items-center gap-3" role="alert">
					<p class="text-sm text-error">
						{workspaceErrorMessage(membersQuery.error, 'Daftar anggota belum bisa dimuat.')}
					</p>
					<Button variant="secondary" size="sm" onclick={() => membersQuery.refetch()}
						>Coba lagi</Button
					>
				</div>
			{:else}
				<ul class="divide-y divide-border border-t border-border" data-testid="member-list">
					{#each members as member (member.id)}
						{@const guard = memberGuard(member, members)}
						{@const isSelf = member.user.id === myId}
						<li class="flex flex-wrap items-center gap-3 py-3" data-testid="member-row">
							{#if member.user.avatar_url}
								<img
									src={member.user.avatar_url}
									alt=""
									class="size-9 shrink-0 rounded-full object-cover ring-1 ring-border"
								/>
							{:else}
								<span
									class="flex size-9 shrink-0 items-center justify-center rounded-full bg-background-soft text-sm font-semibold text-foreground"
									aria-hidden="true"
								>
									{initials(member.user.name)}
								</span>
							{/if}
							<div class="flex min-w-0 flex-1 basis-48 flex-col">
								<span class="truncate text-sm font-medium text-foreground">
									{member.user.name}
									{#if isSelf}<span class="font-normal text-muted">(kamu)</span>{/if}
								</span>
								<span class="truncate text-xs text-muted">
									@{member.user.username}{member.user.email ? ` · ${member.user.email}` : ''}
								</span>
							</div>
							<Badge tone={member.role === 'owner' ? 'running' : 'neutral'}>
								{ROLE_LABELS[member.role]}
							</Badge>
							{#if isOwner}
								<div class="flex gap-2">
									<Button
										variant="secondary"
										size="sm"
										aria-label={`Ubah peran ${member.user.name}`}
										onclick={(event) => openRole(event, member)}
									>
										Ubah peran
									</Button>
									{#if !isSelf}
										<Button
											variant="secondary"
											size="sm"
											disabled={guard.isLastOwner}
											aria-label={`Keluarkan ${member.user.name}`}
											title={guard.reason ?? undefined}
											onclick={(event) => openRemove(event, member)}
										>
											Keluarkan
										</Button>
									{/if}
								</div>
							{/if}
							{#if isOwner && guard.isLastOwner}
								<p class="basis-full text-xs text-muted" data-testid="last-owner-note">
									{isSelf ? COPY.selfLastOwner : guard.reason}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if isOwner}
			<section
				class="surface-card flex flex-col gap-4 p-4 sm:p-6"
				aria-labelledby="invitations-heading"
			>
				<h3 id="invitations-heading" class="text-base font-semibold text-foreground">
					Undangan tertunda
				</h3>
				{#if invitationsQuery.isPending}
					<div class="skeleton h-16 w-full" role="status" aria-label="Memuat undangan"></div>
				{:else if invitationsQuery.isError}
					<div class="flex flex-wrap items-center gap-3" role="alert">
						<p class="text-sm text-error">
							{workspaceErrorMessage(invitationsQuery.error, 'Undangan belum bisa dimuat.')}
						</p>
						<Button variant="secondary" size="sm" onclick={() => invitationsQuery.refetch()}>
							Coba lagi
						</Button>
					</div>
				{:else if invitations.length === 0}
					<p class="text-sm text-muted">{COPY.noInvitations}</p>
				{:else}
					<ul class="divide-y divide-border border-t border-border" data-testid="invitation-list">
						{#each invitations as invitation (invitation.id)}
							{@const expired = isExpired(invitation)}
							<li class="flex flex-wrap items-center gap-3 py-3" data-testid="invitation-row">
								<div class="flex min-w-0 flex-1 basis-48 flex-col">
									<span class="truncate text-sm font-medium text-foreground"
										>{invitation.email}</span
									>
									<span class="text-xs text-muted">
										{ROLE_LABELS[invitation.role]}
										{#if invitation.invited_by}· diundang {invitation.invited_by.name}{/if}
										·
										<time
											datetime={invitation.expires_at}
											title={formatDate(invitation.expires_at)}
										>
											{expired
												? 'kedaluwarsa'
												: `berlaku sampai ${formatDate(invitation.expires_at)}`}
										</time>
									</span>
								</div>
								{#if expired}
									<Badge tone="warning">Kedaluwarsa</Badge>
								{/if}
								<div class="flex gap-2">
									{#if expired}
										<Button
											variant="secondary"
											size="sm"
											disabled={resendingId !== null}
											aria-busy={resendingId === invitation.id}
											aria-label={`Kirim ulang undangan untuk ${invitation.email}`}
											onclick={() => handleResend(invitation)}
										>
											{resendingId === invitation.id ? 'Mengirim...' : 'Kirim ulang'}
										</Button>
									{/if}
									<Button
										variant={expired ? 'ghost' : 'secondary'}
										size="sm"
										aria-label={`${expired ? 'Hapus' : 'Batalkan'} undangan untuk ${invitation.email}`}
										onclick={(event) => openRevoke(event, invitation)}
									>
										{expired ? 'Hapus' : 'Batalkan'}
									</Button>
								</div>
							</li>
						{/each}
					</ul>
					{#if hasExpired}
						<p class="text-sm text-muted">{COPY.expiredNote}</p>
					{/if}
				{/if}
			</section>
		{/if}
	</FormPageLayout>

	{#if isOwner}
		<InviteMemberDialog
			bind:open={inviteOpen}
			{workspaceId}
			workspaceName={workspace.name}
			memberEmails={members.map((member) => member.user.email)}
		/>
		<ChangeRoleDialog
			bind:open={roleOpen}
			{workspaceId}
			member={roleTarget}
			isLastOwner={roleTarget ? memberGuard(roleTarget, members).isLastOwner : false}
			isSelf={roleTarget?.user.id === myId}
			returnFocus={() => lastTrigger}
		/>
		<RemoveMemberDialog
			bind:open={removeOpen}
			{workspaceId}
			workspaceName={workspace.name}
			member={removeTarget}
			returnFocus={() => lastTrigger}
		/>
		<Dialog
			bind:open={revokeOpen}
			variant="destructive"
			title="Batalkan undangan?"
			confirmLabel={revokeMutation.isPending ? 'Membatalkan...' : 'Batalkan undangan'}
			cancelLabel="Kembali"
			loading={revokeMutation.isPending}
			returnFocus={() => lastTrigger}
			onConfirm={handleRevoke}
		>
			<div class="flex flex-col gap-3 text-sm text-foreground">
				<p>
					Tautan yang dikirim ke {revokeTarget?.email ?? 'email ini'} tidak bisa dipakai lagi. Kamu bisa
					mengundangnya lagi kapan saja.
				</p>
				{@render errorNote(revokeError)}
			</div>
		</Dialog>
		<Dialog
			bind:open={deleteOpen}
			variant="destructive"
			title={`Hapus ${workspace.name}?`}
			confirmLabel={deleteMutation.isPending ? 'Menghapus...' : 'Hapus workspace'}
			loading={deleteMutation.isPending}
			returnFocus={() => lastTrigger}
			onConfirm={handleDelete}
		>
			<div class="flex flex-col gap-3 text-sm text-foreground">
				<p>
					Semua anggota kehilangan akses dan undangan yang tertunda dibatalkan. Ini tidak bisa
					dibatalkan.
				</p>
				{@render errorNote(deleteError)}
			</div>
		</Dialog>
	{/if}

	<Dialog
		bind:open={leaveOpen}
		variant="destructive"
		title={`Keluar dari ${workspace.name}?`}
		confirmLabel={leaveMutation.isPending ? 'Keluar...' : 'Keluar'}
		cancelLabel="Tetap di sini"
		loading={leaveMutation.isPending}
		returnFocus={() => lastTrigger}
		onConfirm={handleLeave}
	>
		<div class="flex flex-col gap-3 text-sm text-foreground">
			<p>
				Kamu langsung kehilangan akses ke proyek di workspace ini. Untuk kembali, kamu perlu
				undangan baru.
			</p>
			{@render errorNote(leaveError)}
		</div>
	</Dialog>
{/if}
