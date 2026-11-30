<script lang="ts">
	import { resolve } from '$app/paths';
	import { sectionNavLinkClass } from '$lib/components/layout/section-nav';
	import { ADMIN_CAMPUS_COPY, ADMIN_CAMPUS_SECTIONS } from '../campus';

	/** The claims and the domains of campus verification: one menu entry, two pages. */
	let { active }: { active: (typeof ADMIN_CAMPUS_SECTIONS)[number]['id'] } = $props();
</script>

<nav aria-label={ADMIN_CAMPUS_COPY.nav} class="mb-4" data-testid="campus-admin-sections">
	<ul class="flex flex-wrap gap-1">
		{#each ADMIN_CAMPUS_SECTIONS as section (section.id)}
			<li>
				<a
					href={section.id === 'claims'
						? resolve('/admin/institution-verifications')
						: resolve('/admin/institution-domains')}
					aria-current={active === section.id ? 'page' : undefined}
					class={sectionNavLinkClass(active === section.id)}
				>
					{section.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
