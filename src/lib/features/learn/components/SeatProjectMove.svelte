<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import type { Project } from '$lib/features/projects/type';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { MOVE_COPY, canMoveToPersonal, deriveSeatNotice } from '../lifecycle';
	import ClassSeatNotice from './ClassSeatNotice.svelte';
	import MoveProjectDialog from './MoveProjectDialog.svelte';

	/**
	 * "Pindahkan ke workspace pribadi" for a project in the caller's own class seat. On every
	 * project page (`notice`) it only shows while the seat is going, inside the class-seat notice; on
	 * the danger page of the settings (`settings`) it is always there for the seat's owner.
	 */
	type Props = {
		project: Pick<Project, 'id' | 'name' | 'databases' | 'buckets' | 'valkeys'> & {
			public_url?: string | null;
			workspace?: { id: string; type: string } | null;
		};
		variant: 'notice' | 'settings';
	};

	let { project, variant }: Props = $props();

	const workspaces = useActiveWorkspace();
	const seat = $derived(
		project.workspace?.type === 'class_seat'
			? (workspaces.workspaces.find((item) => item.id === project.workspace?.id) ?? null)
			: null
	);
	const owner = $derived(canMoveToPersonal(seat));
	const notice = $derived(owner ? deriveSeatNotice(seat?.classroom ?? null) : null);

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);
</script>

{#snippet button(size: 'sm' | 'md')}
	<Button
		variant="secondary"
		{size}
		class="whitespace-nowrap max-md:w-full"
		bind:ref={trigger}
		onclick={() => (open = true)}
		data-testid="move-project"
	>
		{MOVE_COPY.action}
	</Button>
{/snippet}

{#if owner}
	{#if variant === 'notice' && notice}
		{#snippet action()}
			{@render button('sm')}
		{/snippet}
		<ClassSeatNotice classroom={seat?.classroom ?? null} {action} />
	{:else if variant === 'settings'}
		<section
			class="flex w-full flex-col justify-between gap-4 rounded-card border border-border bg-surface p-4 sm:flex-row sm:items-center sm:p-6"
			aria-labelledby="move-project-title"
			data-testid="move-project-row"
		>
			<div class="min-w-0">
				<h2 id="move-project-title" class="font-sans text-base font-semibold text-foreground">
					{MOVE_COPY.action}
				</h2>
				<p class="mt-1 text-sm text-foreground">{MOVE_COPY.settingsBody}</p>
			</div>
			{@render button('md')}
		</section>
	{/if}
	<MoveProjectDialog bind:open {project} returnFocus={() => trigger} />
{/if}
