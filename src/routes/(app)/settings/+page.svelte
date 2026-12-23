<script lang="ts">
	import { pageTitle } from '$lib/utils/page-title';
	import { page } from '$app/state';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import { sectionNavLinkClass } from '$lib/components/layout/section-nav';
	import PanelHelp from '$lib/components/panel/PanelHelp.svelte';
	import ProfilePanel from '$lib/features/profile/components/ProfilePanel.svelte';
	import AccountSettingsTab from '$lib/features/settings/components/AccountSettingsTab.svelte';
	import DeleteAccountSection from '$lib/features/settings/components/DeleteAccountSection.svelte';
	import NotificationSettingsTab from '$lib/features/settings/components/NotificationSettingsTab.svelte';
	import { ACCOUNT_HELP_LINKS, ACCOUNT_PANEL_COPY } from '$lib/features/settings/panel';
	import {
		isFeatureTab,
		settingsHref,
		settingsTabFrom,
		visibleSettingsTabs
	} from '$lib/features/settings/tabs';
	import ApiTokensTab from '$lib/features/api-tokens/components/ApiTokensTab.svelte';
	import RevokeAllApiTokensSection from '$lib/features/api-tokens/components/RevokeAllApiTokensSection.svelte';
	import { ADMIN_RETURN_PARAM, adminReturnPath } from '$lib/features/two-factor/admin-return';
	import { apiTokensEnabled } from '$lib/features/api-tokens/presentation';
	import CampusSettingsTab from '$lib/features/campus/components/CampusSettingsTab.svelte';
	import CampusReleaseSection from '$lib/features/campus/components/CampusReleaseSection.svelte';
	import { campusVerificationEnabled } from '$lib/features/campus/presentation';
	import { createCampusVerificationQuery } from '$lib/features/campus/queries';
	import { CAMPUS_STATUS } from '$lib/api/resources/institution-verification';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';

	// Kampus (ADR-025) and Token API (api #130) exist only where the server turned them on.
	const limits = createPilotLimitsQuery();
	const features = $derived({
		campus: campusVerificationEnabled(limits.data),
		apiTokens: apiTokensEnabled(limits.data)
	});
	const tabs = $derived(visibleSettingsTabs(features));
	const requestedTab = $derived(page.url.searchParams.get('tab'));
	const activeTab = $derived(settingsTabFrom(requestedTab, features));
	// A link to Kampus or Token API waits for the server's answer instead of flashing Profil first.
	const waitingForTab = $derived(isFeatureTab(requestedTab) && limits.isPending);

	const campus = createCampusVerificationQuery(() => activeTab === 'campus');
	// Releasing is offered only for a verified claim; in grace it would change nothing.
	const campusReleasable = $derived(
		activeTab === 'campus' && campus.data?.status === CAMPUS_STATUS.verified
	);
</script>

<svelte:head>
	<title>{pageTitle('Pengaturan')}</title>
</svelte:head>

{#snippet panel()}
	<PanelHelp links={ACCOUNT_HELP_LINKS} testid="account-help" />
{/snippet}

{#snippet danger()}
	<DeleteAccountSection />
{/snippet}

{#snippet campusDanger()}
	<CampusReleaseSection status={campus.data} />
{/snippet}

{#snippet apiTokensDanger()}
	<RevokeAllApiTokensSection />
{/snippet}

<div class="flex flex-col gap-4">
	<!-- Links, so a tab can be bookmarked or opened from elsewhere (`/profile` opens Profil). Each
	     switch is its own history entry, so Back returns to the tab before instead of leaving. -->
	<nav aria-label={ACCOUNT_PANEL_COPY.nav} data-testid="account-settings-sections">
		<ul class="flex flex-wrap gap-1">
			{#each tabs as tab (tab.id)}
				<li>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, plus a query -->
					<a
						href={settingsHref(tab.id)}
						aria-current={!waitingForTab && activeTab === tab.id ? 'page' : undefined}
						data-sveltekit-noscroll
						data-sveltekit-keepfocus
						class={sectionNavLinkClass(!waitingForTab && activeTab === tab.id)}
					>
						{tab.label}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
	</nav>

	<!-- The form template: the tab's cards left, the account's documents right, deleting the
	     account last on the tab it belongs to. -->
	<FormPageLayout
		panelLabel={ACCOUNT_PANEL_COPY.label}
		{panel}
		after={activeTab === 'account'
			? danger
			: campusReleasable
				? campusDanger
				: activeTab === 'api-tokens'
					? apiTokensDanger
					: undefined}
	>
		{#if waitingForTab}
			<div class="skeleton h-40 w-full rounded-card" role="status" aria-label="Memuat"></div>
		{:else if activeTab === 'profile'}
			<ProfilePanel />
		{:else if activeTab === 'account'}
			<AccountSettingsTab
				adminReturn={adminReturnPath(page.url.searchParams.get(ADMIN_RETURN_PARAM))}
			/>
		{:else if activeTab === 'campus'}
			<CampusSettingsTab />
		{:else if activeTab === 'api-tokens'}
			<ApiTokensTab />
		{:else}
			<NotificationSettingsTab />
		{/if}
	</FormPageLayout>
</div>
