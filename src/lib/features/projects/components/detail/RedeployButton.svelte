<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import ArrowsClockwise from 'phosphor-svelte/lib/ArrowsClockwise';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import Hammer from 'phosphor-svelte/lib/Hammer';
	import Power from 'phosphor-svelte/lib/Power';
	import { CommitIcon } from '$lib/components/icons';
	import Button from '$lib/components/ui/Button.svelte';
	import { DEPLOY_COMMIT_COPY } from '$lib/features/deployments/deploy-commit';
	import { buttonClasses } from '$lib/components/ui/button-classes';
	import { cn } from '$lib/utils/cn';
	import { REDEPLOY_COPY } from '../../presentation';
	import { RESTART_COPY } from '../../restart';
	import type { RedeployOptions } from '../../type';

	type Props = {
		onRedeploy: (options: RedeployOptions) => void;
		variant?: 'primary' | 'secondary';
		/** The button's words, for a state such as another deployment running. */
		label?: string;
		busy?: boolean;
		disabled?: boolean;
		/**
		 * The API refuses every deploy here (a class seat that closed): Redeploy and a full build are
		 * off, and Restart stays in the menu. The reason sits next to the button, outside it.
		 */
		deployClosed?: boolean;
		/** Only where there is a live image to reuse: without one, every redeploy builds. */
		offerForceBuild?: boolean;
		/**
		 * Restart in the same menu, for a project that runs or crash-loops. `pending` while a restart
		 * waits for its node. `unavailable` keeps the item but switches it off, with that sentence as
		 * its description: a static site served as files has no container to restart.
		 */
		restart?: { pending: boolean; onSelect: () => void; unavailable?: string } | null;
		/** "Pilih commit": opens the dialog that deploys one commit of the branch instead of its head. */
		onChooseCommit?: () => void;
		iconSize?: number;
		class?: string;
	};

	let {
		onRedeploy,
		variant = 'primary',
		label = REDEPLOY_COPY.action,
		busy = false,
		disabled = false,
		deployClosed = false,
		offerForceBuild: offerForceBuildProp = false,
		restart = null,
		onChooseCommit,
		iconSize = 18,
		class: className = ''
	}: Props = $props();

	const uid = $props.id();
	const ids = {
		reuseLabel: `${uid}-reuse-label`,
		reuseDescription: `${uid}-reuse-description`,
		forceLabel: `${uid}-force-label`,
		forceDescription: `${uid}-force-description`,
		commitLabel: `${uid}-commit-label`,
		commitDescription: `${uid}-commit-description`,
		restartLabel: `${uid}-restart-label`,
		restartDescription: `${uid}-restart-description`
	};

	// Every item but Restart makes a deployment, so none of them shows while deploys are closed.
	const offerForceBuild = $derived(offerForceBuildProp && !deployClosed);
	const chooseCommit = $derived(deployClosed ? undefined : onChooseCommit);
	const hasMenu = $derived(offerForceBuild || restart !== null || chooseCommit !== undefined);
	const hasDeployItems = $derived(offerForceBuild || chooseCommit !== undefined);
	const restartUnavailable = $derived(restart?.unavailable ?? null);
	const menuLabel = $derived(
		restart && !restartUnavailable ? REDEPLOY_COPY.menuLabelWithRestart : REDEPLOY_COPY.menuLabel
	);

	const itemClass =
		'flex cursor-pointer gap-3 rounded-control px-3 py-2.5 text-left outline-none data-highlighted:bg-background-soft';
</script>

