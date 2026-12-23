<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CaretUpDown from 'phosphor-svelte/lib/CaretUpDown';
	import Check from 'phosphor-svelte/lib/Check';
	import EnvelopeSimple from 'phosphor-svelte/lib/EnvelopeSimple';
	import GearSix from 'phosphor-svelte/lib/GearSix';
	import Plus from 'phosphor-svelte/lib/Plus';
	import UsersThree from 'phosphor-svelte/lib/UsersThree';
	import UserIcon from 'phosphor-svelte/lib/User';
	import { cn } from '$lib/utils/cn';
	import { confirmLeave } from '$lib/components/leave-guard/leave-guard';
	import { useActiveWorkspace } from '../access.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import { LEARN_COPY } from '$lib/features/learn/presentation';
	import {
		ROLE_LABELS,
		canManageWorkspaceOf,
		isWorkspaceOpen,
		projectCountLabel,
		switcherWorkspaces,
		workspaceLabel
	} from '../presentation';
	import { createMyInvitationsQuery } from '../queries';
	import { TEAM_TWO_FACTOR_COPY } from '../two-factor-copy';
	import CreateWorkspaceDialog from './CreateWorkspaceDialog.svelte';

	type Props = {
		/** The page on screen is closed, so choosing the workspace that is already active leaves it. */
		closed?: boolean;
		onNavigate?: () => void;
	};

	let { closed = false, onNavigate }: Props = $props();

	const workspaces = useActiveWorkspace();
	const invitationsQuery = createMyInvitationsQuery();
	const invitationCount = $derived(invitationsQuery.data?.length ?? 0);

	let createOpen = $state(false);
	let triggerRef = $state<HTMLElement | null>(null);

	const active = $derived(workspaces.active);
	// A participant's class seats get their own group; seats the user reads as staff stay out.
	const groups = $derived(switcherWorkspaces(workspaces.workspaces, active?.id));

	/** What kind of workspace this is, and the role when it is not simply the user's own. */
	function kindLabel(workspace: Workspace): string {
		if (workspace.type === 'personal') return 'Workspace pribadi';
		if (workspace.type === 'class_seat') {
			return workspace.role === 'owner'
				? LEARN_COPY.seatType
				: `${LEARN_COPY.seatType} · ${ROLE_LABELS[workspace.role]}`;
		}
		return `Workspace tim · ${ROLE_LABELS[workspace.role]}`;
	}

	function itemLabel(workspace: Workspace): string {
		if (workspace.type === 'personal') return 'Workspace pribadi';
		if (workspace.type === 'class_seat' && workspace.role === 'owner') return LEARN_COPY.seatType;
		return ROLE_LABELS[workspace.role];
	}

	/**
	 * The workspace pages have no item in the navigation: the switcher is how people get there, so
	 * it marks that section as where they are, the way "Proyek" stays active on every project page.
	 */
	const USAGE_ROUTE = '/(app)/workspaces/[workspaceId]/usage';
	const WORKSPACE_ROUTES = ['/(app)/workspaces/', '/(app)/workspace-invitations'];
	const isWorkspaceLocation = $derived(
		WORKSPACE_ROUTES.some((route) => page.route.id?.startsWith(route) ?? false) &&
			// Pemakaian of the active workspace has its own item in the navigation.
			!(page.route.id === USAGE_ROUTE && page.params.workspaceId === active?.id)
	);

	const itemClass =
		'flex min-h-control-md cursor-pointer items-center gap-3 rounded-control px-3 text-sm text-foreground outline-none data-highlighted:bg-background-soft';

	// The project list follows the active workspace, so switching lands there. Unsaved input on
	// the page is asked about first, before the workspace changes under it.
	function handleSelect(id: string) {
		if (id === active?.id && !closed) return;
		confirmLeave(() => {
			workspaces.select(id);
			onNavigate?.();
			void goto(resolve('/projects'));
		});
	}

	/** Takes an already resolved path. */
	function navigate(href: string) {
		confirmLeave(() => {
			onNavigate?.();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller
			void goto(href);
		});
	}
</script>

