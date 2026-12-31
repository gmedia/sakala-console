<script lang="ts">
	import { resolve } from '$app/paths';
	import { BucketIcon } from '$lib/components/icons';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ApiError } from '$lib/api/errors';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { isAdmin } from '$lib/features/admin/access';
	import { addRedeployNotices } from '$lib/features/databases/presentation';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { limitsWorkspaceId } from '$lib/features/workspaces/presentation';
	import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
	import { bucketAccess } from '../access';
	import {
		BUCKET_COPY,
		bucketErrorMessage,
		bucketQuota,
		type BucketRedeployNotice
	} from '../presentation';
	import { createBucketQuery } from '../queries';
	import { useBucketRoute } from '../route-state.svelte';
	import BucketConnectionCard from './BucketConnectionCard.svelte';
	import BucketOverviewCard from './BucketOverviewCard.svelte';
	import BucketProjectsCard from './BucketProjectsCard.svelte';
	import BucketDangerZone from './BucketDangerZone.svelte';
	import BucketPanel from './BucketPanel.svelte';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import { BUCKET_PANEL_COPY } from '../panel';

	type Props = { workspaceId: string | null; bucketId: string };

	let { workspaceId, bucketId }: Props = $props();

	const route = useBucketRoute();
	const userQuery = useCurrentUser();
	const workspaces = useActiveWorkspace();
	const workspace = $derived(workspaces.workspaces.find((item) => item.id === workspaceId) ?? null);
	const siteAdmin = $derived(isAdmin(userQuery.data));
	const access = $derived(bucketAccess(workspace?.role, siteAdmin));

	const bucketQuery = createBucketQuery(
		() => workspaceId,
		() => bucketId
	);
	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(workspace),
		() => ({ enabled: Boolean(workspace) })
	);
	const quota = $derived(bucketQuota(limitsQuery.data?.quotas));
	const bucket = $derived(bucketQuery.data);
	// The bucket's own quota is part of what it may grow into.
	const maxQuotaMb = $derived(
		siteAdmin || !quota || !bucket ? null : quota.remainingMb + bucket.quota_mb
	);

	// The same keyed list as databases; the notices only differ in their words.
	let notices = $state<BucketRedeployNotice[]>([]);

	function addNotices(added: BucketRedeployNotice[]) {
		notices = addRedeployNotices(notices, added);
	}

	const notFound = $derived(
		bucketQuery.error instanceof ApiError && bucketQuery.error.status === 404
	);
	/** Removed from the workspace while the page was open: what it showed must go too. */
	const accessLost = $derived(
		bucketQuery.error instanceof ApiError && bucketQuery.error.status === 403
	);
</script>

{#if !workspaceId || bucketQuery.isPending}
	<div class="flex flex-col gap-4" role="status" aria-label="Memuat bucket">
		<div class="skeleton h-40 w-full"></div>
		<div class="skeleton h-32 w-full"></div>
	</div>
{:else if !bucket || notFound || accessLost}
	<!-- A failed refresh keeps the page, and any dialog open on it; a bucket that is gone or refused replaces it. -->
	<ErrorBlock
		icon={BucketIcon}
		title={notFound ? 'Bucket tidak ditemukan' : 'Bucket belum bisa dimuat'}
		description={bucketErrorMessage(
			bucketQuery.error,
			'load',
			'Bucket belum bisa dimuat. Berkas di dalamnya tidak terpengaruh.'
		)}
		onRetry={notFound ? undefined : () => bucketQuery.refetch()}
		links={[{ label: 'Lihat semua bucket', href: resolve('/buckets') }]}
	/>
{:else}
	{#snippet panel()}
		<BucketPanel {bucket} canManage={access.canManage} {maxQuotaMb} />
	{/snippet}
	{#snippet danger()}
		<BucketDangerZone {bucket} {workspaceId} />
	{/snippet}
	<!-- The form template: the bucket's cards left, the panel right, deleting last on every screen. -->
	<FormPageLayout
		panelLabel={BUCKET_PANEL_COPY.label}
		{panel}
		after={access.canManage ? danger : undefined}
	>
		{#if !access.canManage}
			<p class="text-sm text-muted" data-testid="bucket-viewer-note">{BUCKET_COPY.viewerNote}</p>
		{/if}
		<BucketOverviewCard {bucket} {workspaceId} canManage={access.canManage} {maxQuotaMb} />
		<BucketProjectsCard
			{bucket}
			{workspaceId}
			{access}
			{notices}
			preselectedProjectId={route.projectId}
			onChanged={addNotices}
		/>
		<BucketConnectionCard {bucket} {workspaceId} {access} />
	</FormPageLayout>
{/if}
