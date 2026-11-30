<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/utils/page-title';
	import JoinClassroomPage from '$lib/features/learn/components/JoinClassroomPage.svelte';

	// The class link: `/kelas/gabung/{token}` (sakala-api docs/LEARN.md).
	const token = $derived(page.params.token ?? '');
</script>

<svelte:head>
	<title>{pageTitle('Gabung kelas')}</title>
	<!-- The token is in the address. Caddy also sends Referrer-Policy: no-referrer for this path
	     (docker/Caddyfile); this covers arriving here by client-side navigation. -->
	<meta name="referrer" content="no-referrer" />
</svelte:head>

{#key token}
	<JoinClassroomPage {token} />
{/key}
