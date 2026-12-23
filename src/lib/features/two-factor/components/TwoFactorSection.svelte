<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		ApiError,
		getErrorMessage,
		TWO_FACTOR_ERROR_CODES,
		wasUnanswered
	} from '$lib/api/errors';
	import {
		parseDisableRefusal,
		REQUIRED_BY,
		type TwoFactorEnrolment as Enrolment
	} from '$lib/api/resources/two-factor';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { canManageWorkspaceOf, isWorkspaceOpen } from '$lib/features/workspaces/presentation';
	import { createWorkspacesQuery } from '$lib/features/workspaces/queries';
	import { joinNames } from '$lib/features/workspaces/two-factor';
	import { settingsHref, staysOnSettingsTab } from '$lib/features/settings/tabs';
	import { enrolmentHref, isAdminPath } from '../enrolment-return';
	import { LOW_RECOVERY_CODES, RECOVERY_CODE_COUNT } from '../codes';
	import { TWO_FACTOR_COPY as COPY } from '../copy';
	import {
		createDisableTwoFactorMutation,
		createRegenerateCodesMutation,
		createStartEnrolmentMutation,
		createTwoFactorStatusQuery
	} from '../queries';
	import { createStepUp, StepUpCancelledError } from '../step-up.svelte';
	import { hasUnseenCodes } from '../unseen-codes';
	import RecoveryCodesPanel from './RecoveryCodesPanel.svelte';
	import StepUpDialog from './StepUpDialog.svelte';
	import TwoFactorEnrolment from './TwoFactorEnrolment.svelte';

	type Props = {
		/** The page that waits for it and sent someone here; it opens again once it is on. */
		returnTo?: string | null;
	};

	let { returnTo = null }: Props = $props();

	const TITLE_ID = 'two-factor-title';

	/** What is shown once, and only here: nothing below outlives its step. */
	type Step =
		| { name: 'overview' }
		| { name: 'enrolling'; enrolment: Enrolment }
		| { name: 'codes'; codes: string[]; lead: string };

	let step = $state.raw<Step>({ name: 'overview' });
	let error = $state('');
	let dialog = $state<'regenerate' | 'disable' | null>(null);

	const currentUser = useCurrentUser();
	const query = createTwoFactorStatusQuery();
	const status = $derived(query.data);

	// The status says that teams require it, and the workspace list says which.
	const workspacesQuery = createWorkspacesQuery();
	const workspaces = $derived(workspacesQuery.data ?? []);
	/** From a refusal, which names the teams even when that list is older than the requirement. */
	let refusedBy = $state.raw<{ id: string; name: string }[]>([]);
	const byTeams = $derived(status?.required_by.includes(REQUIRED_BY.teamOwner) ?? false);
	// An API that does not say why only requires it of admins.
	const byAdminRole = $derived(
		status !== undefined &&
			status.required &&
			(status.required_by.length === 0 || status.required_by.includes(REQUIRED_BY.adminRole))
	);
	const requiring = $derived(workspaces.filter((workspace) => workspace.requires_two_factor));
	const owned = $derived(requiring.filter(canManageWorkspaceOf));
	const ownedTeams = $derived(owned.length > 0 ? owned : refusedBy);
	/** Teams named in one sentence before the rest is only counted. */
	const MAX_TEAMS = 3;
	const namesOf = (items: { name: string }[]) =>
		joinNames(
			items.map(({ name }) => name),
			MAX_TEAMS
		);
	// Class staff have a seat per participant, so those are never named.
	const closed = $derived(workspaces.filter((workspace) => !isWorkspaceOpen(workspace)));
	const closedNames = $derived(namesOf(closed.filter(({ type }) => type === 'team')));
	/** The teams a plain member shuts themselves out of by turning it off. */
	const joinedNames = $derived(
		namesOf(requiring.filter((workspace) => !canManageWorkspaceOf(workspace)))
	);

	const stepUp = createStepUp();
	const start = createStartEnrolmentMutation((enrolment) => {
		step = { name: 'enrolling', enrolment };
	});
	const regenerate = createRegenerateCodesMutation((codes) => showCodes(codes, COPY.codesReplaced));
	const disable = createDisableTwoFactorMutation();

	const busy = $derived(start.isPending || regenerate.isPending || disable.isPending);
	const codesLeft = $derived(status?.recovery_codes_remaining ?? 0);
	/** Read again with every status and step, which is when it can have changed. */
	const codesUnseen = $derived(
		step.name === 'overview' && hasUnseenCodes(currentUser.data?.id, status)
	);

	/**
	 * Hidden until the API says it is offered here or in use, so nothing shows up and goes away. A
	 * `404` is an API that does not know the feature; any other failure may hide a working one.
	 */
	const visible = $derived(
		step.name !== 'overview' || status !== undefined
			? step.name !== 'overview' || status?.available || status?.enabled
			: query.isError && !(query.error instanceof ApiError && query.error.status === 404)
	);

	function showCodes(codes: string[], lead: string) {
		step = { name: 'codes', codes, lead };
	}

	const titleElement = () => document.getElementById(TITLE_ID);

	// Sent here for this one section, which is below the fold of the account tab.
	let arrived = false;
	$effect(() => {
		if (arrived || !returnTo || !visible) return;
		arrived = true;
		void tick().then(() => titleElement()?.focus());
	});

	/** The codes are saved, which is the end of what they came for. */
	function finish() {
		if (returnTo) return void goto(resolve(returnTo as '/admin'));
		void backToOverview();
	}

	async function backToOverview(message = '') {
		step = { name: 'overview' };
		error = message;
		await tick();
		titleElement()?.focus();
	}

	function describe(failure: unknown, fallback: string): string {
		if (failure instanceof ApiError) {
			if (failure.code === TWO_FACTOR_ERROR_CODES.alreadyEnabled) return COPY.alreadyOn;
			if (failure.code === TWO_FACTOR_ERROR_CODES.notEnabled) return COPY.alreadyOff;
			const refusal = parseDisableRefusal(failure);
			if (refusal) {
				refusedBy = refusal.workspaces;
				// Which teams, and the way out, stay on screen below this.
				return refusal.required_by.length === 0 ||
					refusal.required_by.includes(REQUIRED_BY.adminRole)
					? COPY.disableRefused
					: COPY.disableRefusedByTeams;
			}
			if (failure.status === 404) return COPY.notAvailable;
		}
		return getErrorMessage(failure, fallback);
	}

	/** `unanswered` replaces the plain message when the action may have run without its answer. */
	async function guarded(action: () => Promise<unknown>, fallback: string, unanswered?: string) {
		if (busy) return;
		dialog = null;
		const before = error;
		error = '';
		try {
			await stepUp.run(action);
		} catch (failure) {
			// Cancelled: nothing ran, so what was said before it still holds.
			if (failure instanceof StepUpCancelledError) error = before;
			else error = unanswered && wasUnanswered(failure) ? unanswered : describe(failure, fallback);
			// The button that started this was off while it ran, which drops keyboard focus.
			await tick();
			if (document.activeElement === document.body) titleElement()?.focus();
		}
	}
