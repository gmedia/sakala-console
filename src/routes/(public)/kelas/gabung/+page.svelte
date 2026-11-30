<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/ui/Button.svelte';
	import AuthStatusScreen from '$lib/features/auth/components/AuthStatusScreen.svelte';
	import { takeClassLink } from '$lib/features/learn/pending-invite';
	import { pageTitle } from '$lib/utils/page-title';

	/*
	 * Where signing in from a class link comes back to. The token waited in this tab's
	 * sessionStorage (features/learn/pending-invite.ts), so it never travelled with the sign-in.
	 */
	let missing = $state(false);

	onMount(() => {
		const token = takeClassLink();
		if (token) {
			void goto(resolve(`/kelas/gabung/${token}`), { replaceState: true });
		} else {
			missing = true;
		}
	});
</script>

<svelte:head><title>{pageTitle('Gabung kelas')}</title></svelte:head>

{#if missing}
	<AuthStatusScreen
		tone="unknown"
		title="Buka lagi tautan kelas"
		description="Tautan kelas tidak tersimpan di browser ini. Buka lagi tautan dari pengajarmu."
		focusHeading
	>
		<Button href={resolve('/projects')} size="lg" class="w-full">Buka Sakala</Button>
	</AuthStatusScreen>
{:else}
	<main id="main-content" class="flex min-h-screen items-center justify-center p-4">
		<h1 class="sr-only">Membuka tautan kelas</h1>
		<div
			class="skeleton h-40 w-full max-w-sm"
			role="status"
			aria-label="Membuka tautan kelas"
		></div>
	</main>
{/if}
