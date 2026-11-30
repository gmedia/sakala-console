<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { ADMIN_CAMPUS_ERROR_CODES, ApiError } from '$lib/api/errors';
	import type { AdminCampusClaim } from '$lib/api/resources/admin/institutions';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import CampusAdminNav from '../CampusAdminNav.svelte';
	import FilterSelect from '../FilterSelect.svelte';
	import ListPagination from '../ListPagination.svelte';
	import ListToolbar from '../ListToolbar.svelte';
	import ReasonDialog from '../ReasonDialog.svelte';
	import { createAdminCampusClaimsQuery } from '../../queries';
	import { createCampusClaimControlMutation } from '../../mutations';
	import { useListUrl } from '../../list-url.svelte';
	import { readListState, toApiParams } from '../../url-state';
	import {
		ADMIN_CAMPUS_COPY as COPY,
		CLAIM_STATUS_OPTIONS,
		adminCampusEnabled,
		canRevokeClaim,
		claimDateText,
		claimDetail,
		claimStatusView
	} from '../../campus';

	/** `stale=1`: ended more than 90 days ago, databases maybe still locked. Booleans go as 1. */
	const STALE = '1';
	const SPEC = {
		search: 'text',
		status: CLAIM_STATUS_OPTIONS.map((option) => option.value),
		stale: [STALE],
		// From links only (user detail): the API matches them exactly.
		domain: 'text',
		user_id: 'id'
	} as const;

	const limitsQuery = createPilotLimitsQuery();
	const enabled = $derived(adminCampusEnabled(limitsQuery.data));

	const url = useListUrl();
	const list = $derived(readListState(url.search, SPEC));
	const listQuery = createAdminCampusClaimsQuery(
		() => toApiParams(list),
		() => enabled
	);
	const control = createCampusClaimControlMutation();
	const hasFilters = $derived(
		Boolean(list.search || list.status || list.stale || list.domain || list.user_id)
	);

	type Pending = { claim: AdminCampusClaim; action: 'revoke' | 'allow-reclaim' };
	let acting = $state<Pending | null>(null);
	let statusMessage = $state('');

	const who = (claim: AdminCampusClaim) =>
		claim.user ? `${claim.user.name} (@${claim.user.username})` : claim.institution_domain;
	const subject = $derived(
		acting ? `${who(acting.claim)}, ${acting.claim.email ?? acting.claim.institution_domain}` : ''
	);
	const errorText = $derived.by(() => {
		const error = control.error;
		if (!(error instanceof ApiError)) return null;
		if (error.code === ADMIN_CAMPUS_ERROR_CODES.notActive) return COPY.notActive;
		if (error.code === ADMIN_CAMPUS_ERROR_CODES.notBlocking) return COPY.notBlocking;
		return null;
	});

	function open(claim: AdminCampusClaim, action: Pending['action']) {
		control.reset();
		acting = { claim, action };
	}

	async function confirm(reason: string) {
		const target = acting;
		if (!target) return;
		try {
			await control.mutateAsync({ id: target.claim.id, action: target.action, reason });
			const message =
				target.action === 'revoke'
					? COPY.revoked(who(target.claim))
					: COPY.reclaimAllowed(who(target.claim));
			statusMessage = message;
			toast.success(message);
			acting = null;
		} catch (error) {
			// A claim that changed meanwhile: show the list as it is now under the message.
			if (error instanceof ApiError && error.status === 409) void listQuery.refetch();
		}
	}
</script>

<AdminPageHeader title={COPY.title} crumbs={[{ label: COPY.title }]} />

