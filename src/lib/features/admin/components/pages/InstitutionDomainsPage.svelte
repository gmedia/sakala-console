<script lang="ts">
	import Plus from 'phosphor-svelte/lib/Plus';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { getFieldError } from '$lib/api/errors';
	import type { InstitutionDomain } from '$lib/api/resources/admin/institutions';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import CampusAdminNav from '../CampusAdminNav.svelte';
	import ListPagination from '../ListPagination.svelte';
	import ListToolbar from '../ListToolbar.svelte';
	import ReasonDialog from '../ReasonDialog.svelte';
	import { createInstitutionDomainsQuery } from '../../queries';
	import { createSaveInstitutionDomainMutation } from '../../mutations';
	import { useListUrl } from '../../list-url.svelte';
	import { readListState, toApiParams } from '../../url-state';
	import { formatWibDate } from '../../format';
	import { ADMIN_CAMPUS_COPY, adminCampusEnabled } from '../../campus';

	/** The API's own limits (StoreInstitutionDomainRequest). */
	const NAME_MAX = 150;
	const BLOCK_REASON_MAX = 500;
	const DOMAIN_MAX = 253;

	const COPY = {
		title: 'Domain institusi',
		add: 'Tambah domain',
		addTitle: 'Tambah domain institusi',
		addConsequence:
			'Nama tampil untuk pengguna dari domain ini. Blokir menolak permintaan kode baru dari domain ini dan semua subdomainnya; verifikasi yang sudah ada tetap berlaku.',
		save: 'Simpan',
		rename: 'Ubah nama',
		renameConsequence:
			'Nama tampil di tab Kampus pengguna dari domain ini. Kosongkan untuk memakai domainnya.',
		block: 'Blokir',
		blockTitle: 'Blokir domain ini?',
		blockConsequence:
			'Permintaan kode dan konfirmasi baru dari domain ini dan semua subdomainnya ditolak. Verifikasi yang sudah ada tetap berlaku sampai berakhir atau dicabut.',
		unblock: 'Buka blokir',
		unblockTitle: 'Buka blokir domain ini?',
		unblockConsequence: 'Alamat dari domain ini bisa meminta kode lagi. Alasan blokirnya dihapus.',
		domainLabel: 'Domain',
		domainHint: 'Contoh: kampus.ac.id atau alumni.kampus.ac.id.',
		domainMissing: 'Isi domain dulu.',
		nameLabel: 'Nama institusi (opsional)',
		nameHint: 'Contoh: Universitas Jenderal Soedirman.',
		blockLabel: 'Blokir domain ini',
		blockReasonLabel: 'Alasan blokir (opsional)',
		blockReasonHint: 'Untuk admin lain; tidak dikirim ke pengguna.',
		saved: (domain: string) => `${domain} disimpan.`,
		blocked: (domain: string) => `${domain} diblokir.`,
		unblocked: (domain: string) => `Blokir ${domain} dibuka.`
	} as const;

	const SPEC = { search: 'text' } as const;

	const limitsQuery = createPilotLimitsQuery();
	const enabled = $derived(adminCampusEnabled(limitsQuery.data));

	const url = useListUrl();
	const list = $derived(readListState(url.search, SPEC));
	const listQuery = createInstitutionDomainsQuery(
		() => toApiParams(list),
		() => enabled
	);
	const save = createSaveInstitutionDomainMutation();

	type Mode = 'add' | 'rename' | 'block' | 'unblock';
	let mode = $state<Mode | null>(null);
	let target = $state<InstitutionDomain | null>(null);
	let domain = $state('');
	let name = $state('');
	let blockNew = $state(false);
	let blockReason = $state('');
	let statusMessage = $state('');

	function open(next: Mode, row: InstitutionDomain | null = null) {
		save.reset();
		mode = next;
		target = row;
		domain = '';
		name = row?.name ?? '';
		blockNew = false;
		blockReason = '';
	}

	function close() {
		save.reset();
		mode = null;
		target = null;
	}

	const domainProblem = $derived(mode === 'add' && !domain.trim() ? COPY.domainMissing : null);
	// A refusal of one field shows under that field only, not again at the bottom of the dialog.
	const fieldErrorShown = $derived(
		['domain', 'name', 'blocked_reason'].some((field) => getFieldError(save.error, field))
	);

	async function confirm(reason: string) {
		if (!mode) return;
		const row = target;
		const trimmedName = name.trim() || null;
		const trimmedBlockReason = blockReason.trim() || null;
		try {
			let saved: InstitutionDomain;
			let message: string;
			if (mode === 'add') {
				saved = await save.mutateAsync({
					id: null,
					domain: domain.trim(),
					name: trimmedName,
					blocked: blockNew,
					blocked_reason: blockNew ? trimmedBlockReason : null,
					reason
				});
				message = COPY.saved(saved.domain);
			} else if (row && mode === 'rename') {
				saved = await save.mutateAsync({ id: row.id, name: trimmedName, reason });
				message = COPY.saved(saved.domain);
			} else if (row && mode === 'block') {
				saved = await save.mutateAsync({
					id: row.id,
					blocked: true,
					blocked_reason: trimmedBlockReason,
					reason
				});
				message = COPY.blocked(saved.domain);
			} else if (row) {
				saved = await save.mutateAsync({ id: row.id, blocked: false, reason });
				message = COPY.unblocked(saved.domain);
			} else return;
			statusMessage = message;
			toast.success(message);
			close();
		} catch {
			// Shown through `error`.
		}
	}

	const dialogTitle = $derived(
		mode === 'add'
			? COPY.addTitle
			: mode === 'rename'
				? COPY.rename
				: mode === 'block'
					? COPY.blockTitle
					: COPY.unblockTitle
	);
	const consequence = $derived(
		mode === 'add'
			? COPY.addConsequence
			: mode === 'rename'
				? COPY.renameConsequence
				: mode === 'block'
					? COPY.blockConsequence
					: COPY.unblockConsequence
	);
	const confirmLabel = $derived(
		mode === 'block' ? COPY.block : mode === 'unblock' ? COPY.unblock : COPY.save
	);
