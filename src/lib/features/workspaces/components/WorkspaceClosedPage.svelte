<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import FocusedPageLayout from '$lib/components/layout/templates/FocusedPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { enrolmentHref } from '$lib/features/two-factor/enrolment-return';
	import { pageTitle } from '$lib/utils/page-title';
	import { useActiveWorkspace } from '../access.svelte';
	import type { ClosedWorkspace } from '../closure.svelte';
	import { TEAM_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';
	import LeaveWorkspaceDialog from './LeaveWorkspaceDialog.svelte';

	type Props = {
		workspace: ClosedWorkspace;
		/**
		 * Reads the workspaces again, for someone who turned it on elsewhere, or whose team stopped
		 * requiring it. When it is open, this page is gone by the time this resolves.
		 */
		onCheck: () => Promise<boolean>;
	};

	let { workspace, onCheck }: Props = $props();

	const TITLE_ID = 'workspace-closed-title';

	const workspaces = useActiveWorkspace();
	const personal = $derived(workspaces.workspaces.find((item) => item.type === 'personal'));
	const isSeat = $derived(workspace.membership?.type === 'class_seat');
	const isTeam = $derived(workspace.membership?.type === 'team');
	const enrolHref = $derived(
		enrolmentHref(page.url.pathname + page.url.search + page.url.hash) as '/settings'
	);

	let checking = $state(false);
	let outcome = $state('');
	let leaveOpen = $state(false);
	let leaveTrigger = $state<HTMLElement | null>(null);

	// It can replace an open page, and the element that had focus with it.
	$effect(() => {
		void tick().then(() => {
			if (document.activeElement === document.body) document.getElementById(TITLE_ID)?.focus();
		});
	});

	async function check() {
		if (checking) return;
		checking = true;
		outcome = '';
		outcome = (await onCheck()) ? COPY.closedStill : COPY.closedCheckFailed;
		checking = false;
	}

	// Choosing the workspace is enough on a page of the active one; any other page has to be left.
	function openPersonal() {
		if (!personal) return;
		workspaces.select(personal.id);
		void goto(resolve('/projects'));
	}
</script>

<svelte:head><title>{pageTitle(COPY.closedTitle, workspace.name)}</title></svelte:head>

<FocusedPageLayout>
	<section
		class="surface-card flex flex-col gap-5 p-4 sm:p-6"
		aria-labelledby={TITLE_ID}
		data-testid="workspace-closed"
	>
		<div class="flex flex-col gap-2">
			<h2 id={TITLE_ID} tabindex="-1" class="text-xl wrap-anywhere focus:outline-none">
				{COPY.closedTitle}
			</h2>
			<p class="text-sm wrap-anywhere text-foreground">
				{isSeat ? COPY.closedSeatLead : COPY.closedLead(workspace.name)}
			</p>
			<p class="text-sm text-muted">{COPY.closedBody}</p>
		</div>

		<div class="flex flex-wrap gap-2">
			<Button class="max-sm:w-full" href={enrolHref}>{COPY.closedAction}</Button>
			{#if personal}
				<Button variant="secondary" class="max-sm:w-full" onclick={openPersonal}>
					{COPY.openPersonal}
				</Button>
			{/if}
		</div>

		<div
			class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-4 text-sm"
		>
			<!-- Not `disabled`, which would drop keyboard focus while it checks. -->
			<Button variant="link" aria-disabled={checking} onclick={check}>
				{checking ? COPY.closedChecking : COPY.closedCheck}
			</Button>
			{#if isTeam}
				<Button
					variant="ghost"
					size="sm"
					class="text-error-dark hover:text-error-dark max-sm:-ml-3"
					bind:ref={leaveTrigger}
					onclick={() => (leaveOpen = true)}
				>
					{COPY.leave}
				</Button>
			{/if}
		</div>
		<p class="text-sm text-foreground empty:hidden" role="status">{outcome}</p>
	</section>
</FocusedPageLayout>

{#if isTeam}
	<LeaveWorkspaceDialog
		bind:open={leaveOpen}
		{workspace}
		lastOwnerMessage={COPY.leaveLastOwner}
		returnFocus={() => leaveTrigger}
	/>
{/if}
