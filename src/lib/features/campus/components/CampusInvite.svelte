<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import { CampusIcon } from '$lib/components/icons';
	import Button from '$lib/components/ui/Button.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { settingsHref } from '$lib/features/settings/tabs';
	import { CAMPUS_INVITE_COPY as COPY, campusInviteOffer } from '../invite';
	import { dismissCampusInviteFor, hasDismissedCampusInvite } from '../invite-state.svelte';
	import { campusVerificationEnabled } from '../presentation';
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

	// Asked only where the card could show; the endpoint is 404 while the feature is off.
	const mayAsk = $derived(
		user !== undefined &&
			!hasDismissedCampusInvite(user.id) &&
			workspace?.type === 'personal' &&
			campusVerificationEnabled(limits)
	);
	const claim = createCampusVerificationQuery(() => mayAsk);
	const offer = $derived(mayAsk && claim.isSuccess ? campusInviteOffer(claim.data) : null);

	function dismiss() {
		if (user) dismissCampusInviteFor(user.id);
		// The button that had focus is gone with the card.
		document.getElementById('main-content')?.focus();
	}
</script>

{#if offer}
	<section
		aria-labelledby="campus-invite-title"
		class="surface-card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
		data-testid="campus-invite"
	>
		<div class="flex min-w-0 items-start gap-3">
			<CampusIcon size={20} class="mt-0.5 shrink-0 text-primary-dark" aria-hidden="true" />
			<div class="min-w-0">
				<h2 id="campus-invite-title" class="font-sans text-base font-semibold text-foreground">
					{COPY.title(offer)}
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