<div class={cn('flex', className)}>
	<Button
		{variant}
		class={cn('min-w-0 flex-1', hasMenu && 'rounded-r-none')}
		onclick={() => onRedeploy({})}
		disabled={disabled || deployClosed}
		aria-busy={busy}
	>
		{#if busy}
			<CircleNotch
				size={iconSize}
				weight="bold"
				class="animate-spin motion-reduce:animate-none"
				aria-hidden="true"
			/>
		{:else}
			<ArrowsClockwise size={iconSize} weight="bold" aria-hidden="true" />
		{/if}
		{label}
	</Button>

	{#if hasMenu}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger
				{disabled}
				aria-label={menuLabel}
				title={menuLabel}
				data-testid="redeploy-menu-trigger"
				class={buttonClasses(
					variant,
					'icon',
					cn(
						'-ml-px rounded-l-none',
						variant === 'primary' ? 'border-l-white/40' : 'hover:border-l-border-strong'
					)
				)}
			>
				<CaretDown size={16} weight="bold" aria-hidden="true" />
			</DropdownMenu.Trigger>
			<DropdownMenu.Portal>
				<DropdownMenu.Content
					sideOffset={4}
					align="end"
					collisionPadding={8}
					class="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-overlay border border-border bg-surface p-1 shadow-overlay"
				>
					<!-- Named by the label alone; the description is read after it, as a description. -->
					{#if offerForceBuild}
						<DropdownMenu.Item
							class={itemClass}
							aria-labelledby={ids.reuseLabel}
							aria-describedby={ids.reuseDescription}
							onSelect={() => onRedeploy({})}
						>
							<ArrowsClockwise
								size={16}
								weight="bold"
								class="mt-0.5 shrink-0 text-foreground"
								aria-hidden="true"
							/>
							<span class="flex min-w-0 flex-col gap-0.5">
								<span id={ids.reuseLabel} class="text-sm font-semibold text-foreground"
									>{REDEPLOY_COPY.reuse.label}</span
								>
								<span id={ids.reuseDescription} class="text-xs text-muted"
									>{REDEPLOY_COPY.reuse.description}</span
								>
							</span>
						</DropdownMenu.Item>
						<DropdownMenu.Item
							class={itemClass}
							aria-labelledby={ids.forceLabel}
							aria-describedby={ids.forceDescription}
							onSelect={() => onRedeploy({ forceBuild: true })}
						>
							<Hammer
								size={16}
								weight="bold"
								class="mt-0.5 shrink-0 text-foreground"
								aria-hidden="true"
							/>
							<span class="flex min-w-0 flex-col gap-0.5">
								<span id={ids.forceLabel} class="text-sm font-semibold text-foreground"
									>{REDEPLOY_COPY.forceBuild.label}</span
								>
								<span id={ids.forceDescription} class="text-xs text-muted"
									>{REDEPLOY_COPY.forceBuild.description}</span
								>
							</span>
						</DropdownMenu.Item>
					{/if}
					{#if chooseCommit}
						<DropdownMenu.Item
							class={itemClass}
							aria-labelledby={ids.commitLabel}
							aria-describedby={ids.commitDescription}
							onSelect={chooseCommit}
							data-testid="choose-commit-menu-item"
						>
							<CommitIcon
								size={16}
								weight="bold"
								class="mt-0.5 shrink-0 text-foreground"
								aria-hidden="true"
							/>
							<span class="flex min-w-0 flex-col gap-0.5">
								<span id={ids.commitLabel} class="text-sm font-semibold text-foreground"
									>{DEPLOY_COMMIT_COPY.menuLabel}</span
								>
								<span id={ids.commitDescription} class="text-xs text-muted"
									>{DEPLOY_COMMIT_COPY.menuDescription}</span
								>
							</span>
						</DropdownMenu.Item>
					{/if}
					{#if restart}
						{#if hasDeployItems}
							<DropdownMenu.Separator class="my-1 h-px bg-border" />
						{/if}
						<DropdownMenu.Item
							class={cn(
								itemClass,
								'data-disabled:cursor-not-allowed',
								// The reason has to stay readable, so only a pending restart is dimmed.
								restartUnavailable === null && 'data-disabled:opacity-60'
							)}
							aria-labelledby={ids.restartLabel}
							aria-describedby={ids.restartDescription}
							disabled={restart.pending || restartUnavailable !== null}
							onSelect={restart.onSelect}
							data-testid="restart-menu-item"
						>
							<Power
								size={16}
								weight="bold"
								class="mt-0.5 shrink-0 text-foreground"
								aria-hidden="true"
							/>
							<span class="flex min-w-0 flex-col gap-0.5">
								<span id={ids.restartLabel} class="text-sm font-semibold text-foreground"
									>{restart.pending ? RESTART_COPY.pending : RESTART_COPY.action}</span
								>
								<span id={ids.restartDescription} class="text-xs text-muted"
									>{restartUnavailable ?? RESTART_COPY.description}</span
								>
							</span>
						</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Portal>
		</DropdownMenu.Root>
	{/if}
</div>
