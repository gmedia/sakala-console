<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { AdminFeedback, FeedbackStatus } from '$lib/api/resources/admin/audit';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import AdminError from '../AdminError.svelte';
	import AdminTable from '../AdminTable.svelte';
	import ListToolbar from '../ListToolbar.svelte';
	import FilterSelect from '../FilterSelect.svelte';
	import ListPagination from '../ListPagination.svelte';
	import ReasonDialog from '../ReasonDialog.svelte';
	import { createAdminFeedbackQuery } from '../../queries';
	import { createFeedbackStatusMutation } from '../../mutations';
	import { useListUrl } from '../../list-url.svelte';
	import { readListState, toApiParams } from '../../url-state';
	import {
		FEEDBACK_CATEGORIES,
		FEEDBACK_CATEGORY_OPTIONS,
		FEEDBACK_STATUS_OPTIONS,
		feedbackStatus,
		formatWibDateTime
	} from '../../format';
	import { surveyAnswerLabel } from '$lib/features/learn/lifecycle';

	const SPEC = {
		search: 'text',
		status: FEEDBACK_STATUS_OPTIONS.map((option) => option.value),
		category: FEEDBACK_CATEGORY_OPTIONS.map((option) => option.value)
	} as const;

	const url = useListUrl();
	const list = $derived(readListState(url.search, SPEC));
	const query = createAdminFeedbackQuery(() => toApiParams(list));
	const hasFilters = $derived(Boolean(list.search || list.status || list.category));

	const mutation = createFeedbackStatusMutation();
	let editing = $state<AdminFeedback | null>(null);
	let nextStatus = $state<FeedbackStatus>('acknowledged');
	let error = $state<unknown>(null);

	function edit(feedback: AdminFeedback) {
		error = null;
		nextStatus =
			feedback.status === 'open'
				? 'acknowledged'
				: feedback.status === 'acknowledged'
					? 'resolved'
					: 'open';
		editing = feedback;
	}

	async function save(reason: string) {
		if (!editing) return;
		error = null;
		try {
			await mutation.mutateAsync({ id: editing.id, status: nextStatus, reason });
			editing = null;
			toast.success(`Status masukan menjadi ${feedbackStatus(nextStatus).label}.`);
		} catch (caught) {
			error = caught;
		}
	}
</script>

<AdminPageHeader title="Masukan" crumbs={[{ label: 'Masukan' }]} />

