<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import ClassroomAdminNav from '../ClassroomAdminNav.svelte';
	import ListPagination from '../ListPagination.svelte';
	import MetricCard from '../MetricCard.svelte';
	import { createAdminSnapshotTotalsQuery, createAdminSnapshotsQuery } from '../../queries';
	import { useListUrl } from '../../list-url.svelte';
	import { readListState, toApiParams } from '../../url-state';
	import { ADMIN_CLASSROOM_COPY as COPY, percentOf } from '../../classrooms';
	import { failureCategoryLabel, formatNumber, formatWibDateTime } from '../../format';

	/**
	 * The pilot's numbers (ADR-026 §13): how many apps were healthy at each deadline, across classes,
	 * without anyone's name. Snapshots of classes under 5 participants keep no counts, so they are
	 * counted apart and never added up.
	 */
	const SPEC = { classroom_id: 'id', host_workspace_id: 'id' } as const;

	const url = useListUrl();
	const list = $derived(readListState(url.search, SPEC));
	const filters = $derived({
		...(list.classroom_id ? { classroom_id: list.classroom_id } : {}),
		...(list.host_workspace_id ? { host_workspace_id: list.host_workspace_id } : {})
	});
	const hasFilters = $derived(Boolean(list.classroom_id || list.host_workspace_id));
	const snapshotsQuery = createAdminSnapshotsQuery(() => toApiParams(list));
	const totalsQuery = createAdminSnapshotTotalsQuery(() => filters);
	const totals = $derived(totalsQuery.data);
	const filteredName = $derived(
		list.classroom_id
			? (snapshotsQuery.data?.data.find((row) => row.classroom_id === list.classroom_id)
					?.classroom_name ?? 'Satu kelas')
			: list.host_workspace_id
				? 'Satu tim host'
				: null
	);
	const topFailure = $derived(totals?.failure_categories[0] ?? null);
</script>

<AdminPageHeader title={COPY.metricsTitle} crumbs={[{ label: COPY.metricsTitle }]} />
<ClassroomAdminNav active="metrics" />

