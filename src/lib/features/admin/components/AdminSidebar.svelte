<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { MediaQuery } from 'svelte/reactivity';
	import ChartLine from 'phosphor-svelte/lib/ChartLine';
	import Users from 'phosphor-svelte/lib/Users';
	import UsersThree from 'phosphor-svelte/lib/UsersThree';
	import Sliders from 'phosphor-svelte/lib/Sliders';
	import SquaresFour from 'phosphor-svelte/lib/SquaresFour';
	import WarningOctagon from 'phosphor-svelte/lib/WarningOctagon';
	import HardDrives from 'phosphor-svelte/lib/HardDrives';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import ClipboardText from 'phosphor-svelte/lib/ClipboardText';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import Globe from 'phosphor-svelte/lib/Globe';
	import X from 'phosphor-svelte/lib/X';
	import SakalaLogo from '$lib/components/brand/SakalaLogo.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { customDomainsEnabled } from '$lib/features/domains/presentation';
	import { AbuseReportIcon, CampusIcon, ClassroomIcon } from '$lib/components/icons';
	import { ABUSE_COPY, abuseReportsEnabled } from '../abuse';
	import { adminCampusEnabled } from '../campus';
	import { adminClassroomsVisible } from '../classrooms';
	import { createAdminClassroomsQuery } from '../queries';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import { cn } from '$lib/utils/cn';

	type Props = { isMobileOpen?: boolean; onCloseMobile?: () => void };
	let { isMobileOpen = false, onCloseMobile }: Props = $props();

	const currentUser = useCurrentUser();

	// Custom domains (ADR-024) appear only where the server turned them on.
	const limitsQuery = createPilotLimitsQuery();
	const customDomainsItem = {
		href: resolve('/admin/custom-domains'),
		match: ['/admin/custom-domains'],
		label: 'Custom domain',
		icon: Globe
	};

	// Abuse reports and appeals: right after Overview, because a phishing report cannot wait.
	const abuseItem = {
		href: resolve('/admin/abuse'),
		match: ['/admin/abuse'],
		label: ABUSE_COPY.title,
		icon: AbuseReportIcon
	};

	// Campus verification (ADR-025): one entry for its claims and its institution domains.
	const campusItem = {
		href: resolve('/admin/institution-verifications'),
		match: ['/admin/institution-verifications', '/admin/institution-domains'],
		label: 'Verifikasi kampus',
		icon: CampusIcon
	};

	// Classes (ADR-026): while Learn is on, or while classes remain after it was turned off, since the
	// admin tools stay on to tidy them up. With the flag off, one small read tells which.
	const learnOn = $derived(limitsQuery.data?.learn?.enabled === true);
	const remainingQuery = createAdminClassroomsQuery(
		() => ({ per_page: 1 }),
		() => limitsQuery.isSuccess && !learnOn
	);
	const classroomsItem = {
		href: resolve('/admin/classrooms'),
		match: ['/admin/classrooms'],
		label: 'Kelas',
		icon: ClassroomIcon
	};

	// Paths stay literal so `resolve` checks each one against the route tree.
	const baseNavigation = [
		{ href: resolve('/admin'), match: ['/admin'], label: 'Overview', icon: ChartLine, exact: true },
		{ href: resolve('/admin/users'), match: ['/admin/users'], label: 'Pengguna', icon: Users },
		{
			href: resolve('/admin/workspaces'),
			match: ['/admin/workspaces'],
			label: 'Workspace',
			icon: UsersThree
		},
		{
			href: resolve('/admin/limit-profiles'),
			match: ['/admin/limit-profiles'],
			label: 'Profil batas',
			icon: Sliders
		},
		{
			href: resolve('/admin/projects'),
			match: ['/admin/projects'],
			label: 'Proyek',
			icon: SquaresFour
		},
		{
			href: resolve('/admin/failures'),
			match: ['/admin/failures', '/admin/deployments'],
			label: 'Analisis kegagalan',
			icon: WarningOctagon
		},
		{
			href: resolve('/admin/agents'),
			match: ['/admin/agents'],
			label: 'Runtime node',
			icon: HardDrives
		},
		{
			href: resolve('/admin/feedback'),
			match: ['/admin/feedback'],
			label: 'Masukan',
			icon: ChatCircleText
		},
		{ href: resolve('/admin/audit'), match: ['/admin/audit'], label: 'Audit', icon: ClipboardText }
	];
	// Custom domains go right after Proyek, the domains' owners.
	// Right after Profil batas, which it grants.
	const afterProfiles =
		baseNavigation.findIndex((item) => item.match.includes('/admin/limit-profiles')) + 1;
	const navigation = $derived.by(() => {
		const items = withOptionalPages();
		return abuseReportsEnabled(limitsQuery.data) ? [items[0], abuseItem, ...items.slice(1)] : items;
	});

	function withOptionalPages() {
		const withCampus = adminCampusEnabled(limitsQuery.data)
			? [
					...baseNavigation.slice(0, afterProfiles),
					campusItem,
					...baseNavigation.slice(afterProfiles)
				]
			: baseNavigation;
		// Right after Workspace, the host teams the classes belong to.
		const withClassrooms = adminClassroomsVisible(limitsQuery.data, remainingQuery.data?.meta.total)
			? (() => {
					const at = withCampus.findIndex((item) => item.match.includes('/admin/workspaces')) + 1;
					return [...withCampus.slice(0, at), classroomsItem, ...withCampus.slice(at)];
				})()
			: withCampus;
		if (!customDomainsEnabled(limitsQuery.data)) return withClassrooms;
		const index = withClassrooms.findIndex((item) => item.match.includes('/admin/projects')) + 1;
		return [...withClassrooms.slice(0, index), customDomainsItem, ...withClassrooms.slice(index)];
	}

	function isActive(item: (typeof baseNavigation)[number]): boolean {
		const path = page.url.pathname;
		return item.match.some((prefix) =>
			item.exact ? path === prefix : path === prefix || path.startsWith(`${prefix}/`)
		);
	}

	const isDesktop = new MediaQuery('min-width: 1024px', false);
	$effect(() => {
		if (isDesktop.current && isMobileOpen) onCloseMobile?.();
	});

	function handleDrawerCloseFocus(event: Event) {
		event.preventDefault();
		document.getElementById('admin-nav-toggle')?.focus();
	}
