<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import StepUpDialog from '$lib/features/two-factor/components/StepUpDialog.svelte';
	import { createTwoFactorStatusQuery } from '$lib/features/two-factor/queries';
	import { createStepUp, StepUpCancelledError } from '$lib/features/two-factor/step-up.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import DescriptionList from '../DescriptionList.svelte';
	import ReasonDialog from '../ReasonDialog.svelte';
	import LimitProfileDialog from '../LimitProfileDialog.svelte';
	import AdminQuotaSummary from '../AdminQuotaSummary.svelte';
	import AdminEditButton from '../AdminEditButton.svelte';
	import AdminDangerZone from '../AdminDangerZone.svelte';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import { ADMIN_PANEL_COPY, deriveAdminUserSteps } from '../../panel';
	import AuditEventList from '../AuditEventList.svelte';
	import { createAdminUserQuery, createLimitProfileOptionsQuery } from '../../queries';
	import {
		createAssignLimitProfileMutation,
		createResetTwoFactorMutation,
		createUserRoleMutation,
		createUserTeamLimitMutation
	} from '../../mutations';
	import {
		MEMBER_ROLE_LABELS,
		ROLE_LABELS,
		WORKSPACE_TYPE_LABELS,
		formatNumber,
		formatWibDate,
		formatWibDateTime,
		onboardingSourceLabel
	} from '../../format';
	import { useListUrl } from '../../list-url.svelte';
	import { ASSIGN_PROFILE_PARAM } from '../../return-to';
	import { ADMIN_TWO_FACTOR_COPY as TWO_FACTOR } from '../../two-factor-copy';
	import { claimDateText, claimDetail, claimStatusView } from '../../campus';

	let { id }: { id: string } = $props();

	const query = createAdminUserQuery(() => id);
	const currentUser = useCurrentUser();
	const detail = $derived(query.data);
	const user = $derived(detail?.user);
	const isSelf = $derived(user !== undefined && currentUser.data?.id === user.id);

	const roleMutation = createUserRoleMutation();
	const resetTwoFactorMutation = createResetTwoFactorMutation();
	/** A role change and a reset ask the admin to confirm who they are when the login is old. */
	const stepUp = createStepUp();
	/** `available`: this server offers it, and then admins must have it. `AdminGuard` reads it. */
	const twoFactorHere = createTwoFactorStatusQuery(() => false);
	const teamLimitMutation = createUserTeamLimitMutation();
	const profileMutation = createAssignLimitProfileMutation();

	type DialogKind = 'role' | 'reset-two-factor' | 'team-limit' | 'profile' | null;
	let dialog = $state<DialogKind>(null);
	let dialogError = $state<unknown>(null);

	let teamLimitDefault = $state(true);
	// A number input binds a number (or null when empty), so never call string methods on it.
	let teamLimitValue = $state<string | number | null>('');
	let initialProfileId = $state<string | null>(null);

	const profilesQuery = createLimitProfileOptionsQuery(() => dialog === 'profile');

	function open(kind: Exclude<DialogKind, null>, preselect: string | null = null) {
		dialogError = null;
		if (kind === 'team-limit') {
			teamLimitDefault = user?.max_owned_teams === null;
			teamLimitValue = user?.max_owned_teams?.toString() ?? '';
		}
		initialProfileId = preselect;
		dialog = kind;
	}

	// Coming back from "Profil batas" with a new profile: open the dialog with it chosen.
	const url = useListUrl();
	$effect(() => {
		const created = url.search.get(ASSIGN_PROFILE_PARAM);
		if (!created || !user) return;
		open('profile', created);
		url.update({ [ASSIGN_PROFILE_PARAM]: null }, { replace: true });
	});

	async function run(action: () => Promise<unknown>, success: string) {
		dialogError = null;
		try {
			await stepUp.run(action);
			dialog = null;
			toast.success(success);
		} catch (error) {
			// Closed without confirming: the dialog behind it keeps its reason and waits.
			if (!(error instanceof StepUpCancelledError)) dialogError = error;
		}
	}

	const subject = $derived(user ? `${user.name} (@${user.username})` : '');
	const promoting = $derived(user?.role !== 'admin');
	const steps = $derived(detail ? deriveAdminUserSteps(detail) : []);
	const canResetTwoFactor = $derived(
		user?.two_factor_enabled === true && user.role !== 'admin' && !isSelf
	);
	const twoFactorNote = $derived(
		user?.two_factor_enabled === true && user.role === 'admin' && !isSelf
			? TWO_FACTOR.resetAdminFirst
			: null
	);
	const dangerActions = $derived.by(() => {
		if (user && !promoting && !isSelf) {
			return [{ id: 'revoke-admin', label: 'Cabut peran admin', onclick: () => open('role') }];
		}
		return canResetTwoFactor
			? [
					{
						id: 'reset-two-factor',
						label: TWO_FACTOR.reset,
						onclick: () => open('reset-two-factor')
					}
				]
			: [];
	});
	const teamLimitText = $derived(String(teamLimitValue ?? '').trim());
	const teamLimitInvalid = $derived(
		!teamLimitDefault &&
			!(/^\d+$/.test(teamLimitText) && Number(teamLimitText) >= 0 && Number(teamLimitText) <= 1000)
	);
