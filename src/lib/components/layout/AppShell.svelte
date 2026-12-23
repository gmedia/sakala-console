<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sidebar from './Sidebar.svelte';
	import Header from './Header.svelte';
	import { useWorkspaceClosure } from '$lib/features/workspaces/closure.svelte';
	import WorkspaceClosedPage from '$lib/features/workspaces/components/WorkspaceClosedPage.svelte';
	import { TEAM_TWO_FACTOR_COPY } from '$lib/features/workspaces/two-factor-copy';

	type Props = {
		children: Snippet;
	};

	let { children }: Props = $props();

	let isMobileOpen = $state(false);

	// Only the page gives way: the sidebar stays, so the switcher still leads to another workspace.
	const closure = useWorkspaceClosure();
</script>

<div class="flex h-dvh overflow-hidden bg-background lg:p-6">
	<Sidebar
		closed={closure.closed !== null}
		{isMobileOpen}
		onCloseMobile={() => (isMobileOpen = false)}
	/>

	<div class="flex min-w-0 flex-1 flex-col overflow-hidden">
		<!-- `relative` makes <main> the containing block of absolutely positioned content, such as
		     `sr-only` labels. Without it they are placed against the viewport, so one far down a long
		     page makes the document scroll too: a second scrollbar, and the shell slides up. -->
		<main class="relative flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:py-0 lg:pr-0 lg:pl-6">
			<Header
				closed={closure.closed !== null}
				onToggleMobile={() => (isMobileOpen = !isMobileOpen)}
			/>
			<div id="main-content" tabindex="-1" class="mx-auto w-full max-w-page outline-none">
				{#if closure.closed}
					<WorkspaceClosedPage workspace={closure.closed} onCheck={closure.check} />
				{:else if closure.isPending}
					<div
						class="skeleton h-40 w-full"
						role="status"
						aria-label={TEAM_TWO_FACTOR_COPY.closedLoading}
					></div>
				{:else}
					{@render children()}
				{/if}
			</div>
		</main>
	</div>
</div>
