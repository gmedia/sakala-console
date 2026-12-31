<script lang="ts">
	import { useQueryClient } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { queryKeys } from '$lib/api/query-keys';
	import type { Bucket, BucketAttachment } from '$lib/api/resources/buckets';
	import SharedAttachmentNotice from '$lib/components/feedback/SharedAttachmentNotice.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Pagination from '$lib/components/ui/Pagination.svelte';
	import SearchInput from '$lib/components/ui/SearchInput.svelte';
	import { createListProjectsQuery, createProjectQuery } from '$lib/features/projects/queries';
	import { createAttachBucketMutation } from '../mutations';
	import { BUCKET_SHARED_COPY, bucketErrorMessage } from '../presentation';

	type Props = {
		open: boolean;
		workspaceId: string;
		bucket: Bucket;
		/** Chosen when the dialog opens, for example the project the user came from. */
		preselectedProjectId?: string | null;
		returnFocus?: () => HTMLElement | null | undefined;
		onAttached: (attachment: BucketAttachment) => void;
	};

	let {
		open = $bindable(false),
		workspaceId,
		bucket,
		preselectedProjectId = null,
		returnFocus,
		onAttached
	}: Props = $props();

	/** The API pages projects by at most six. */
	const PER_PAGE = 6;

	let search = $state('');
	let currentPage = $state(1);
	let selectedId = $state<string | null>(null);
	let formError = $state<string | null>(null);
	const sharedNoticeId = $props.id();
	const queryClient = useQueryClient();

	const attachMutation = createAttachBucketMutation();
	const projectsQuery = createListProjectsQuery(
		() => ({
			page: currentPage,
			per_page: PER_PAGE,
			filter: 'all',
			search: search.trim() || undefined,
			workspace_id: workspaceId
		}),
		() => ({ enabled: open })
	);
	const preselectedQuery = createProjectQuery(() => (open ? (preselectedProjectId ?? '') : ''));

	const attachedIds = $derived(new Set(bucket.projects.map((project) => project.id)));

	const projects = $derived(projectsQuery.data?.projects ?? []);
	const selectedName = $derived(
		projects.find((project) => project.id === selectedId)?.name ??
			(selectedId === preselectedProjectId ? preselectedQuery.data?.name : undefined)
	);

	// Only opening resets the form; a refetch of the bucket while it is open must not.
	$effect(() => {
		if (!open) return;
		untrack(() => {
			// The page may be old: someone else can have attached it since, which the notice must say.
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaces.bucket(workspaceId, bucket.id)
			});
			search = '';
			currentPage = 1;
			formError = null;
			selectedId =
				preselectedProjectId && !attachedIds.has(preselectedProjectId)
					? preselectedProjectId
					: null;
		});
	});

	async function attach() {
		formError = null;
		if (!selectedId) {
			formError = 'Pilih proyek yang akan memakai bucket ini.';
			return;
		}
		try {
			const attachment = await attachMutation.mutateAsync({
				workspaceId,
				bucketId: bucket.id,
				projectId: selectedId
			});
			open = false;
			onAttached(attachment);
		} catch (error) {
			formError = bucketErrorMessage(
				error,
				'attach',
				'Bucket belum terpasang. Muat ulang halaman, lalu pasang lagi.'
			);
		}
	}
</script>

<Dialog
	bind:open
	title="Pasang ke proyek"
	class="max-w-lg"
	descriptionClass="text-muted"
	confirmLabel={attachMutation.isPending ? 'Memasang...' : 'Pasang bucket'}
	loading={attachMutation.isPending}
	confirmDescribedBy={bucket.projects.length > 0 ? sharedNoticeId : undefined}
	{returnFocus}
	onConfirm={attach}
>
	{#snippet description()}
		Proyek yang dipilih menerima variabel <code class="font-mono text-xs text-foreground"
			>AWS_*</code
		>
		dari <span class="font-mono wrap-anywhere text-foreground">{bucket.name}</span> saat deploy berikutnya.
		Satu proyek hanya bisa memakai satu bucket.
	{/snippet}

	<div class="flex flex-col gap-3" data-testid="attach-bucket-dialog">
		<SearchInput
			placeholder="Cari proyek"
			debounce={300}
			onSearch={(value) => {
				search = value;
				currentPage = 1;
			}}
		/>

		<fieldset class="flex min-w-0 flex-col gap-2">
			<legend class="mb-1 text-sm font-medium text-foreground">Proyek di workspace ini</legend>
			{#if projectsQuery.isPending}
				<div class="skeleton h-28 w-full" role="status" aria-label="Memuat proyek"></div>
			{:else if projectsQuery.isError}
				<p class="text-sm text-error-dark" role="alert">
					Daftar proyek belum bisa dimuat. Tutup lalu buka lagi dialog ini.
				</p>
			{:else if projects.length === 0}
				<p class="text-sm text-muted">
					{search.trim()
						? `Tidak ada proyek bernama "${search.trim()}" di workspace ini.`
						: 'Workspace ini belum punya proyek. Buat proyek dulu, lalu pasang bucket ini.'}
				</p>
			{:else}
				<ul class="flex flex-col gap-1.5">
					{#each projects as project (project.id)}
						{@const attached = attachedIds.has(project.id)}
						{@const unavailable = attached}
						<li>
							<label
								class="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary-50 has-disabled:cursor-not-allowed has-disabled:bg-background-soft {unavailable
									? 'border-border'
									: 'border-border-strong'}"
							>
								<input
									type="radio"
									name="attach-bucket-project"
									value={project.id}
									bind:group={selectedId}
									disabled={unavailable}
									class="size-4 shrink-0"
								/>
								<span class="min-w-0 flex-1 font-medium wrap-anywhere text-foreground"
									>{project.name}</span
								>
								{#if attached}
									<span class="shrink-0 text-xs text-muted">sudah terpasang</span>
								{/if}
							</label>
						</li>
					{/each}
				</ul>
				<Pagination
					currentPage={projectsQuery.data?.meta.current_page ?? currentPage}
					totalPages={projectsQuery.data?.meta.last_page ?? 1}
					disabled={projectsQuery.isFetching}
					onPageChange={(next) => (currentPage = next)}
				/>
			{/if}
		</fieldset>

		{#if selectedName}
			<p class="text-sm text-foreground" data-testid="attach-bucket-selected">
				Dipilih: <span class="font-medium wrap-anywhere">{selectedName}</span>
			</p>
		{/if}

		<SharedAttachmentNotice
			id={sharedNoticeId}
			subject={BUCKET_SHARED_COPY.subject}
			projects={bucket.projects}
			impact={BUCKET_SHARED_COPY.impact}
		/>

		{#if formError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
				data-testid="attach-bucket-error"
			>
				{formError}
			</p>
		{/if}
	</div>
</Dialog>