<ListPageLayout>
	{#snippet controls()}
		<ListToolbar
			id="feedback"
			searchLabel="Cari isi masukan"
			search={list.search}
			onSearch={(value) => url.update({ search: value }, { replace: true })}
			{hasFilters}
			onReset={() => url.update({ search: null, status: null, category: null })}
		>
			{#snippet filters()}
				<FilterSelect
					id="feedback-status"
					label="Status"
					value={list.status}
					options={FEEDBACK_STATUS_OPTIONS}
					onChange={(value) => url.update({ status: value })}
				/>
				<FilterSelect
					id="feedback-category"
					label="Kategori"
					value={list.category}
					options={FEEDBACK_CATEGORY_OPTIONS}
					onChange={(value) => url.update({ category: value })}
				/>
			{/snippet}
		</ListToolbar>
	{/snippet}

	{#if query.isError && !query.data}
		<AdminError error={query.error} what="masukan" onRetry={() => query.refetch()} />
	{:else}
		<div class="flex min-w-0 flex-col">
			<AdminTable
				caption="Daftar masukan"
				columns={[
					{ label: 'Masukan' },
					{ label: 'Pengirim' },
					{ label: 'Konteks' },
					{ label: 'Dikirim' },
					{ label: 'Status' }
				]}
				loading={query.isPending}
				fetching={query.isPlaceholderData}
				empty={query.data?.data.length === 0}
				emptyTitle={hasFilters ? 'Tidak ada masukan yang cocok' : 'Belum ada masukan'}
				emptyText={hasFilters ? 'Ubah pencarian atau hapus filter.' : ''}
			>
				{#snippet rows()}
					{#each query.data?.data ?? [] as feedback (feedback.id)}
						{@const status = feedbackStatus(feedback.status)}
						<tr class="align-top">
							<td class="max-w-md px-4 py-3">
								<p class="text-xs font-medium text-muted">
									{FEEDBACK_CATEGORIES[feedback.category] ?? feedback.category}
								</p>
								<!-- Written by the user: always text, never HTML. -->
								{#if feedback.message}
									<p class="mt-1 wrap-anywhere whitespace-pre-line">{feedback.message}</p>
								{:else if feedback.survey}
									<p class="mt-1 text-muted">Tanpa saran</p>
								{/if}
								{#if feedback.survey}
									<dl class="mt-2 flex flex-col gap-1 text-xs" data-testid="feedback-survey">
										<div class="flex flex-wrap gap-x-1">
											<dt class="text-muted">Pakai lagi:</dt>
											<dd class="font-medium">
												{surveyAnswerLabel('reuse', feedback.survey.reuse)}
											</dd>
										</div>
										<div class="flex flex-wrap gap-x-1">
											<dt class="text-muted">Pertanyaan teknis:</dt>
											<dd class="font-medium">
												{surveyAnswerLabel('trend', feedback.survey.technical_questions)}
											</dd>
										</div>
									</dl>
								{/if}
							</td>
							<td class="px-4 py-3">
								<a
									href={resolve(`/admin/users/${String(feedback.user.id)}`)}
									class="inline-flex min-h-6 items-center underline underline-offset-2"
									>@{feedback.user.username}</a
								>
								<p class="text-xs text-muted">
									{feedback.consent ? 'Boleh dihubungi' : 'Tidak minta dihubungi'}
								</p>
							</td>
							<td class="px-4 py-3">
								{#if feedback.survey}
									{#if feedback.survey.classroom_id}
										<a
											href={resolve(`/admin/classrooms/${feedback.survey.classroom_id}`)}
											class="inline-flex min-h-6 items-center underline underline-offset-2"
											>{feedback.survey.classroom_name ?? 'Kelas'}</a
										>
									{:else}<span class="text-muted">Kelas dihapus</span>{/if}
								{:else if feedback.project}
									{#if feedback.project.deleted}{feedback.project.name} (dihapus){:else}
										<a
											href={resolve(`/admin/projects/${feedback.project.id}`)}
											class="inline-flex min-h-6 items-center underline underline-offset-2"
											>{feedback.project.name}</a
										>
									{/if}
								{:else}<span class="text-muted">Umum</span>{/if}
								{#if feedback.deployment_id}
									<p>
										<a
											href={resolve(`/admin/deployments/${feedback.deployment_id}`)}
											class="inline-flex min-h-6 items-center text-xs underline underline-offset-2"
											>Deployment terkait</a
										>
									</p>
								{/if}
							</td>
							<td class="px-4 py-3 whitespace-nowrap">{formatWibDateTime(feedback.created_at)}</td>
							<td class="px-4 py-3">
								<div class="flex flex-col items-start gap-2">
									<Badge tone={status.tone}>{status.label}</Badge>
									<Button size="sm" variant="secondary" onclick={() => edit(feedback)}>
										Ubah status<span class="sr-only"> masukan dari @{feedback.user.username}</span>
									</Button>
								</div>
							</td>
						</tr>
					{/each}
				{/snippet}
			</AdminTable>
			<ListPagination
				meta={query.data?.meta}
				noun="masukan"
				busy={query.isFetching}
				onPageChange={(page) => url.update({ page })}
			/>
		</div>
	{/if}
</ListPageLayout>

<ReasonDialog
	open={editing !== null}
	id="feedback-status"
	title="Ubah status masukan"
	subject={editing
		? `Masukan dari @${editing.user.username}: "${editing.message.slice(0, 80)}${editing.message.length > 80 ? '…' : ''}"`
		: ''}
	consequence="Status hanya untuk admin; pengirim tidak diberi tahu."
	confirmLabel="Simpan status"
	{error}
	fieldsProblem={editing?.status === nextStatus
		? 'Pilih status yang berbeda dari status sekarang.'
		: null}
	onCancel={() => (editing = null)}
	onConfirm={save}
>
	{#snippet fields({ showErrors })}
		{@const unchanged = editing?.status === nextStatus}
		<div class="space-y-1.5">
			<label for="feedback-next-status" class="block text-sm font-medium">Status baru</label>
			<select
				id="feedback-next-status"
				class="control-input cursor-pointer"
				bind:value={nextStatus}
				aria-invalid={showErrors && unchanged ? 'true' : undefined}
				aria-describedby={unchanged ? 'feedback-next-status-hint' : undefined}
			>
				{#each FEEDBACK_STATUS_OPTIONS as option (option.value)}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
			{#if unchanged}
				<p
					id="feedback-next-status-hint"
					class="text-xs {showErrors ? 'text-error-base' : 'text-foreground/70'}"
				>
					Ini status yang sedang dipakai, jadi menyimpannya tidak mengubah apa pun.
				</p>
			{/if}
		</div>
	{/snippet}
</ReasonDialog>