<ListPageLayout>
	{#snippet toolbar()}
		<div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
			{#if filteredName}
				<Badge tone="running"><span class="sr-only">Disaring:</span>{filteredName}</Badge>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => url.update({ classroom_id: null, host_workspace_id: null })}
					>Tampilkan semua kelas</Button
				>
			{/if}
			{#if totals && totals.suppressed_snapshots_count > 0}
				<!-- A sentence, not a badge: it says why some classes are left out of the totals. -->
				<p class="min-w-0 text-sm text-foreground" data-testid="suppressed-snapshots-count">
					{COPY.snapshotsSuppressed(totals.suppressed_snapshots_count)}
				</p>
			{/if}
		</div>
	{/snippet}

	{#if totalsQuery.isError && !totals}
		<AdminError
			error={totalsQuery.error}
			what="metrik kelas"
			onRetry={() => totalsQuery.refetch()}
		/>
	{:else}
		<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="snapshot-totals">
			<MetricCard
				label="Sehat saat tenggat"
				value={totals ? percentOf(totals.counts.healthy, totals.participants_count) : '-'}
				loading={totalsQuery.isPending}
			/>
			<MetricCard
				label="Snapshot dijumlah"
				value={totals ? formatNumber(totals.snapshots_count) : '-'}
				loading={totalsQuery.isPending}
			/>
			<MetricCard
				label="Kelas"
				value={totals ? formatNumber(totals.classrooms_count) : '-'}
				loading={totalsQuery.isPending}
			/>
			<MetricCard
				label="Dikumpulkan"
				value={totals ? percentOf(totals.submitted_count, totals.participants_count) : '-'}
				loading={totalsQuery.isPending}
			/>
		</div>
		{#if totals && topFailure}
			<p class="text-sm text-foreground" data-testid="snapshot-top-failure">
				Kegagalan terbanyak saat tenggat: {failureCategoryLabel(topFailure.category)}, {formatNumber(
					topFailure.count
				)} peserta.
			</p>
		{/if}
		<LearnMore topic="metrik kelas">
			<p>
				Setiap tenggat penugasan dicatat sekali, sekitar satu menit setelah lewat: berapa peserta
				yang aplikasinya sehat, gagal build, belum mulai, dan sudah mengumpulkan. Tidak ada nama
				atau NIM. Persentase dihitung dari jumlah peserta semua snapshot, jadi satu peserta di tiga
				penugasan dihitung tiga kali. Kelas di bawah 5 peserta hanya dicatat jumlah pesertanya.
			</p>
		</LearnMore>
	{/if}

	{#if snapshotsQuery.isError && !snapshotsQuery.data}
		<AdminError
			error={snapshotsQuery.error}
			what="snapshot tenggat"
			onRetry={() => snapshotsQuery.refetch()}
		/>
	{:else}
		<div class="flex min-w-0 flex-col">
			<AdminTable
				caption="Snapshot tenggat"
				columns={[
					{ label: 'Penugasan' },
					{ label: 'Tenggat' },
					{ label: 'Peserta' },
					{ label: 'Sehat' },
					{ label: 'Gagal build' },
					{ label: 'Belum mulai' },
					{ label: 'Dikumpulkan' }
				]}
				loading={snapshotsQuery.isPending}
				fetching={snapshotsQuery.isPlaceholderData}
				empty={snapshotsQuery.data?.data.length === 0}
				emptyTitle={hasFilters ? 'Tidak ada snapshot untuk filter ini' : COPY.metricsEmpty}
				emptyText={COPY.metricsEmptyText}
			>
				{#snippet rows()}
					{#each snapshotsQuery.data?.data ?? [] as snapshot (snapshot.id)}
						<tr class="align-top" data-testid="snapshot-row" data-suppressed={snapshot.suppressed}>
							<td class="px-4 py-3">
								<p class="font-medium wrap-anywhere">{snapshot.assignment_title}</p>
								{#if snapshot.classroom_id}
									<a
										href={resolve(`/admin/classrooms/${snapshot.classroom_id}`)}
										class="inline-flex min-h-6 items-center text-xs text-muted underline underline-offset-2"
										>{snapshot.classroom_name}</a
									>
								{:else}
									<p class="text-xs text-muted">{snapshot.classroom_name} (dihapus)</p>
								{/if}
							</td>
							<td class="px-4 py-3 whitespace-nowrap">{formatWibDateTime(snapshot.due_at)}</td>
							<td class="px-4 py-3 tabular-nums">{formatNumber(snapshot.participants_count)}</td>
							{#if snapshot.suppressed || !snapshot.counts}
								<td class="px-4 py-3 text-muted" colspan="4">{COPY.snapshotRowSuppressed}</td>
							{:else}
								<td class="px-4 py-3 whitespace-nowrap tabular-nums">
									{formatNumber(snapshot.counts.healthy)}
									<span class="text-xs text-muted"
										>({percentOf(snapshot.counts.healthy, snapshot.participants_count)})</span
									>
								</td>
								<td class="px-4 py-3 tabular-nums">{formatNumber(snapshot.counts.failed)}</td>
								<td class="px-4 py-3 tabular-nums">{formatNumber(snapshot.counts.not_started)}</td>
								<td class="px-4 py-3 whitespace-nowrap tabular-nums">
									{formatNumber(snapshot.submitted_count ?? 0)}
									{#if (snapshot.late_count ?? 0) > 0}
										<span class="text-xs text-muted">({snapshot.late_count} terlambat)</span>
									{/if}
								</td>
							{/if}
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
			<ListPagination
				meta={snapshotsQuery.data?.meta}
				noun="snapshot"
				busy={snapshotsQuery.isFetching}
				onPageChange={(page) => url.update({ page })}
			/>
		</div>
	{/if}
</ListPageLayout>
