<script lang="ts">
	import type { Snippet } from 'svelte';
	import LoadingSkeleton from '$lib/components/feedback/LoadingSkeleton.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { createTwoFactorStatusQuery } from '$lib/features/two-factor/queries';
	import AdminForbidden from './AdminForbidden.svelte';
	import AdminTwoFactorGate from './AdminTwoFactorGate.svelte';
	import { isAdmin } from '../access';

	let { children }: { children: Snippet } = $props();

	// AuthGuard has already loaded the user. This only decides what to show; the API answers 403
	// to anyone but an admin whatever the console does.
	const currentUser = useCurrentUser();
	const admin = $derived(isAdmin(currentUser.data));

	// Read before anything of the admin area renders, so an admin who still has to turn it on sees
	// one page and no request that would be refused. When it cannot be read, the admin area opens
	// and the API's own `TWO_FACTOR_REQUIRED_FOR_ADMIN` sets this status (`query-client.ts`), which
	// also covers a server that starts to require it while the page is open.
	const twoFactor = createTwoFactorStatusQuery(() => admin);
	const mustEnrol = $derived(twoFactor.data?.required === true && !twoFactor.data.enabled);
</script>

{#if !admin}
	<AdminForbidden />
{:else if twoFactor.isLoading}
	<main
		id="main-content"
		tabindex="-1"
		class="flex min-h-screen items-center justify-center outline-none"
	>
		<LoadingSkeleton />
	</main>
{:else if mustEnrol}
	<AdminTwoFactorGate onCheck={() => twoFactor.refetch()} />
{:else}
	{@render children()}
{/if}
