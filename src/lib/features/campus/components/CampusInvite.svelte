<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import { CampusIcon } from '$lib/components/icons';
	import Button from '$lib/components/ui/Button.svelte';
	import { useAuthOptions, useCurrentUser } from '$lib/features/auth/queries';
	import { browserPromptStorage } from '$lib/features/onboarding/source-prompt';
	import { settingsHref } from '$lib/features/settings/tabs';
	import {
		CAMPUS_INVITE_COPY as COPY,
		dismissCampusInvite,
		hasNoCampusClaim,
		isCampusInviteDismissed,
		mayInviteToCampus
	} from '../invite';
	import { wasRefusedCampus } from '../invite-refusals.svelte';
	import { createCampusVerificationQuery } from '../queries';

	type Props = {
		/** The workspace on screen; only the personal one gets the campus limits. */
		workspace: Workspace | null;
		/** That workspace's limits, or undefined while loading and after an error. */
		limits: PilotLimits | undefined;
	};

	let { workspace, limits }: Props = $props();

	const currentUser = useCurrentUser();
	const user = $derived(currentUser.data);

	/** Also when storage refuses: hidden at least until a reload. */
	let dismissedHere = $state(false);
	const dismissed = $derived(
		dismissedHere ||
			(user !== undefined && isCampusInviteDismissed(browserPromptStorage(), user.id))
	);

	const candidate = $derived(
		mayInviteToCampus({
			accountEmail: user?.email,
			workspace,
			limits,
			dismissed,
			refused: wasRefusedCampus(user?.id)
		})
	);
	const claim = createCampusVerificationQuery(() => candidate);
	// Without email delivery the server refuses every code.
	const authOptions = useAuthOptions(() => candidate);

	const visible = $derived(
		candidate &&
			claim.isSuccess &&
			hasNoCampusClaim(claim.data) &&
			authOptions.isSuccess &&
			authOptions.data.email_delivery_enabled
	);

	function dismiss() {
		if (user) dismissCampusInvite(browserPromptStorage(), user.id);
		dismissedHere = true;
		// The button that had focus is gone with the card.
		document.getElementById('main-content')?.focus();
	}
</script>

{#if visible}
	<section
		aria-labelledby="campus-invite-title"
		class="surface-card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
		data-testid="campus-invite"
	>
		<div class="flex min-w-0 items-start gap-3">
			<CampusIcon size={20} class="mt-0.5 shrink-0 text-primary-dark" aria-hidden="true" />
			<div class="min-w-0">
				<h2 id="campus-invite-title" class="font-sans text-base font-semibold text-foreground">
					{COPY.title}
				</h2>
				<p class="mt-0.5 text-sm text-muted">{COPY.body}</p>
			</div>
		</div>
		<div class="flex shrink-0 flex-wrap gap-2">
			<Button variant="secondary" size="sm" href={settingsHref('campus') as ResolvedPathname}>
				{COPY.open}
			</Button>
			<Button variant="ghost" size="sm" onclick={dismiss}>{COPY.dismiss}</Button>
		</div>
	</section>
{/if}
