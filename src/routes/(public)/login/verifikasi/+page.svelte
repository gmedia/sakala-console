<script lang="ts">
	import TwoFactorChallenge from '$lib/features/two-factor/components/TwoFactorChallenge.svelte';
	import { TWO_FACTOR_COPY } from '$lib/features/two-factor/copy';
	import { pageTitle } from '$lib/utils/page-title';
</script>

<svelte:head>
	<title>{pageTitle(TWO_FACTOR_COPY.title)}</title>
</svelte:head>

<TwoFactorChallenge />
