<script lang="ts">
	import { resolve } from '$app/paths';
	import Funnel from 'phosphor-svelte/lib/Funnel';
	import { ApiError } from '$lib/api/errors';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { AbuseReportIcon, ReloadIcon } from '$lib/components/icons';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import { formatRelativeTime } from '$lib/utils/date';
	import {
		ABUSE_CATEGORY_OPTIONS,
		ABUSE_COPY,
		ABUSE_SOURCE_OPTIONS,
		QUEUE_STATUS_OPTIONS,
		abuseCategoryLabel,
		abuseReportsEnabled,
		isAppealReport,
		isReportSearch,
		queueStatusParams,
		showHiddenCharacters
	} from '../../abuse';
	import { formatNumber, formatWibDateTime } from '../../format';
	import { useListUrl } from '../../list-url.svelte';
	import { createAbuseReportsQuery } from '../../queries';
	import { readListState, toApiParams } from '../../url-state';
	import AdminError from '../AdminError.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import FilterSelect from '../FilterSelect.svelte';
	import ListPagination from '../ListPagination.svelte';
	import ListToolbar from '../ListToolbar.svelte';
	import ReportBadges from '../abuse/ReportBadges.svelte';

	const MATCHED_OPTIONS = [
		{ value: '1', label: 'Terhubung' },
		{ value: '0', label: 'Belum terhubung' }
	];
	const SPEC = {
		search: 'text',
		status: QUEUE_STATUS_OPTIONS.map((option) => option.value),
		source: ABUSE_SOURCE_OPTIONS.map((option) => option.value),
		category: ABUSE_CATEGORY_OPTIONS.map((option) => option.value),
		matched: MATCHED_OPTIONS.map((option) => option.value),
		project_id: 'id'
	} as const;
	const NO_FILTERS = {
		search: null,
		status: null,
		source: null,
		category: null,
		matched: null,
		project_id: null
	};

	const limitsQuery = createPilotLimitsQuery();
	const enabled = $derived(abuseReportsEnabled(limitsQuery.data));

	const url = useListUrl();
	const list = $derived.by(() => {
		const state = readListState(url.search, SPEC);
		// An address typed straight into the URL is not sent either.
		return isReportSearch(state.search) ? state : { ...state, search: '' };
	});
	const listQuery = createAbuseReportsQuery(
		() => {
			const { status, ...rest } = list;
			return toApiParams({ ...rest, ...queueStatusParams(status) });
		},
		() => enabled
	);
	const narrowing = $derived(
		[list.status, list.source, list.category, list.matched, list.project_id].filter(Boolean).length
	);
	const hasFilters = $derived(narrowing > 0 || list.search !== '');
	const reports = $derived(listQuery.data?.data ?? []);
	/** The server turned the queue off since the limits were read. */
	const turnedOff = $derived(
		listQuery.error instanceof ApiError && listQuery.error.status === 404 && !listQuery.data
	);
	const filteredProject = $derived(
		list.project_id
			? (reports.find((report) => report.project?.id === list.project_id)?.project?.name ??
					'satu proyek')
			: null
	);

	let filtersOpen = $state(false);
	let refusedSearch = $state(false);

	function search(value: string) {
		refusedSearch = !isReportSearch(value);
		// Refused text also clears the part of it that was already searched while typing.
		url.update({ search: refusedSearch ? null : value }, { replace: true });
	}
</script>