{#snippet workspaceItems(items: Workspace[])}
	{#each items as workspace (workspace.id)}
		<!-- The radio group reports only a changed value. -->
		<DropdownMenu.RadioItem
			value={workspace.id}
			class={itemClass}
			onSelect={() => {
				if (workspace.id === active?.id) handleSelect(workspace.id);
			}}
		>
			{#snippet children({ checked })}
				<span class="flex min-w-0 flex-1 flex-col py-1.5">
					<span class="truncate font-medium">{workspaceLabel(workspace)}</span>
					<span class="truncate text-xs text-muted">
						{itemLabel(workspace)} · {isWorkspaceOpen(workspace)
							? projectCountLabel(workspace.projects_count)
							: TEAM_TWO_FACTOR_COPY.switcherClosed}
					</span>
				</span>
				<Check
					size={16}
					class={cn('shrink-0 text-primary-dark', !checked && 'invisible')}
					aria-hidden="true"
				/>
			{/snippet}
		</DropdownMenu.RadioItem>
	{/each}
{/snippet}

{#if active}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger
			bind:ref={triggerRef}
			data-testid="workspace-switcher"
			aria-label={`Workspace aktif: ${workspaceLabel(active)}${active.type === 'class_seat' ? ` (${LEARN_COPY.seatType.toLowerCase()})` : ''}. Ganti workspace`}
			aria-current={isWorkspaceLocation ? 'page' : undefined}
			class={cn(
				'flex w-full cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-left transition-colors',
				isWorkspaceLocation
					? 'border-primary bg-primary-50'
					: 'border-border bg-surface hover:bg-background-soft'
			)}
		>
			<span
				class="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary-50 text-primary-dark"
				aria-hidden="true"
			>
				{#if active.type === 'personal'}
					<UserIcon size={16} />
				{:else if active.type === 'class_seat'}
					<ClassroomIcon size={16} />
				{:else}
					<UsersThree size={16} />
				{/if}
			</span>
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate text-sm font-semibold text-foreground">{workspaceLabel(active)}</span>
				<span class="truncate text-xs text-muted">
					{kindLabel(active)} · {projectCountLabel(active.projects_count)}
				</span>
			</span>
			{#if invitationCount > 0}
				<span
					class="rounded-full bg-primary px-1.5 text-xs font-semibold text-white tabular-nums"
					aria-label={`${invitationCount} undangan menunggu`}
				>
					{invitationCount}
				</span>
			{/if}
			<CaretUpDown size={16} class="shrink-0 text-muted" aria-hidden="true" />
		</DropdownMenu.Trigger>

		<DropdownMenu.Portal>
			<DropdownMenu.Content
				sideOffset={4}
				align="start"
				class="z-50 w-(--bits-dropdown-menu-anchor-width) min-w-60 rounded-overlay border border-border bg-surface p-1 shadow-overlay"
			>
				<DropdownMenu.RadioGroup value={active.id} onValueChange={handleSelect}>
					<DropdownMenu.Group>
						<DropdownMenu.GroupHeading class="px-3 pt-2 pb-1 text-xs font-medium text-muted">
							Workspace
						</DropdownMenu.GroupHeading>
						{@render workspaceItems(groups.own)}
					</DropdownMenu.Group>
					{#if groups.seats.length > 0}
						<DropdownMenu.Group data-testid="class-seat-group">
							<DropdownMenu.GroupHeading class="px-3 pt-2 pb-1 text-xs font-medium text-muted">
								{LEARN_COPY.nav}
							</DropdownMenu.GroupHeading>
							{@render workspaceItems(groups.seats)}
						</DropdownMenu.Group>
					{/if}
				</DropdownMenu.RadioGroup>

				<DropdownMenu.Separator class="my-1 h-px bg-border" />

				{#if active.type !== 'personal'}
					<DropdownMenu.Item
						class={itemClass}
						onSelect={() => navigate(resolve(`/workspaces/${active.id}`))}
					>
						<GearSix size={16} class="shrink-0" aria-hidden="true" />
						{canManageWorkspaceOf(active)
							? 'Kelola workspace'
							: active.type === 'class_seat'
								? 'Anggota ruang kelas'
								: 'Anggota workspace'}
					</DropdownMenu.Item>
				{/if}
				{#if invitationCount > 0}
					<DropdownMenu.Item
						class={itemClass}
						onSelect={() => navigate(resolve('/workspace-invitations'))}
					>
						<EnvelopeSimple size={16} class="shrink-0" aria-hidden="true" />
						Undangan ({invitationCount})
					</DropdownMenu.Item>
				{/if}
				<DropdownMenu.Item class={itemClass} onSelect={() => (createOpen = true)}>
					<Plus size={16} class="shrink-0" aria-hidden="true" />
					Buat workspace tim
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	</DropdownMenu.Root>
{:else if !workspaces.isSettled}
	<div class="skeleton h-13 w-full" role="status" aria-label="Memuat workspace"></div>
{/if}

<CreateWorkspaceDialog bind:open={createOpen} />
