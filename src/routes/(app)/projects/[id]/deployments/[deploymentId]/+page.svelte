<script lang="ts">
	import { pageTitle } from '$lib/utils/page-title';
	import ArrowCounterClockwise from 'phosphor-svelte/lib/ArrowCounterClockwise';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import WarningCircle from 'phosphor-svelte/lib/WarningCircle';
	import { resolve, resolveRoute } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import { page } from '$app/state';
	import {
		formatResourceLimit,
		getCommitUrl,
		isFirstSuccessfulDeployment,
		TERMINAL_STATUSES
	} from '$lib/features/deployments/deployment-presentation';
	import {
		describeDeploymentTrigger,
		DEPLOYMENT_TRIGGERS,
		getRollbackLabel,
		HISTORY_COPY
	} from '$lib/features/deployments/history-presentation';
	import { getErrorMessage } from '$lib/api/errors';
	import Breadcrumb from '$lib/components/ui/Breadcrumb.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CancelDeploymentDialog from '$lib/features/deployments/components/CancelDeploymentDialog.svelte';
	import { createCancelDeploymentMutation } from '$lib/features/deployments/mutations';
	import { feedbackPath } from '$lib/features/feedback/context';
	import { deriveProjectHeaderState } from '$lib/features/projects/presentation';
	import {
		createEnvironmentVariablesQuery,
		createRecentDeploymentsQuery
	} from '$lib/features/projects/queries';
	import {
		MISSING_ENV_STAGE,
		missingEnvVariablesNote
	} from '$lib/features/deployments/missing-env-variables';
	import { variablesHref } from '$lib/features/projects/overview/links';
	import { VARIABLES_ANCHORS } from '$lib/features/projects/settings-anchors';
	import DeploymentStatusBanner from '$lib/features/deployments/components/DeploymentStatusBanner.svelte';
	import DeploymentInfoRow from '$lib/features/deployments/components/DeploymentInfoRow.svelte';
	import DeploymentTimeline from '$lib/features/deployments/components/DeploymentTimeline.svelte';
	import ImageFallbackNote from '$lib/features/deployments/components/ImageFallbackNote.svelte';
	import DeploymentLogPanel from '$lib/features/deployments/components/DeploymentLogPanel.svelte';
	import { schedulesHref } from '$lib/features/workloads/routes';
	import { useDeploymentDetail } from '$lib/features/deployments/use-deployment-detail.svelte';
	import { useFailedDeploymentRedeploy } from '$lib/features/deployments/use-failed-deployment-redeploy.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import DeploymentLiveAnnouncement from '$lib/components/feedback/DeploymentLiveAnnouncement.svelte';
	import { useProjectAccess } from '$lib/features/workspaces/access.svelte';
	import { useSeatDeployClosed } from '$lib/features/learn/seat-deploy.svelte';
	import OnboardingSourcePrompt from '$lib/features/onboarding/components/OnboardingSourcePrompt.svelte';
	import { buildFailureSummary } from '$lib/features/deployments/failure-summary';
	import { copyWithToast } from '$lib/utils/clipboard';

	const detail = useDeploymentDetail(
		() => page.params.id ?? '',
		() => page.params.deploymentId ?? ''
	);

	const redeploy = useFailedDeploymentRedeploy(() =>
		detail.project && page.params.id ? { id: page.params.id, branch: detail.project.branch } : null
	);

	const recentDeployments = createRecentDeploymentsQuery(() => page.params.id ?? '');
	// A viewer follows the deployment and its log; redeploy and cancel are for owners and members.
	const access = useProjectAccess(() => detail.project);
	// A class seat that closed refuses deploys, and its notice is not on this page, so the reason is.
	const seatDeploy = useSeatDeployClosed(() => detail.project);
	const projectState = $derived(
		detail.project
			? deriveProjectHeaderState(detail.project, recentDeployments.data?.data ?? [])
			: null
	);
	// A failure at "Mengecek aplikasi" often means the app stopped on a variable it reads at start, so
	// the variables from .env.example that the project has not set yet are named under it. Viewers
	// cannot read or set variables, so they are not asked.
	const envExample = $derived(detail.project?.inspection?.env_example ?? null);
	const failedAtHealthCheck = $derived(
		detail.deployment?.status === 'failed' && detail.deployment.failure?.stage === MISSING_ENV_STAGE
	);
	const envQuery = createEnvironmentVariablesQuery(
		() => page.params.id ?? '',
		() => ({
			enabled: failedAtHealthCheck && !access.readOnly && Boolean(envExample?.entries.length)
		})
	);
	const missingEnvVariables = $derived(
		failedAtHealthCheck && envExample && envQuery.data
			? missingEnvVariablesNote(envExample, {
					existingKeys: envQuery.data.map((env) => env.key),
					databaseProvided: (detail.project?.databases?.length ?? 0) > 0,
					href: variablesHref(page.params.id ?? '', VARIABLES_ANCHORS.envExample)
				})
			: null
	);
	const redeployBlockedReason = $derived.by(() => {
		if (projectState?.kind === 'suspended') return projectState.notice?.message;
		if (seatDeploy.reason) return seatDeploy.reason;
		if (projectState?.redeployBusy) {
			return 'Deployment lain sedang berjalan, jadi Redeploy belum bisa dijalankan.';
		}
		return undefined;
	});

	const breadcrumb = $derived([
		{ label: 'Riwayat', href: `/projects/${page.params.id}/deployments` as const },
		{ label: `Deployment #${detail.deployment?.sequence ?? ''}`, current: true }
	]);

	const firstLiveProjectName = $derived(
		detail.deployment &&
			detail.project &&
			isFirstSuccessfulDeployment(detail.deployment, recentDeployments.data?.data ?? [])
			? detail.project.name
			: null
	);
	// The same moment the banner celebrates: live, with an address. A first deploy that crashes is
	// no time to ask anything.
	const showSourcePrompt = $derived(
		Boolean(firstLiveProjectName && detail.publicUrl) &&
			detail.bannerInput.status === 'success' &&
			detail.bannerInput.servingState === 'live'
	);
	const commitUrl = $derived(
		getCommitUrl(detail.project?.repository_url, detail.deployment?.commit_sha)
	);
	const isRollback = $derived(detail.deployment?.trigger === DEPLOYMENT_TRIGGERS.rollback);
	const triggerLabel = $derived(
		detail.deployment
			? describeDeploymentTrigger(detail.deployment, detail.project?.workspace?.type)
			: ''
	);
	// The version this rollback went back to, linked while that deployment still exists.
	const rollbackTargetHref = $derived.by(() => {
		const targetId = detail.deployment?.rollback?.target_deployment_id;
		return targetId
			? resolveRoute('/(app)/projects/[id]/deployments/[deploymentId]', {
					id: page.params.id ?? '',
					deploymentId: targetId
				})
			: null;
	});
	const projectHref = $derived(
		resolveRoute('/(app)/projects/[id]/deployments', {
			id: page.params.id ?? ''
		}) as ResolvedPathname
	);

	let logPanel = $state<DeploymentLogPanel>();

	const FAILURE_SUMMARY_COPY_MESSAGES = {
		success: 'Ringkasan error disalin. Periksa dulu sebelum dibagikan.',
		failure: 'Browser menolak akses clipboard. Coba lagi, atau salin dari log secara manual.'
	};

	function copyFailureSummary() {
		if (!detail.deployment) return;
		const text = buildFailureSummary({
			projectName: detail.project?.name ?? 'proyek',
			deployment: detail.deployment,
			stageLines: logPanel?.failureStageLines() ?? []
		});
		void copyWithToast(text, FAILURE_SUMMARY_COPY_MESSAGES);
	}
	// Below 1024 px the log comes first, and the rest folds away until asked for.
	let detailsOpen = $state(false);

	const cancel = createCancelDeploymentMutation(
		() => page.params.id ?? '',
		() => page.params.deploymentId ?? ''
	);
	let cancelOpen = $state(false);
	let cancelError = $state('');
	const isFinished = $derived(TERMINAL_STATUSES.has(detail.deployment?.status ?? ''));

	function handleConfirmCancel() {
		if (cancel.isPending) return;
		cancelError = '';
		cancel.mutate(undefined, {
			onSuccess: () => {
				cancelOpen = false;
			},
			onError: (error) => {
				cancelError = getErrorMessage(
					error,
					'Deployment belum bisa dibatalkan. Tunggu beberapa detik, lalu tekan Batalkan deployment lagi.'
				);
			}
		});
	}

	function handleCloseCancel() {
		cancelOpen = false;
		cancelError = '';
	}