<AdminPageHeader title={ABUSE_COPY.title} crumbs={[{ label: ABUSE_COPY.title }]}>
	{#snippet actions()}
		{#if enabled && !turnedOff}
			<Button
				variant="secondary"
				disabled={listQuery.isFetching}
				onclick={() => listQuery.refetch()}
			>
				<ReloadIcon size={16} aria-hidden="true" />
				Muat ulang
			</Button>
			<Button href={resolve('/admin/abuse/new')}>Catat laporan</Button>
		{/if}
	{/snippet}
</AdminPageHeader>

{#if limitsQuery.isPending}
	<div class="skeleton h-40 w-full rounded-card" role="status" aria-label="Memuat"></div>
{:else if limitsQuery.isError && !limitsQuery.data}
	<AdminError
		error={limitsQuery.error}
		what="antrean laporan"
		onRetry={() => limitsQuery.refetch()}
	/>
{:else if !enabled || turnedOff}
	<EmptyState icon={AbuseReportIcon} title={ABUSE_COPY.off} description={ABUSE_COPY.offText} />
{:else}
	<ListPageLayout>
		{#snippet controls()}
			<div class="flex min-w-0 flex-1 flex-col gap-3">
				<Button
					variant="secondary"
					class="self-start lg:hidden"
					aria-expanded={filtersOpen}
					aria-controls="abuse-filters"
					onclick={() => (filtersOpen = !filtersOpen)}
				>
					<Funnel size={16} aria-hidden="true" />
					Cari dan filter{narrowing > 0 ? ` (${narrowing})` : ''}
				</Button>
				<div id="abuse-filters" class={filtersOpen ? '' : 'max-lg:hidden'}>
					<ListToolbar
						id="abuse-reports"
						searchLabel="Cari nomor laporan atau host"
						search={list.search}
						onSearch={search}
						{hasFilters}
						onReset={() => {
							refusedSearch = false;
							url.update(NO_FILTERS);
						}}
					>
						{#snippet filters()}
							<FilterSelect
								id="abuse-status"
								label="Status"
								value={list.status}
								allLabel="Terbuka"
								options={QUEUE_STATUS_OPTIONS}
								onChange={(value) => url.update({ status: value })}
							/>
							<FilterSelect
								id="abuse-category"
								label="Kategori"
								value={list.category}
								options={ABUSE_CATEGORY_OPTIONS}
								onChange={(value) => url.update({ category: value })}
							/>
							<FilterSelect
								id="abuse-source"
								label="Sumber"
								value={list.source}
								options={ABUSE_SOURCE_OPTIONS}
								onChange={(value) => url.update({ source: value })}
							/>
							<FilterSelect
								id="abuse-matched"
								label="Proyek"
								value={list.matched}
								options={MATCHED_OPTIONS}
								onChange={(value) => url.update({ matched: value })}
							/>
						{/snippet}
					</ListToolbar>
					{#if refusedSearch}
						<p role="status" class="mt-2 text-sm text-warning-dark">
							Cari dengan nomor laporan atau host. Nama dan email pelapor tidak bisa dicari.
						</p>
					{/if}
				</div>
				{#if filteredProject}
					<p class="text-sm text-foreground">
						Hanya laporan tentang <span class="font-semibold wrap-anywhere">{filteredProject}</span
						>.
						<Button variant="link" onclick={() => url.update({ project_id: null })}
							>Tampilkan semua proyek</Button
						>
					</p>
				{/if}
			</div>
		{/snippet}

		{#if listQuery.isError && !listQuery.data}
			<AdminError
				error={listQuery.error}
				what="antrean laporan"
				onRetry={() => listQuery.refetch()}
			/>
		{:else if listQuery.isPending}
			<div class="flex flex-col gap-3" role="status" aria-label="Memuat laporan">
				{#each [1, 2, 3] as row (row)}<div class="skeleton h-28 w-full rounded-card"></div>{/each}
			</div>
		{:else if reports.length === 0}
			<EmptyState
				icon={AbuseReportIcon}
				title={hasFilters ? 'Tidak ada laporan yang cocok' : 'Tidak ada laporan terbuka'}
				description={hasFilters
					? 'Ubah pencarian atau hapus filter.'
					: 'Laporan baru dan banding muncul di sini.'}
			>
				{#snippet action()}
					{#if list.search && !list.status}
						<Button variant="secondary" onclick={() => url.update({ status: 'all' })}
							>Cari juga yang sudah ditutup</Button
						>
					{/if}
				{/snippet}
			</EmptyState>
		{:else}
			<div class="flex min-w-0 flex-col" aria-busy={listQuery.isPlaceholderData}>
				<ul class="flex flex-col gap-3" aria-label="Laporan">
					{#each reports as report (report.id)}
						<li
							class="surface-card relative flex min-w-0 flex-col gap-2 p-4 focus-within:border-primary hover:border-primary"
							data-testid="abuse-report"
						>
							<div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
								<!-- The link covers the card. It names the report, never the reported address, so
								     nobody mistakes it for a way to open that. -->
								<a
									href={resolve(`/admin/abuse/${report.id}`)}
									class="inline-flex min-h-6 items-center font-semibold text-primary-dark underline underline-offset-2 after:absolute after:inset-0 after:content-['']"
								>
									{isAppealReport(report) ? 'Banding' : abuseCategoryLabel(report.category)}
									{report.reference}
								</a>
								<time
									class="text-xs text-muted"
									datetime={report.created_at ?? undefined}
									title={formatWibDateTime(report.created_at)}
									>{formatRelativeTime(report.created_at)}</time
								>
							</div>
							<div class="flex flex-wrap gap-2"><ReportBadges {report} /></div>
							{#if report.target_host}
								<p class="font-mono text-sm wrap-anywhere text-foreground">
									<bdi>{showHiddenCharacters(report.target_host)}</bdi>
								</p>
							{/if}
							<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
								<span class="wrap-anywhere"
									>{report.project ? report.project.name : 'Belum terhubung ke proyek'}</span
								>
								{#if report.project?.status === 'suspended'}
									<Badge tone="warning">Ditangguhkan</Badge>
								{/if}
								{#if report.occurrences > 1}
									<span>{formatNumber(report.occurrences)} kali</span>
								{/if}
								{#if report.assigned_to}
									<span class="wrap-anywhere">Ditangani {report.assigned_to.name}</span>
								{/if}
							</p>
						</li>
					{/each}
				</ul>
				<ListPagination
					meta={listQuery.data?.meta}
					noun="laporan"
					busy={listQuery.isFetching}
					onPageChange={(page) => url.update({ page })}
				/>
			</div>
		{/if}
	</ListPageLayout>
{/if}
