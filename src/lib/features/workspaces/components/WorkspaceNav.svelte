<script lang="ts">
	// Links are resolveRoute() output.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { resolveRoute } from '$app/paths';
	import { sectionNavLinkClass } from '$lib/components/layout/section-nav';
	import { USAGE_COPY } from '$lib/features/usage/copy';
	import { workspaceUsageHref } from '$lib/features/usage/routes';

	/** The two pages of a team or class seat. A personal workspace only has Pemakaian, so no nav. */
	let { workspaceId, current }: { workspaceId: string; current: 'members' | 'usage' } = $props();

	const links = $derived([
		{
			id: 'members',
			label: USAGE_COPY.members,
			href: resolveRoute('/(app)/workspaces/[workspaceId]', { workspaceId })
		},
		{ id: 'usage', label: USAGE_COPY.title, href: workspaceUsageHref(workspaceId) }
	]);
</script>

<nav aria-label={USAGE_COPY.nav} data-testid="workspace-sections">
	<ul class="flex flex-wrap gap-1">
		{#each links as link (link.id)}
			<li>
				<a
					href={link.href}
					aria-current={link.id === current ? 'page' : undefined}
					class={sectionNavLinkClass(link.id === current)}>{link.label}</a
				>
			</li>
		{/each}
	</ul>
</nav>