</script>

<AdminPageHeader
	title={ADMIN_CAMPUS_COPY.title}
	documentTitle={COPY.title}
	crumbs={[
		{ label: ADMIN_CAMPUS_COPY.title, href: resolve('/admin/institution-verifications') },
		{ label: COPY.title }
	]}
>
	{#snippet actions()}
		{#if enabled}
			<Button onclick={() => open('add')}>
				<Plus size={16} weight="bold" aria-hidden="true" />
				{COPY.add}
			</Button>
		{/if}
	{/snippet}
</AdminPageHeader>

{#if limitsQuery.isPending}
	<div class="skeleton h-40 w-full rounded-card" role="status" aria-label="Memuat"></div>
{:else if !enabled}
	<EmptyState title={ADMIN_CAMPUS_COPY.off} description={ADMIN_CAMPUS_COPY.offText} />
{:else}
	<CampusAdminNav active="domains" />
	<ListPageLayout>
		{#snippet controls()}
			<ListToolbar
				id="institution-domains"
				searchLabel="Cari domain atau nama"
				search={list.search}
				onSearch={(value) => url.update({ search: value }, { replace: true })}
				hasFilters={Boolean(list.search)}
				onReset={() => url.update({ search: null })}
			/>
		{/snippet}

		{#if listQuery.isError && !listQuery.data}
			<AdminError
				error={listQuery.error}
				what="domain institusi"
				onRetry={() => listQuery.refetch()}
			/>
		{:else}
			<div class="flex min-w-0 flex-col">
				<AdminTable
					caption="Domain institusi"
					columns={[
						{ label: 'Domain' },
						{ label: 'Nama' },
						{ label: 'Status' },
						{ label: 'Diubah' },
						{ label: 'Aksi', srOnly: true }
					]}
					loading={listQuery.isPending}
					fetching={listQuery.isPlaceholderData}
					empty={listQuery.data?.data.length === 0}
					emptyTitle={list.search ? 'Tidak ada domain yang cocok' : 'Belum ada domain institusi'}
					emptyText={list.search
						? 'Ubah pencarian.'
						: 'Tanpa baris di sini, semua alamat .ac.id diterima dan tampil dengan domainnya.'}
				>
					{#snippet rows()}
						{#each listQuery.data?.data ?? [] as row (row.id)}
							<tr class="hover:bg-background" data-testid="admin-institution-domain">
								<td class="px-4 py-3 font-mono font-medium wrap-anywhere">{row.domain}</td>
								<td class="px-4 py-3 wrap-anywhere">{row.name ?? '-'}</td>
								<td class="px-4 py-3">
									{#if row.blocked}
										<Badge tone="error">Diblokir</Badge>
										{#if row.blocked_reason}
											<p class="mt-1 line-clamp-2 max-w-xs text-xs wrap-anywhere text-muted">
												{row.blocked_reason}
											</p>
										{/if}
									{:else}
										<Badge tone="success">Diterima</Badge>
									{/if}
								</td>
								<td class="px-4 py-3 whitespace-nowrap">{formatWibDate(row.updated_at)}</td>
								<td class="px-4 py-3">
									<div class="flex justify-end gap-2">
										<Button
											variant="secondary"
											size="sm"
											onclick={() => open('rename', row)}
											aria-label="{COPY.rename} {row.domain}"
										>
											{COPY.rename}
										</Button>
										{#if row.blocked}
											<Button
												variant="secondary"
												size="sm"
												onclick={() => open('unblock', row)}
												aria-label="{COPY.unblock} {row.domain}"
											>
												{COPY.unblock}
											</Button>
										{:else}
											<Button
												variant="secondary"
												size="sm"
												class="text-error hover:border-error hover:text-error"
												onclick={() => open('block', row)}
												aria-label="{COPY.block} {row.domain}"
											>
												{COPY.block}
											</Button>
										{/if}
									</div>
								</td>
							</tr>
						{/each}
					{/snippet}
				</AdminTable>
				<ListPagination
					meta={listQuery.data?.meta}
					noun="domain"
					busy={listQuery.isFetching}
					onPageChange={(page) => url.update({ page })}
				/>
			</div>
		{/if}
		<span role="status" class="sr-only">{statusMessage}</span>
	</ListPageLayout>
{/if}

<ReasonDialog
	open={mode !== null}
	id="institution-domain-{mode ?? 'add'}"
	title={dialogTitle}
	subject={mode === 'add' ? COPY.addTitle : (target?.domain ?? '')}
	{consequence}
	{confirmLabel}
	variant={mode === 'block' ? 'destructive' : 'default'}
	error={save.error}
	errorText={fieldErrorShown ? '' : null}
	fieldsProblem={domainProblem}
	onConfirm={confirm}
	onCancel={close}
>
	{#snippet fields({ showErrors })}
		{#if mode === 'add'}
			{@const domainError =
				getFieldError(save.error, 'domain') ?? (showErrors ? domainProblem : null)}
			<div class="space-y-1.5">
				<label for="institution-domain-input" class="block text-sm font-medium">
					{COPY.domainLabel}
				</label>
				<input
					id="institution-domain-input"
					class="control-input font-mono"
					bind:value={domain}
					maxlength={DOMAIN_MAX}
					autocomplete="off"
					spellcheck="false"
					aria-invalid={domainError ? 'true' : undefined}
					aria-describedby="institution-domain-input-hint"
				/>
				<p
					id="institution-domain-input-hint"
					class="text-xs {domainError ? 'text-error-base' : 'text-foreground/70'}"
				>
					{domainError ?? COPY.domainHint}
				</p>
			</div>
		{/if}
		{#if mode === 'add' || mode === 'rename'}
			{@const nameError = getFieldError(save.error, 'name')}
			<div class="space-y-1.5">
				<label for="institution-name-input" class="block text-sm font-medium">
					{COPY.nameLabel}
				</label>
				<input
					id="institution-name-input"
					class="control-input"
					bind:value={name}
					maxlength={NAME_MAX}
					autocomplete="off"
					aria-invalid={nameError ? 'true' : undefined}
					aria-describedby="institution-name-input-hint"
				/>
				<p
					id="institution-name-input-hint"
					class="text-xs {nameError ? 'text-error-base' : 'text-foreground/70'}"
				>
					{nameError ?? COPY.nameHint}
				</p>
			</div>
		{/if}
		{#if mode === 'add'}
			<label class="flex min-h-6 items-center gap-3 text-sm font-medium">
				<input type="checkbox" class="size-5" bind:checked={blockNew} />
				{COPY.blockLabel}
			</label>
		{/if}
		{#if mode === 'block' || (mode === 'add' && blockNew)}
			<div class="space-y-1.5">
				<label for="institution-block-reason" class="block text-sm font-medium">
					{COPY.blockReasonLabel}
				</label>
				<input
					id="institution-block-reason"
					class="control-input"
					bind:value={blockReason}
					maxlength={BLOCK_REASON_MAX}
					autocomplete="off"
					aria-describedby="institution-block-reason-hint"
				/>
				<p id="institution-block-reason-hint" class="text-xs text-foreground/70">
					{getFieldError(save.error, 'blocked_reason') ?? COPY.blockReasonHint}
				</p>
			</div>
		{/if}
	{/snippet}
</ReasonDialog>
