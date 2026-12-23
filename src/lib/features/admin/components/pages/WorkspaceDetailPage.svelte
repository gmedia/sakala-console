<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import LimitProfileDialog from '../LimitProfileDialog.svelte';
	import AdminQuotaSummary from '../AdminQuotaSummary.svelte';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import { ADMIN_PANEL_COPY, deriveAdminWorkspaceSteps } from '../../panel';
	import { createAdminWorkspaceQuery, createLimitProfileOptionsQuery } from '../../queries';
	import { createAssignLimitProfileMutation } from '../../mutations';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import { usageAvailable } from '$lib/features/usage/periods';
	import { useListUrl } from '../../list-url.svelte';
	import { ASSIGN_PROFILE_PARAM } from '../../return-to';
	import {
		MEMBER_ROLE_LABELS,
		WORKSPACE_TYPE_LABELS,
		formatWibDate,
		projectStatus,
		runtimeStatus
	} from '../../format';

	let { id }: { id: string } = $props();

	const query = createAdminWorkspaceQuery(() => id);
	const detail = $derived(query.data);
	const workspace = $derived(detail?.workspace);

	const mutation = createAssignLimitProfileMutation();
	let dialogOpen = $state(false);
	let dialogError = $state<unknown>(null);
	let initialProfileId = $state<string | null>(null);
	const profilesQuery = createLimitProfileOptionsQuery(() => dialogOpen);

	function openDialog(preselect: string | null = null) {
		dialogError = null;
		initialProfileId = preselect;
		dialogOpen = true;
	}

	// Coming back from "Profil batas" with a new profile: open the dialog with it chosen.
	const url = useListUrl();
	$effect(() => {
		const created = url.search.get(ASSIGN_PROFILE_PARAM);
		if (!created || !workspace) return;
		openDialog(created);
		url.update({ [ASSIGN_PROFILE_PARAM]: null }, { replace: true });
	});

	async function save(profileId: string | null, reason: string) {
		if (!workspace) return;
		dialogError = null;
		try {
			await mutation.mutateAsync({
				target: { kind: 'workspace', id: workspace.id },
				limit_profile_id: profileId,
				reason
			});
			dialogOpen = false;
			toast.success('Profil batas disimpan.');
		} catch (error) {
			dialogError = error;
		}
	}

	// The admin menu already reads these; they say whether this API reports usage.
	const limitsQuery = createPilotLimitsQuery();
	const steps = $derived(
		detail ? deriveAdminWorkspaceSteps(detail, usageAvailable(limitsQuery.data)) : []
	);
	const defaultLabel = $derived(workspace?.type === 'team' ? 'Default tim' : 'Default pribadi');
</script>

<AdminPageHeader
	title={workspace?.name ?? 'Workspace'}
	documentTitle={workspace ? `${workspace.name} · Workspace` : 'Workspace'}
	crumbs={[
		{ label: 'Workspace', href: resolve('/admin/workspaces') },
		{ label: workspace?.name ?? '...' }
	]}
>
	{#if workspace && detail}
		<div class="flex flex-col gap-2">
			<div class="flex flex-wrap items-center gap-2 text-sm text-muted">
				<span>{workspace.slug}</span>
				<Badge tone={workspace.type === 'team' ? 'running' : 'neutral'}
					>{WORKSPACE_TYPE_LABELS[workspace.type] ?? workspace.type}</Badge
				>
				{#if workspace.personal_user}
					<a
						href={resolve(`/admin/users/${String(workspace.personal_user.id)}`)}
						class="inline-flex min-h-6 items-center underline underline-offset-2"
						>Milik @{workspace.personal_user.username}</a
					>
				{/if}
			</div>
			<AdminQuotaSummary quota={detail.quota} {defaultLabel} onEditProfile={() => openDialog()} />
		</div>
	{/if}
</AdminPageHeader>

{#if query.isError}
	<AdminError error={query.error} what="workspace" onRetry={() => query.refetch()} />
{:else if !detail || !workspace}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else}
	{#snippet panel()}
		<PanelNextSteps {steps} />
	{/snippet}

	<FormPageLayout panelLabel={ADMIN_PANEL_COPY.label} {panel}>
		<section aria-labelledby="ws-members" class="flex min-w-0 flex-col gap-3">
			<h2 id="ws-members" class="text-base">Anggota</h2>
			<AdminTable
				caption="Anggota workspace"
				columns={[
					{ label: 'Nama' },
					{ label: 'Email' },
					{ label: 'Peran' },
					{ label: 'Bergabung' }
				]}
				empty={detail.members.length === 0}
				emptyTitle="Belum ada anggota"
			>
				{#snippet rows()}
					{#each detail.members as member (member.id)}
						<tr>
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/users/${String(member.user.id)}`)}
									class="inline-flex min-h-6 items-center font-medium underline underline-offset-2"
									>{member.user.name}</a
								>
								<p class="text-xs text-muted">@{member.user.username}</p>
							</td>
							<td class="px-4 py-3 wrap-break-word"><BreakableUrl text={member.user.email} /></td>
							<td class="px-4 py-3">{MEMBER_ROLE_LABELS[member.role] ?? member.role}</td>
							<td class="px-4 py-3 whitespace-nowrap">{formatWibDate(member.joined_at)}</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
		</section>

		<section aria-labelledby="ws-projects" class="flex flex-col gap-3">
			<h2 id="ws-projects" class="text-base">Proyek</h2>
			<AdminTable
				caption="Proyek workspace"
				columns={[
					{ label: 'Proyek' },
					{ label: 'Runtime' },
					{ label: 'Status' },
					{ label: 'Dibuat' }
				]}
				empty={detail.projects.length === 0}
				emptyTitle="Workspace ini belum punya proyek"
			>
				{#snippet rows()}
					{#each detail.projects as project (project.id)}
						{@const runtime = runtimeStatus(project.runtime_status)}
						{@const status = projectStatus(project.status)}
						<tr>
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/projects/${project.id}`)}
									class="inline-flex min-h-6 items-center font-medium underline underline-offset-2"
									>{project.name}</a
								>
								<p class="text-xs text-muted">{project.slug}</p>
							</td>
							<td class="px-4 py-3"><Badge tone={runtime.tone}>{runtime.label}</Badge></td>
							<td class="px-4 py-3"><Badge tone={status.tone}>{status.label}</Badge></td>
							<td class="px-4 py-3 whitespace-nowrap">{formatWibDate(project.created_at)}</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
		</section>
	</FormPageLayout>

	<LimitProfileDialog
		open={dialogOpen}
		id="workspace-profile"
		subject={`Workspace ${workspace.name}`}
		consequence="Batas baru langsung berlaku untuk semua anggota. Yang sudah terlewati tidak dibatalkan; batas yang lebih rendah hanya menahan proyek dan deployment baru."
		{defaultLabel}
		defaultLimits={workspace.limit_profile ? null : detail.quota.limits}
		currentProfileId={workspace.limit_profile?.id ?? null}
		{initialProfileId}
		profiles={profilesQuery.data?.data}
		profilesLoading={!profilesQuery.isError &&
			(profilesQuery.isPending ||
				(profilesQuery.isFetching && profilesQuery.data?.data.length === 0))}
		profilesError={profilesQuery.isError}
		onRetryProfiles={() => profilesQuery.refetch()}
		returnTo={{ kind: 'workspaces', id: workspace.id }}
		error={dialogError}
		onCancel={() => (dialogOpen = false)}
		onConfirm={save}
	/>
{/if}
