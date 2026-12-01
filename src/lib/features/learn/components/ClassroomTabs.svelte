<script lang="ts">
	// The hrefs come from resolveRoute() in ../routes.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { page } from '$app/state';
	import { createClassroomQuery } from '../queries';
	import {
		classroomAssignmentsHref,
		classroomHref,
		classroomParticipantsHref,
		classroomSettingsHref
	} from '../routes';

	/**
	 * The sections of one class, like a project's tabs. Shown once the class has been read, so a
	 * host member who is not on its staff (403) gets no tabs to pages that would refuse them.
	 */
	let { classroomId }: { classroomId: string } = $props();

	const query = createClassroomQuery(() => classroomId);

	const tabs = $derived([
		{ id: 'overview', label: 'Ringkasan', href: classroomHref(classroomId) },
		{ id: 'assignments', label: 'Penugasan', href: classroomAssignmentsHref(classroomId) },
		{ id: 'participants', label: 'Peserta', href: classroomParticipantsHref(classroomId) },
		{ id: 'settings', label: 'Pengaturan', href: classroomSettingsHref(classroomId) }
	]);

	const active = $derived.by(() => {
		const path = page.url.pathname.replace(/\/+$/, '');
		if (path.startsWith(classroomAssignmentsHref(classroomId))) return 'assignments';
		if (path.startsWith(classroomParticipantsHref(classroomId))) return 'participants';
		if (path.startsWith(classroomSettingsHref(classroomId))) return 'settings';
		return 'overview';
	});
</script>

{#if query.data}
	<nav class="mb-6 border-b border-border" aria-label="Bagian kelas" data-testid="classroom-tabs">
		<!-- Wraps to a second row on a narrow screen instead of scrolling (docs/UI_GUIDELINES.md). -->
		<ul class="-mb-px flex flex-wrap gap-x-4 sm:gap-x-8">
			{#each tabs as tab (tab.id)}
				<li>
					<a
						href={tab.href}
						aria-current={active === tab.id ? 'page' : undefined}
						class="inline-flex min-h-11 items-center border-b-2 px-1 text-sm font-medium whitespace-nowrap transition-colors
						{active === tab.id
							? 'border-primary text-primary'
							: 'border-transparent text-muted hover:border-border hover:text-foreground'}"
					>
						{tab.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
{/if}
