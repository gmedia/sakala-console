<script lang="ts">
	import { tick } from 'svelte';
	import { resolveRoute } from '$app/paths';
	import { ApiError, TWO_FACTOR_ERROR_CODES } from '$lib/api/errors';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import StepUpDialog from '$lib/features/two-factor/components/StepUpDialog.svelte';
	import { enrolmentHref } from '$lib/features/two-factor/enrolment-return';
	import { createStepUp, StepUpCancelledError } from '$lib/features/two-factor/step-up.svelte';
	import { createSetTwoFactorRequirementMutation } from '../mutations';
	import { workspaceErrorMessage } from '../presentation';
	import { createWorkspaceMembersQuery } from '../queries';
	import { namesUpTo, teamCompliance } from '../two-factor';
	import { TEAM_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';

	/** Owners only. An API that cannot require it leaves `requires_two_factor` out. */
	let { workspace }: { workspace: Workspace } = $props();

	const TITLE_ID = 'team-two-factor-title';
	/** Names listed in the dialog before the rest is only counted. */
	const MAX_NAMES = 5;

	const user = useCurrentUser();
	const members = createWorkspaceMembersQuery(() => workspace.id);
	const setRequirement = createSetTwoFactorRequirementMutation(() => workspace.id);
	const stepUp = createStepUp();

	let dialog = $state<'require' | 'stop' | null>(null);
	let error = $state('');

	const required = $derived(workspace.requires_two_factor === true);
	const compliance = $derived(teamCompliance(members.data));
	const ownMissing = $derived(
		compliance?.missing.some((member) => member.user.id === user.data?.id) ?? false
	);
	const losing = $derived(namesUpTo(compliance?.missing ?? [], MAX_NAMES));
	const pageHref = $derived(
		resolveRoute('/(app)/workspaces/[workspaceId]', { workspaceId: workspace.id })
	);
	// Off and not offered here: nothing to decide. An error stays readable, whatever changed since.
	const visible = $derived(required || compliance !== null || error !== '');

	const title = () => document.getElementById(TITLE_ID);

	function ask(kind: 'require' | 'stop') {
		error = '';
		dialog = kind;
		// The dialog says who loses access, so it should not count from an old list.
		void members.refetch();
	}

	function describe(failure: unknown, fallback: string): string {
		if (failure instanceof ApiError) {
			if (failure.code === TWO_FACTOR_ERROR_CODES.neededToRequire) return COPY.ownFirst;
			if (failure.code === TWO_FACTOR_ERROR_CODES.unavailable) return COPY.unavailable;
		}
		return workspaceErrorMessage(failure, fallback);
	}

	async function change(next: boolean) {
		if (setRequirement.isPending) return;
		dialog = null;
		try {
			await stepUp.run(() => setRequirement.mutateAsync(next));
		} catch (failure) {
			if (!(failure instanceof StepUpCancelledError)) {
				error = describe(failure, next ? COPY.requireFailed : COPY.stopFailed);
			}
		}
		// The button that started this was off while it ran, which drops keyboard focus.
		await tick();
		if (document.activeElement === document.body) title()?.focus();
	}
</script>

{#if visible}
	<section
		class="surface-card flex flex-col gap-4 p-4 sm:p-6"
		aria-labelledby={TITLE_ID}
		data-testid="team-two-factor"
	>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="flex min-w-0 flex-1 basis-64 flex-col gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<h3
						id={TITLE_ID}
						tabindex="-1"
						class="text-base font-semibold text-foreground focus:outline-none"
					>
						{COPY.title}
					</h3>
					<Badge tone={required ? 'success' : 'muted'}>
						{required ? COPY.required : COPY.optional}
					</Badge>
				</div>
				<p class="text-sm text-muted" role="status" data-testid="team-two-factor-state">
					{required ? COPY.requiredLead : COPY.optionalLead}
					{#if compliance}
						{COPY.count(compliance.enabled, compliance.total)}
					{:else if required && members.isSuccess}
						{COPY.paused}
					{/if}
				</p>
			</div>
			{#if required}
				<Button
					variant="secondary"
					size="sm"
					disabled={setRequirement.isPending}
					aria-busy={setRequirement.isPending}
					onclick={() => ask('stop')}
				>
					{setRequirement.isPending ? COPY.stopping : COPY.stop}
				</Button>
			{:else if compliance && !ownMissing}
				<Button
					variant="secondary"
					size="sm"
					disabled={setRequirement.isPending}
					aria-busy={setRequirement.isPending}
					onclick={() => ask('require')}
				>
					{setRequirement.isPending ? COPY.requiring : COPY.require}
					<span class="sr-only">verifikasi dua langkah</span>
				</Button>
			{:else if compliance}
				<Button variant="secondary" size="sm" href={enrolmentHref(pageHref) as '/settings'}>
					{COPY.ownFirstAction}
				</Button>
			{/if}
		</div>
		{#if error}
			<p class="text-sm text-error-dark" role="alert">{error}</p>
		{:else if !required && ownMissing}
			<p class="text-sm text-foreground">{COPY.ownFirst}</p>
		{/if}
	</section>
{/if}

<Dialog
	open={dialog === 'require'}
	title={COPY.requireTitle(workspace.name)}
	confirmLabel={COPY.require}
	initialFocus="cancel"
	onConfirm={() => change(true)}
	onCancel={() => (dialog = null)}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="require-effects">
		{#if !compliance}
			<p>{COPY.losesUnknown}</p>
		{:else if compliance.missing.length === 0}
			<p>{COPY.losesNothing}</p>
		{:else}
			<p>
				{COPY.losesAccess(compliance.missing.length)}
				<strong class="font-medium wrap-anywhere">
					{losing.names.join(', ')}{losing.others > 0
						? `, ${COPY.andOthers(losing.others)}`
						: ''}</strong
				>.
			</p>
		{/if}
		<ul class="flex list-outside list-disc flex-col gap-1.5 pl-5">
			{#if !compliance || compliance.missing.length > 0}
				<li>{COPY.tokensPause}</li>
			{/if}
			<li>{COPY.keepsRunning}</li>
			<li>{COPY.membersTold}</li>
		</ul>
	</div>
</Dialog>

<Dialog
	open={dialog === 'stop'}
	title={COPY.stopTitle(workspace.name)}
	confirmLabel={COPY.stop}
	initialFocus="cancel"
	onConfirm={() => change(false)}
	onCancel={() => (dialog = null)}
>
	<ul class="flex list-outside list-disc flex-col gap-1.5 pl-5 text-sm text-foreground">
		{#each COPY.stopEffects as effect (effect)}
			<li>{effect}</li>
		{/each}
		{#if members.isSuccess && !compliance}
			<li>{COPY.stopNoReturn}</li>
		{/if}
	</ul>
</Dialog>

<StepUpDialog controller={stepUp} returnTo={pageHref} returnFocus={title} />
