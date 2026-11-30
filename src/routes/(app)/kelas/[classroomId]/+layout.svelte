<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import ClassroomTabs from '$lib/features/learn/components/ClassroomTabs.svelte';

	let { children }: { children: Snippet } = $props();

	const classroomId = $derived(page.params.classroomId ?? '');
</script>

{#key classroomId}
	<ClassroomTabs {classroomId} />
{/key}
{@render children()}
