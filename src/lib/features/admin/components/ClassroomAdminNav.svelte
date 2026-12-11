<script lang="ts">
	import { resolve } from '$app/paths';
	import { sectionNavLinkClass } from '$lib/components/layout/section-nav';
	import { ADMIN_CLASSROOM_COPY, ADMIN_CLASSROOM_SECTIONS } from '../classrooms';

	/** The class list and the deadline metrics: one menu entry, two pages. */
	let { active }: { active: (typeof ADMIN_CLASSROOM_SECTIONS)[number]['id'] } = $props();
</script>

<nav aria-label={ADMIN_CLASSROOM_COPY.nav} class="mb-4" data-testid="classroom-admin-sections">
	<ul class="flex flex-wrap gap-1">
		{#each ADMIN_CLASSROOM_SECTIONS as section (section.id)}
			<li>
				<a
					href={section.id === 'list'
						? resolve('/admin/classrooms')
						: resolve('/admin/classrooms/metrics')}
					aria-current={active === section.id ? 'page' : undefined}
					class={sectionNavLinkClass(active === section.id)}
				>
					{section.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