</script>

<svelte:head>
	<title>
		{pageTitle(
			detail.deployment ? `Deployment #${detail.deployment.sequence}` : 'Detail deployment',
			detail.project?.name
		)}
	</title>
</svelte:head>

{#if detail.isLoading && !detail.deployment}
	<div class="flex flex-col gap-3 lg:h-[calc(100dvh-7.5rem)]" role="status">
		<span class="sr-only">Memuat detail deployment...</span>
		<div class="skeleton h-5 w-48"></div>
		<div class="skeleton h-16 w-full"></div>
		<div
			class="grid min-h-96 flex-1 grid-cols-1 gap-3 lg:grid-cols-[16.25rem_minmax(0,1fr)] lg:gap-4"
		>
			<div class="skeleton h-12 lg:h-auto"></div>
			<div class="skeleton h-80 lg:h-auto"></div>
		</div>
	</div>
{:else if detail.deploymentError && !detail.deployment}
	<EmptyState
		icon={WarningCircle}
		tone="failed"
		title={detail.deploymentError.title}
		description={detail.deploymentError.description}
		class="col-span-full border-none bg-transparent"
	>
		{#snippet action()}
			{#if detail.deploymentError?.showRetry}
				<Button onclick={() => detail.deploymentQuery.refetch()}>
					<ArrowCounterClockwise size={18} aria-hidden="true" />
					Coba lagi
				</Button>
			{/if}
		{/snippet}
	</EmptyState>
{:else if detail.deployment}
	{#snippet toolbar()}
		<div class="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1">
			<Breadcrumb items={breadcrumb} class="shrink-0 text-sm font-semibold" />
			{#if isRollback && detail.deployment}
				<p class="text-sm text-muted" data-testid="deployment-rollback-of">
					{#if rollbackTargetHref && detail.deployment.rollback?.target_sequence != null}
						{HISTORY_COPY.rollbackToLead}
						<a
							href={rollbackTargetHref}
							class="font-mono text-primary-dark tabular-nums underline underline-offset-2"
							>#{detail.deployment.rollback.target_sequence}</a
						>
					{:else}
						{getRollbackLabel(detail.deployment)}
					{/if}
				</p>
			{/if}
		</div>
		{#if detail.deployment?.commit_message}
			<p
				class="min-w-0 flex-1 truncate text-sm text-foreground max-sm:basis-full lg:text-right"
				title={detail.deployment.commit_message}
				data-testid="deployment-commit-message"
			>
				{detail.deployment.commit_message}
			</p>
		{/if}
	{/snippet}
	<!--
		The list template, filling the window under the shell's header so the terminal ends where the
		window does: the log stays full width beside its stages, as before.
	-->
	<ListPageLayout fill {toolbar}>
		{#if detail.deploymentError}
			<div
				role="status"
				class="rounded-control border border-warning/30 bg-warning/10 px-4 py-2 text-sm text-warning-dark"
			>
				{detail.isWaitingForRateLimit
					? 'Server sedang membatasi permintaan; data terbaru dimuat sendiri sebentar lagi.'
					: 'Data terbaru belum termuat. Yang tampil adalah data terakhir.'}
			</div>
		{/if}

		<DeploymentLiveAnnouncement status={detail.bannerInput.status} />
		<DeploymentStatusBanner
			{...detail.bannerInput}
			publicUrl={detail.publicUrl}
			{firstLiveProjectName}
			{projectHref}
			onViewError={() => logPanel?.revealError()}
			onCopySummary={copyFailureSummary}
			{missingEnvVariables}
			onRedeploy={projectState?.showRedeploy === false || access.readOnly
				? undefined
				: redeploy.trigger}
			onCancel={access.readOnly ? undefined : () => (cancelOpen = true)}
			offerForceBuild={Boolean(detail.project?.active_deployment_id)}
			redeployPending={redeploy.isPending}
			redeployDisabled={!redeploy.isReady ||
				Boolean(projectState?.redeployBusy) ||
				seatDeploy.closed}
			redeployError={redeploy.errorMessage}
			{redeployBlockedReason}
		/>

		<!-- Asked at the high point of a first deploy, never before it, and never in the way. -->
		{#if showSourcePrompt}
			<OnboardingSourcePrompt />
		{/if}

		<CancelDeploymentDialog
			open={cancelOpen && !isFinished}
			sequence={detail.deployment.sequence}
			isLoading={cancel.isPending}
			error={cancelError}
			onConfirm={handleConfirmCancel}
			onClose={handleCloseCancel}
		/>

		<div
			class="grid min-h-0 grid-cols-1 gap-3 lg:min-h-96 lg:flex-[1_0_0] lg:grid-cols-[16.25rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4"
		>
			<aside class="surface-card min-w-0 lg:overflow-y-auto" aria-label="Tahapan dan info">
				<button
					type="button"
					class="flex min-h-control-lg w-full cursor-pointer items-center justify-between gap-2 rounded-card px-4 text-left text-sm font-semibold text-foreground lg:hidden"
					aria-expanded={detailsOpen}
					aria-controls="deployment-details"
					onclick={() => (detailsOpen = !detailsOpen)}
				>
					<span class="min-w-0 truncate">
						{detail.bannerInput.currentStepLabel
							? `Tahapan: ${detail.bannerInput.currentStepLabel}`
							: 'Tahapan dan info'}
					</span>
					<CaretDown
						size={16}
						aria-hidden="true"
						class={detailsOpen ? 'shrink-0 rotate-180' : 'shrink-0'}
					/>
				</button>

				<div
					id="deployment-details"
					class="flex-col gap-4 p-4 pt-1 lg:flex lg:pt-4 {detailsOpen ? 'flex' : 'hidden'}"
				>
					<div>
						<h2 class="mb-3 font-sans text-sm text-foreground">Tahapan</h2>
						{#if detail.imageBuild.kind === 'fallback'}
							<div class="mb-3">
								<ImageFallbackNote
									projectId={page.params.id ?? ''}
									state={detail.imageBuild}
									rollback={isRollback}
								/>
							</div>
						{/if}
						{#if detail.eventsError}
							<div role="alert" class="space-y-2 text-sm">
								<p class="font-semibold text-foreground">{detail.eventsError.title}</p>
								<p class="text-muted">{detail.eventsError.description}</p>
								{#if detail.eventsError.showRetry}
									<Button
										variant="secondary"
										size="sm"
										onclick={() => detail.deploymentEventsQuery.refetch()}
									>
										<ArrowCounterClockwise size={14} aria-hidden="true" />
										Coba lagi
									</Button>
								{/if}
							</div>
						{:else if detail.steps.length === 0}
							<p class="text-sm text-muted">
								Tahapan deployment ini tidak tercatat. Log-nya mungkin masih bisa membantu.
							</p>
						{:else}
							<DeploymentTimeline steps={detail.steps} projectId={page.params.id} />
						{/if}
					</div>

					<div class="border-t border-border pt-4">
						<DeploymentInfoRow
							commitSha={detail.deployment.commit_sha ?? '-'}
							{commitUrl}
							branch={detail.deployment.branch}
							trigger={triggerLabel}
							status={detail.bannerInput.status}
							timestamp={detail.infoTimestamp}
							lastUpdate={detail.lastUpdateTimestamp}
							resourceLimit={formatResourceLimit(detail.deployment)}
						/>
					</div>

					{#if isFinished}
						<p class="border-t border-border pt-4 text-sm text-foreground/70">
							Masukan soal deployment ini?
							<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, plus a query -->
							<a
								class="text-primary-dark underline underline-offset-2"
								href={feedbackPath(resolve('/feedback'), {
									projectId: page.params.id,
									deploymentId: page.params.deploymentId
								})}
							>
								Kirim masukan
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						</p>
					{/if}
				</div>
			</aside>

			<div class="h-[70dvh] min-h-80 min-w-0 lg:h-auto lg:min-h-0">
				{#key detail.deployment.id}
					<DeploymentLogPanel
						bind:this={logPanel}
						projectId={page.params.id ?? ''}
						deployment={detail.deployment}
						events={detail.events}
						projectName={detail.project?.name}
						scheduleHistoryHref={schedulesHref(page.params.id ?? '')}
					/>
				{/key}
			</div>
		</div>
	</ListPageLayout>
{:else}
	<EmptyState
		icon={WarningCircle}
		tone="muted"
		title="Deployment tidak tersedia"
		description="Data deployment ini belum bisa ditampilkan. Coba muat ulang halaman."
		class="col-span-full border-none bg-transparent"
	/>
{/if}
