<script lang="ts">
	// Links here are resolve() output with a query string added, which the rule cannot follow.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import ClassroomAdminNav from '../ClassroomAdminNav.svelte';
	import FilterSelect from '../FilterSelect.svelte';
	import ListPagination from '../ListPagination.svelte';
	import ListToolbar from '../ListToolbar.svelte';
	import { createAdminClassroomsQuery } from '../../queries';
	import { useListUrl } from '../../list-url.svelte';
	import { readListState, toApiParams } from '../../url-state';
	import {
		ADMIN_CLASSROOM_COPY as COPY,
		CLASSROOM_STATUS_OPTIONS,
		adminClassroomDates,
		adminClassroomStatus,
		hasNoTeacher,
		teachersOf
	} from '../../classrooms';
	import { formatNumber } from '../../format';

	/**
	 * Every class across hosts (ADR-026, slice C6): search by name, filter by status or host team,
	 * and see at once which class has no teacher. Detail and actions are one click away.
	 */
	const SPEC = {
		search: 'text',
		status: CLASSROOM_STATUS_OPTIONS.map((option) => option.value),
		// From links only (a host's name in a row, a workspace's page): the API matches it exactly.
		host_workspace_id: 'id'
	} as const;

	const url = useListUrl();
	const list = $derived(readListState(url.search, SPEC));
	const query = createAdminClassroomsQuery(() => toApiParams(list));
	const hasFilters = $derived(Boolean(list.search || list.status || list.host_workspace_id));
	const items = $derived(query.data?.data ?? []);
	// The host's name, from a row of the filtered list.
	const hostName = $derived(
		list.host_workspace_id
			? (items.find((row) => row.host.id === list.host_workspace_id)?.host.name ?? null)
			: null
	);

	function hostHref(id: string): string {
		return `${resolve('/admin/classrooms')}?${new URLSearchParams({ host_workspace_id: id })}`;
	}
</script>

<AdminPageHeader title={COPY.title} crumbs={[{ label: COPY.title }]} />
<ClassroomAdminNav active="list" />

<ListPageLayout>
	{#snippet controls()}
		<ListToolbar
			id="admin-classrooms"
			searchLabel="Cari nama kelas"
			search={list.search}
			onSearch={(value) => url.update({ search: value }, { replace: true })}
			{hasFilters}
			onReset={() => url.update({ search: null, status: null, host_workspace_id: null })}
		>
			{#snippet filters()}
				<FilterSelect
					id="admin-classrooms-status"
					label="Status"
					value={list.status}
					options={CLASSROOM_STATUS_OPTIONS}
					onChange={(value) => url.update({ status: value })}
				/>
				{#if list.host_workspace_id}
					<div class="flex min-w-0 flex-col gap-1" data-testid="admin-classrooms-host-filter">
						<span class="text-xs font-medium text-muted">Tim host</span>
						<span class="inline-flex min-h-10 items-center gap-2 text-sm text-foreground">
							<span class="wrap-anywhere">{hostName ?? 'Satu tim'}</span>
							<Button
								variant="ghost"
								size="sm"
								onclick={() => url.update({ host_workspace_id: null })}
								aria-label="Hapus filter tim host">Hapus</Button
							>
						</span>
					</div>
				{/if}
			{/snippet}
		</ListToolbar>
	{/snippet}

	{#if query.isError && !query.data}
		<AdminError error={query.error} what="daftar kelas" onRetry={() => query.refetch()} />
	{:else}
		<div class="flex min-w-0 flex-col">
			<AdminTable
				caption="Daftar kelas"
				columns={[
					{ label: 'Kelas' },
					{ label: 'Status' },
					{ label: 'Pengajar' },
					{ label: 'Peserta' },
					{ label: 'Tanggal' }
				]}
				loading={query.isPending}
				fetching={query.isPlaceholderData}
				empty={items.length === 0}
				emptyTitle={hasFilters ? 'Tidak ada kelas yang cocok' : 'Belum ada kelas'}
				emptyText={hasFilters
					? 'Ubah pencarian atau hapus filter.'
					: 'Kelas muncul di sini begitu pengajar di tim host membuatnya.'}
			>
				{#snippet rows()}
					{#each query.data?.data ?? [] as classroom (classroom.id)}
						{@const status = adminClassroomStatus(classroom)}
						{@const teachers = teachersOf(classroom.staff)}
						<tr class="align-top hover:bg-background" data-testid="admin-classroom-row">
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/classrooms/${classroom.id}`)}
									class="inline-flex min-h-6 items-center font-medium wrap-anywhere text-primary-dark underline underline-offset-2"
									>{classroom.name}</a
								>
								<p class="text-xs">
									<a
										href={hostHref(classroom.host.id)}
										class="inline-flex min-h-6 items-center text-muted underline underline-offset-2"
										aria-label={`Saring kelas tim ${classroom.host.name}`}>{classroom.host.name}</a
									>
								</p>
							</td>
							<td class="px-4 py-3">
								<div class="flex flex-wrap gap-1.5">
									<Badge tone={status.tone}>{status.label}</Badge>
									{#if classroom.ended_by_admin_at}
										<Badge tone="warning">Diakhiri admin</Badge>
									{/if}
								</div>
							</td>
							<td class="px-4 py-3">
								{#if hasNoTeacher(classroom)}
									<Badge tone="error">Tanpa pengajar</Badge>
								{:else}
									<span class="wrap-anywhere">
										{teachers.map((member) => member.user.name).join(', ')}
									</span>
								{/if}
							</td>
							<td class="px-4 py-3 whitespace-nowrap tabular-nums">
								{formatNumber(classroom.participants_count)}
							</td>
							<td class="px-4 py-3 text-xs">{adminClassroomDates(classroom)}</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
			<ListPagination
				meta={query.data?.meta}
				noun="kelas"
				busy={query.isFetching}
				onPageChange={(page) => url.update({ page })}
			/>
		</div>
	{/if}
</ListPageLayout>