{#if limitsQuery.isPending}
	<div class="skeleton h-40 w-full rounded-card" role="status" aria-label="Memuat"></div>
{:else if !enabled}
	<EmptyState title={COPY.off} description={COPY.offText} />
{:else}
	<CampusAdminNav active="claims" />
	<ListPageLayout>
		{#snippet controls()}
			<ListToolbar
				id="campus-claims"
				searchLabel="Cari email atau domain"
				search={list.search}
				onSearch={(value) => url.update({ search: value }, { replace: true })}
				{hasFilters}
				onReset={() =>
					url.update({ search: null, status: null, stale: null, domain: null, user_id: null })}
			>
				{#snippet filters()}
					<FilterSelect
						id="campus-claims-status"
						label="Status"
						value={list.status}
						options={CLAIM_STATUS_OPTIONS}
						onChange={(value) => url.update({ status: value })}
					/>
					<FilterSelect
						id="campus-claims-stale"
						label="Tinjauan"
						value={list.stale}
						options={[{ value: STALE, label: 'Berakhir > 90 hari' }]}
						onChange={(value) => url.update({ stale: value })}
					/>
				{/snippet}
			</ListToolbar>
		{/snippet}

		{#if listQuery.isError && !listQuery.data}
			<AdminError
				error={listQuery.error}
				what="daftar verifikasi kampus"
				onRetry={() => listQuery.refetch()}
			/>
		{:else}
			<div class="flex min-w-0 flex-col">
				<AdminTable
					caption="Klaim email kampus"
					columns={[
						{ label: 'Akun' },
						{ label: 'Email' },
						{ label: 'Institusi' },
						{ label: 'Status' },
						{ label: 'Tanggal' },
						{ label: 'Aksi', srOnly: true }
					]}
					loading={listQuery.isPending}
					fetching={listQuery.isPlaceholderData}
					empty={listQuery.data?.data.length === 0}
					emptyTitle={hasFilters ? 'Tidak ada klaim yang cocok' : 'Belum ada verifikasi kampus'}
					emptyText={hasFilters
						? 'Ubah pencarian atau hapus filter.'
						: 'Belum ada akun yang meminta kode email kampus.'}
				>
					{#snippet rows()}
						{#each listQuery.data?.data ?? [] as claim (claim.id)}
							{@const view = claimStatusView(claim.status)}
							{@const note = claimDetail(claim)}
							<tr class="hover:bg-background" data-testid="admin-campus-claim">
								<td class="px-4 py-3">
									{#if claim.user}
										<a
											href={resolve(`/admin/users/${claim.user.id}`)}
											class="inline-flex min-h-6 items-center font-medium whitespace-nowrap text-primary-dark underline underline-offset-2"
											>{claim.user.name}</a
										>
										<p class="text-xs text-muted">@{claim.user.username}</p>
									{:else}-{/if}
								</td>
								<td class="px-4 py-3 wrap-break-word">
									<!-- Room for a typical campus address such as rani.putri@mhs.uinsaizu.ac.id on one
									line; a longer one breaks after its @ or a dot, never inside a word. -->
									<span class="block min-w-[24ch]">
										{#if claim.email}<BreakableUrl text={claim.email} />{:else}-{/if}
									</span>
								</td>
								<td class="px-4 py-3 font-mono whitespace-nowrap">{claim.institution_domain}</td>
								<td class="px-4 py-3">
									<Badge tone={view.tone}>{view.label}</Badge>
									{#if note}
										<p class="mt-1 line-clamp-2 max-w-xs text-xs wrap-anywhere text-muted">
											{note}
										</p>
									{/if}
								</td>
								<td class="px-4 py-3 whitespace-nowrap">{claimDateText(claim)}</td>
								<td class="px-4 py-3 text-right">
									{#if canRevokeClaim(claim)}
										<Button
											variant="secondary"
											size="sm"
											class="text-error hover:border-error hover:text-error"
											onclick={() => open(claim, 'revoke')}
											aria-label="{COPY.revoke} verifikasi {who(claim)}"
										>
											{COPY.revoke}
										</Button>
									{:else if claim.blocks_reclaim}
										<Button
											variant="secondary"
											size="sm"
											class="whitespace-nowrap"
											onclick={() => open(claim, 'allow-reclaim')}
											aria-label="{COPY.allowReclaim} {who(claim)}"
										>
											{COPY.allowReclaim}
										</Button>
									{/if}
								</td>
							</tr>
						{/each}
					{/snippet}
				</AdminTable>
				<ListPagination
					meta={listQuery.data?.meta}
					noun="klaim"
					busy={listQuery.isFetching}
					onPageChange={(page) => url.update({ page })}
				/>
			</div>
		{/if}
		<span role="status" class="sr-only">{statusMessage}</span>
	</ListPageLayout>
{/if}

<ReasonDialog
	open={acting !== null}
	id="campus-claim-{acting?.action ?? 'revoke'}"
	title={acting?.action === 'allow-reclaim' ? COPY.allowReclaimTitle : COPY.revokeTitle}
	{subject}
	consequence={acting?.action === 'allow-reclaim'
		? COPY.allowReclaimConsequence
		: COPY.revokeConsequence}
	reasonHint={acting?.action === 'allow-reclaim' ? undefined : COPY.revokeHint}
	confirmLabel={acting?.action === 'allow-reclaim' ? COPY.allowReclaim : COPY.revoke}
	variant={acting?.action === 'allow-reclaim' ? 'default' : 'destructive'}
	error={control.error}
	{errorText}
	onConfirm={confirm}
	onCancel={() => {
		control.reset();
		acting = null;
	}}
/>