</script>

<!-- The old codes stop working when new ones are made, so leaving before those arrive loses both. -->
<LeaveGuard
	dirty={regenerate.isPending}
	keepsInput={staysOnSettingsTab}
	description={COPY.leaveUnsaved}
	discardLabel={COPY.leaveAnyway}
/>

{#if visible}
	<section
		aria-labelledby={TITLE_ID}
		class="surface-card flex flex-col gap-4 p-4 sm:p-6"
		data-testid="two-factor-section"
	>
		<div class="flex flex-col gap-1">
			<div class="flex flex-wrap items-center gap-2">
				<h2
					id={TITLE_ID}
					tabindex="-1"
					class="font-sans text-base font-semibold text-foreground focus:outline-none"
				>
					{COPY.title}
				</h2>
				{#if status}
					<Badge tone={status.enabled ? 'success' : 'muted'}>
						{status.enabled ? COPY.on : COPY.off}
					</Badge>
				{/if}
			</div>
			{#if step.name === 'overview' && status}
				<p class="text-sm text-muted">
					{#if status.enabled}
						{#if status.confirmed_at}{COPY.onSince(status.confirmed_at)}{/if}
						{COPY.codesLeft(codesLeft, RECOVERY_CODE_COUNT)}.
					{:else}
						{COPY.offLead}
					{/if}
				</p>
			{/if}
		</div>

		{#if step.name === 'enrolling'}
			<TwoFactorEnrolment
				enrolment={step.enrolment}
				onConfirmed={(codes) => showCodes(codes, COPY.codesTurnedOn)}
				onEnd={backToOverview}
			/>
		{:else if step.name === 'codes'}
			<RecoveryCodesPanel
				codes={step.codes}
				lead={step.lead}
				email={currentUser.data?.email}
				onDone={finish}
			/>
		{:else if !status}
			<!-- Part of the page as it loads, not the answer to an action, so it does not interrupt. -->
			<div class="flex flex-wrap items-center gap-3">
				<p class="text-sm text-error-dark">{COPY.loadFailed}</p>
				<Button size="sm" variant="secondary" onclick={() => query.refetch()}>{COPY.retry}</Button>
			</div>
		{:else}
			{#if codesUnseen}
				{#if !error}
					<p class="text-sm text-warning-dark" data-testid="recovery-codes-unseen">
						{COPY.codesNeverSeen}
					</p>
				{/if}
			{:else if status.enabled && codesLeft <= LOW_RECOVERY_CODES}
				<p class="text-sm text-warning-dark" data-testid="recovery-codes-low">
					{codesLeft === 0 ? COPY.codesGone : COPY.codesLow}
				</p>
			{/if}
			{#if error}
				<p class="text-sm text-error-dark" role="alert">{error}</p>
			{/if}
			{#if byAdminRole && !error}
				<p class="text-sm text-foreground" data-testid="two-factor-required">
					{status.enabled ? COPY.requiredOn : COPY.requiredOff}
				</p>
			{/if}
			{#if !status.enabled && closed.length > 0}
				<p class="text-sm wrap-anywhere text-foreground" data-testid="two-factor-closed-teams">
					{closedNames ? COPY.closedTeams(closedNames) : COPY.closedSeats}
				</p>
			{:else if status.enabled && byTeams}
				<div class="text-sm text-foreground" data-testid="two-factor-required-teams">
					{#if ownedTeams.length > 0}
						<p>{COPY.requiredByTeams}</p>
						<ul class="my-1 flex list-disc flex-col gap-1 pl-5">
							{#each ownedTeams as team (team.id)}
								<li>
									<a
										href={resolve(`/workspaces/${team.id}`)}
										class="inline-flex min-h-6 items-center font-medium wrap-anywhere text-primary-dark underline underline-offset-2"
									>
										{team.name}
									</a>
								</li>
							{/each}
						</ul>
						<p>{COPY.requiredByTeamsHow}</p>
					{:else}
						<p>{COPY.requiredByUnknownTeams}</p>
					{/if}
				</div>
			{/if}

			<div class="flex flex-wrap gap-2">
				{#if status.enabled}
					{#if returnTo}
						<Button
							variant={codesUnseen ? 'secondary' : 'primary'}
							href={resolve(returnTo as '/admin')}
						>
							{isAdminPath(returnTo) ? COPY.backToAdmin : COPY.backToPage}
						</Button>
					{/if}
					<Button
						variant="secondary"
						disabled={busy}
						aria-busy={regenerate.isPending}
						onclick={() => (dialog = 'regenerate')}
					>
						{regenerate.isPending ? COPY.regenerating : COPY.regenerate}
					</Button>
					{#if !status.required}
						<Button
							variant="secondary"
							disabled={busy}
							aria-busy={disable.isPending}
							onclick={() => (dialog = 'disable')}
						>
							{disable.isPending ? COPY.turningOff : COPY.turnOff}
							<span class="sr-only">verifikasi dua langkah</span>
						</Button>
					{/if}
				{:else}
					<Button
						disabled={busy}
						aria-busy={start.isPending}
						onclick={() => guarded(() => start.mutateAsync(), COPY.startFailed)}
					>
						{start.isPending ? COPY.starting : COPY.turnOn}
						<span class="sr-only">verifikasi dua langkah</span>
					</Button>
				{/if}
			</div>

			<LearnMore topic={COPY.learnTopic} testid="two-factor-learn">
				<ul class="flex list-disc flex-col gap-1 pl-5">
					{#each COPY.learn as line (line)}
						<li>{line}</li>
					{/each}
					<li>{status.required ? COPY.learnNewPhoneRequired : COPY.learnNewPhone}</li>
				</ul>
			</LearnMore>
		{/if}
	</section>
{/if}

<Dialog
	open={dialog === 'regenerate'}
	title={COPY.regenerateTitle}
	description={COPY.regenerateBody}
	confirmLabel={COPY.regenerateConfirm}
	onConfirm={() =>
		guarded(() => regenerate.mutateAsync(), COPY.regenerateFailed, COPY.regenerateUnanswered)}
	onCancel={() => (dialog = null)}
/>

<Dialog
	open={dialog === 'disable'}
	title={COPY.turnOffTitle}
	confirmLabel={COPY.turnOffConfirm}
	variant="destructive"
	onConfirm={() => guarded(() => disable.mutateAsync(), COPY.turnOffFailed)}
	onCancel={() => (dialog = null)}
>
	<ul class="flex list-outside list-disc flex-col gap-1.5 pl-5 text-sm text-foreground">
		{#each COPY.turnOffEffects as effect (effect)}
			<li>{effect}</li>
		{/each}
		{#if status?.available && joinedNames}
			<li class="wrap-anywhere">{COPY.turnOffCloses(joinedNames)}</li>
		{/if}
		{#if status && !status.available}
			<li>{COPY.turnOffNoReturn}</li>
		{/if}
	</ul>
</Dialog>

<StepUpDialog
	controller={stepUp}
	returnTo={returnTo ? enrolmentHref(returnTo) : settingsHref('account')}
	returnFocus={titleElement}
/>