</script>

<AdminPageHeader
	title={user?.name ?? 'Pengguna'}
	documentTitle={user ? `${user.name} · Pengguna` : 'Pengguna'}
	crumbs={[{ label: 'Pengguna', href: resolve('/admin/users') }, { label: user?.name ?? '...' }]}
>
	{#if user && detail}
		<div class="flex flex-col gap-2">
			<div class="flex flex-wrap items-center gap-2 text-sm text-muted">
				<span>@{user.username}</span>
				<Badge tone={user.role === 'admin' ? 'running' : 'neutral'}
					>{ROLE_LABELS[user.role] ?? user.role}</Badge
				>
				{#if !user.email_verified}<Badge tone="warning">Email belum terverifikasi</Badge>{/if}
			</div>
			{#if detail.personal_workspace_quota}
				<AdminQuotaSummary
					quota={detail.personal_workspace_quota}
					defaultLabel="Default pribadi"
					onEditProfile={() => open('profile')}
				/>
			{:else}
				<div class="flex flex-wrap items-center gap-2 text-sm text-muted">
					<span>Akun ini belum punya workspace pribadi.</span>
					<AdminEditButton subject="profil batas" onclick={() => open('profile')} />
				</div>
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		{#if user && promoting}
			<Button onclick={() => open('role')}>Jadikan admin</Button>
		{/if}
	{/snippet}
</AdminPageHeader>

{#if query.isError}
	<AdminError error={query.error} what="pengguna" onRetry={() => query.refetch()} />
{:else if !detail || !user}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else}
	{#snippet panel()}
		<PanelNextSteps {steps} />
	{/snippet}

	{#snippet danger()}
		<AdminDangerZone
			body={canResetTwoFactor
				? TWO_FACTOR.resetZone
				: 'Akun ini kehilangan akses ke area admin di permintaan berikutnya.'}
			actions={dangerActions}
			note={twoFactorNote}
		/>
	{/snippet}

	{#snippet userEmail()}
		<BreakableUrl text={user.email} />
	{/snippet}

	<FormPageLayout
		panelLabel={ADMIN_PANEL_COPY.label}
		{panel}
		after={dangerActions.length || twoFactorNote ? danger : undefined}
	>
		<DescriptionList
			columns={2}
			items={[
				{ label: 'Email', content: userEmail },
				{ label: 'Terdaftar', value: formatWibDateTime(user.created_at) },
				{
					label: 'Terakhir masuk',
					value: user.last_login_at ? formatWibDateTime(user.last_login_at) : 'Belum pernah'
				},
				...(user.two_factor_enabled === undefined
					? []
					: [
							{
								label: TWO_FACTOR.name,
								value: !user.two_factor_enabled
									? TWO_FACTOR.off
									: user.two_factor_enabled_at
										? TWO_FACTOR.onSince(formatWibDate(user.two_factor_enabled_at))
										: TWO_FACTOR.on
							}
						]),
				{
					label: 'Onboarding',
					value: user.onboarding_completed_at
						? `Selesai ${formatWibDateTime(user.onboarding_completed_at)}`
						: 'Belum selesai'
				},
				{ label: 'Tahu Sakala dari', value: onboardingSourceLabel(user.onboarding_source) },
				{ label: 'Proyek yang dibuat', value: formatNumber(user.created_projects_count ?? 0) },
				{ label: 'Tim yang dimiliki', content: ownedTeams }
			]}
		/>

		{#if detail.campus_verification}
			{@const claim = detail.campus_verification}
			{@const claimNote = claimDetail(claim)}
			<section aria-labelledby="campus-heading" class="flex flex-col gap-3">
				<h2 id="campus-heading" class="text-base">Verifikasi kampus</h2>
				<DescriptionList
					columns={2}
					items={[
						{ label: 'Status', content: campusStatus },
						{ label: 'Email kampus', content: campusEmail },
						{ label: 'Institusi', value: claim.institution_domain, mono: true },
						{ label: 'Tanggal', value: claimDateText(claim) },
						...(claimNote ? [{ label: 'Catatan', value: claimNote }] : [])
					]}
				/>
			</section>
			{#snippet campusEmail()}
				{#if claim.email}<BreakableUrl text={claim.email} />{:else}-{/if}
			{/snippet}
			{#snippet campusStatus()}
				{@const view = claimStatusView(claim.status)}
				<Badge tone={view.tone}>{view.label}</Badge>
			{/snippet}
		{/if}
		<section aria-labelledby="workspaces-heading" class="flex flex-col gap-3">
			<h2 id="workspaces-heading" class="text-base">Workspace</h2>
			<AdminTable
				caption="Workspace pengguna ini"
				columns={[
					{ label: 'Workspace' },
					{ label: 'Tipe' },
					{ label: 'Peran' },
					{ label: 'Proyek', class: 'text-right' },
					{ label: 'Profil batas' }
				]}
				empty={detail.workspaces.length === 0}
				emptyTitle="Belum ada workspace"
			>
				{#snippet rows()}
					{#each detail.workspaces as workspace (workspace.id)}
						<tr>
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/workspaces/${workspace.id}`)}
									class="inline-flex min-h-6 items-center font-medium underline underline-offset-2"
									>{workspace.name}</a
								>
								<p class="text-xs text-muted">{workspace.slug}</p>
							</td>
							<td class="px-4 py-3">{WORKSPACE_TYPE_LABELS[workspace.type] ?? workspace.type}</td>
							<td class="px-4 py-3"
								>{workspace.role ? (MEMBER_ROLE_LABELS[workspace.role] ?? workspace.role) : '-'}</td
							>
							<td class="px-4 py-3 text-right tabular-nums"
								>{formatNumber(workspace.projects_count)}</td
							>
							<td class="px-4 py-3">{workspace.limit_profile?.name ?? 'Default'}</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
		</section>

		<section aria-labelledby="audit-heading" class="flex flex-col gap-3">
			<div>
				<h2 id="audit-heading" class="text-base">Aktivitas terbaru</h2>
				<p class="text-sm text-muted">20 terakhir, sebagai pelaku atau subjek.</p>
			</div>
			<AuditEventList events={detail.recent_audit_events} />
		</section>
	</FormPageLayout>

	{#snippet ownedTeams()}
		<span class="inline-flex flex-wrap items-center justify-end gap-1">
			{formatNumber(detail.owned_teams_count)} dari {detail.effective_max_owned_teams === null
				? 'tanpa batas'
				: formatNumber(detail.effective_max_owned_teams)}{user.max_owned_teams === null
				? ' (default)'
				: ''}
			<AdminEditButton subject="batas tim" onclick={() => open('team-limit')} />
		</span>
	{/snippet}

	<ReasonDialog
		open={dialog === 'role'}
		id="user-role"
		title={promoting ? 'Jadikan admin?' : 'Cabut peran admin?'}
		{subject}
		consequence={promoting
			? 'Akun ini bisa membuka area admin: melihat semua pengguna dan proyek, menghentikan atau menangguhkan proyek, dan mengatur batas.' +
				(twoFactorHere.data?.available && user.two_factor_enabled === false
					? ` ${TWO_FACTOR.promoteWithout}`
					: '')
			: 'Akun ini kehilangan akses ke area admin di permintaan berikutnya. Proyek dan workspace-nya tidak berubah.'}
		confirmLabel={promoting ? 'Jadikan admin' : 'Cabut peran admin'}
		variant={promoting ? 'default' : 'destructive'}
		error={dialogError}
		onCancel={() => (dialog = null)}
		onConfirm={(reason) =>
			run(
				() => roleMutation.mutateAsync({ id: user.id, role: promoting ? 'admin' : 'user', reason }),
				promoting ? `${user.name} sekarang admin.` : `Peran admin ${user.name} dicabut.`
			)}
	/>

	<ReasonDialog
		open={dialog === 'reset-two-factor'}
		id="user-reset-two-factor"
		title={TWO_FACTOR.resetTitle}
		{subject}
		consequence={TWO_FACTOR.resetConsequence}
		confirmLabel={TWO_FACTOR.reset}
		variant="destructive"
		reasonHint={TWO_FACTOR.resetReasonHint}
		readFirst
		error={dialogError}
		onCancel={() => (dialog = null)}
		onConfirm={(reason) =>
			run(
				() => resetTwoFactorMutation.mutateAsync({ id: user.id, reason }),
				TWO_FACTOR.resetDone(user.name)
			)}
	>
		{#snippet fields()}
			<ul class="flex list-outside list-disc flex-col gap-1.5 pl-5 text-sm text-foreground">
				{#each TWO_FACTOR.resetEffects as effect (effect)}
					<li>{effect}</li>
				{/each}
			</ul>
			<section
				aria-labelledby="reset-two-factor-verify"
				class="flex flex-col gap-2 rounded-control border border-warning/40 bg-surface px-4 py-3"
				data-testid="reset-two-factor-verify"
			>
				<h3 id="reset-two-factor-verify" class="font-sans text-sm font-semibold text-foreground">
					{TWO_FACTOR.verifyTitle}
				</h3>
				<ol class="flex list-outside list-decimal flex-col gap-1.5 pl-5 text-sm text-foreground">
					{#each TWO_FACTOR.verify(user.email_verified_at) as step (step)}
						<li>{step}</li>
					{/each}
				</ol>
			</section>
		{/snippet}
	</ReasonDialog>

	<ReasonDialog
		open={dialog === 'team-limit'}
		id="user-team-limit"
		title="Ubah batas tim"
		{subject}
		consequence={`Berapa tim yang boleh dimiliki akun ini sebagai owner. Sekarang ${formatNumber(detail.owned_teams_count)} tim. Batas di bawah itu hanya menahan tim baru, tim yang ada tetap.`}
		confirmLabel="Simpan batas"
		error={dialogError}
		fieldsProblem={teamLimitInvalid
			? 'Isi jumlah tim maksimal dengan bilangan bulat 0 sampai 1.000, atau centang batas default.'
			: null}
		onCancel={() => (dialog = null)}
		onConfirm={(reason) =>
			run(
				() =>
					teamLimitMutation.mutateAsync({
						id: user.id,
						max_owned_teams: teamLimitDefault ? null : Number(teamLimitText),
						reason
					}),
				'Batas tim disimpan.'
			)}
	>
		{#snippet fields({ showErrors })}
			{@const showLimitError = teamLimitInvalid && (showErrors || teamLimitText !== '')}
			<label class="flex items-center gap-3 text-sm font-medium">
				<input type="checkbox" class="size-5" bind:checked={teamLimitDefault} />
				Pakai batas default dari konfigurasi
			</label>
			{#if !teamLimitDefault}
				<div class="space-y-1.5">
					<label for="team-limit-value" class="block text-sm font-medium">Jumlah tim maksimal</label
					>
					<input
						id="team-limit-value"
						type="number"
						min="0"
						max="1000"
						inputmode="numeric"
						class="control-input"
						bind:value={teamLimitValue}
						aria-invalid={showLimitError ? 'true' : undefined}
						aria-describedby="team-limit-hint"
					/>
					<p
						id="team-limit-hint"
						class="text-xs {showLimitError ? 'text-error-base' : 'text-foreground/70'}"
					>
						{showLimitError
							? 'Isi bilangan bulat 0 sampai 1.000. Angka 0 berarti akun ini tidak boleh membuat tim.'
							: 'Bilangan bulat 0 sampai 1.000.'}
					</p>
				</div>
			{/if}
		{/snippet}
	</ReasonDialog>

	<LimitProfileDialog
		open={dialog === 'profile'}
		id="user-profile"
		subject={`Workspace pribadi ${subject}`}
		consequence="Batas baru langsung berlaku. Batas yang sudah terlewati tidak dibatalkan; batas yang lebih rendah hanya menahan proyek dan deployment baru."
		defaultLabel="Default pribadi"
		defaultLimits={detail.personal_workspace_quota?.limit_profile
			? null
			: (detail.personal_workspace_quota?.limits ?? null)}
		currentProfileId={detail.personal_workspace_quota?.limit_profile?.id ?? null}
		{initialProfileId}
		profiles={profilesQuery.data?.data}
		profilesLoading={!profilesQuery.isError &&
			(profilesQuery.isPending ||
				(profilesQuery.isFetching && profilesQuery.data?.data.length === 0))}
		profilesError={profilesQuery.isError}
		onRetryProfiles={() => profilesQuery.refetch()}
		returnTo={{ kind: 'users', id: String(user.id) }}
		error={dialogError}
		onCancel={() => (dialog = null)}
		onConfirm={(profileId, reason) =>
			run(
				() =>
					profileMutation.mutateAsync({
						target: { kind: 'user', id: user.id },
						limit_profile_id: profileId,
						reason
					}),
				'Profil batas disimpan.'
			)}
	/>
{/if}

<StepUpDialog controller={stepUp} returnTo={resolve(`/admin/users/${id}`)} />