</script>

{#snippet links(onNavigate?: () => void)}
	<ul class="flex flex-col gap-1">
		{#each navigation as item (item.href)}
			{@const Icon = item.icon}
			<li>
				<a
					href={item.href}
					onclick={onNavigate}
					aria-current={isActive(item) ? 'page' : undefined}
					class={cn(
						'flex h-11 w-full items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors',
						isActive(item)
							? 'bg-primary-50 font-semibold text-primary-dark'
							: 'text-muted hover:bg-background-soft hover:text-foreground'
					)}
				>
					<Icon size={20} class="shrink-0" aria-hidden="true" />
					<span>{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet footer()}
	<div class="flex flex-col gap-3 border-t border-border pt-4">
		<div class="flex min-w-0 items-center justify-between gap-2 px-3">
			<span class="truncate text-sm font-semibold text-foreground">
				{currentUser.data?.name ?? ''}
			</span>
			<span class="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-dark">
				Admin
			</span>
		</div>
		<a
			href={resolve('/projects')}
			class="flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium text-foreground hover:bg-background-soft"
		>
			<ArrowLeft size={18} aria-hidden="true" />
			Kembali ke Console
		</a>
	</div>
{/snippet}

<aside
	class="relative hidden h-full w-64 shrink-0 flex-col rounded-card border border-border bg-surface p-3 lg:flex"
>
	<div class="mt-3 mb-6 px-2">
		<SakalaLogo class="h-10" />
		<p class="mt-2 text-xs font-semibold tracking-wide text-muted uppercase">Area admin</p>
	</div>
	<nav class="flex-1 overflow-y-auto" aria-label="Navigasi admin">
		{@render links()}
	</nav>
	{@render footer()}
</aside>

<DialogPrimitive.Root
	bind:open={
		() => isMobileOpen,
		(next) => {
			if (!next) onCloseMobile?.();
		}
	}
>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="fixed inset-0 z-50 bg-scrim/40 lg:hidden" />
		<DialogPrimitive.Content
			onCloseAutoFocus={handleDrawerCloseFocus}
			class="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[calc(100vw-2rem)] flex-col rounded-r-overlay border border-border bg-surface p-4 shadow-overlay lg:hidden"
		>
			<DialogPrimitive.Title class="sr-only">Navigasi admin</DialogPrimitive.Title>
			<DialogPrimitive.Close
				aria-label="Tutup menu"
				class="absolute top-3 right-3 flex size-11 cursor-pointer items-center justify-center rounded-control text-foreground hover:bg-background-soft"
			>
				<X size={20} aria-hidden="true" />
			</DialogPrimitive.Close>
			<div class="mt-1 mb-6 px-2">
				<SakalaLogo class="h-10" />
				<p class="mt-2 text-xs font-semibold tracking-wide text-muted uppercase">Area admin</p>
			</div>
			<nav class="min-h-0 flex-1 overflow-y-auto" aria-label="Navigasi admin mobile">
				{@render links(onCloseMobile)}
			</nav>
			{@render footer()}
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
