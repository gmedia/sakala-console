import { resolve } from '$app/paths';
import type { NavigationTarget } from '$lib/components/leave-guard/leave-guard';

/**
 * The tabs of the account settings page, in the order of its sub-navigation. Everything about the
 * account lives on this one page; `/profile` sends people to the Profil tab. Kampus (ADR-025)
 * shows only where the server offers campus verification, and Token API (api #130) only where it
 * offers personal access tokens. sakala-api links to `?tab=api-tokens` from the token email.
 */
export const SETTINGS_TABS = [
	{ id: 'profile', label: 'Profil' },
	{ id: 'account', label: 'Akun dan keamanan' },
	{ id: 'campus', label: 'Kampus' },
	{ id: 'notifications', label: 'Notifikasi' },
	{ id: 'api-tokens', label: 'Token API' }
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

/** The first tab, which `/settings` without a `tab` opens. */
export const DEFAULT_SETTINGS_TAB: SettingsTab = SETTINGS_TABS[0].id;

/** Tabs that exist only when the server turns their feature on. */
export type SettingsFeatures = { campus: boolean; apiTokens: boolean };

const NO_FEATURES: SettingsFeatures = { campus: false, apiTokens: false };

/** The tabs this server offers, in order. */
export function visibleSettingsTabs(features: SettingsFeatures) {
	return SETTINGS_TABS.filter(
		(tab) =>
			(tab.id !== 'campus' || features.campus) && (tab.id !== 'api-tokens' || features.apiTokens)
	);
}

/** Tabs that wait for `pilot-limits` before they can be opened from a link. */
export function isFeatureTab(value: string | null | undefined): boolean {
	return value === 'campus' || value === 'api-tokens';
}

/**
 * The tab named in `?tab=`, or the default for a missing or unknown one, and for one this server
 * does not offer.
 */
export function settingsTabFrom(
	value: string | null | undefined,
	features: SettingsFeatures = NO_FEATURES
): SettingsTab {
	return visibleSettingsTabs(features).find((tab) => tab.id === value)?.id ?? DEFAULT_SETTINGS_TAB;
}

/** The address of one tab, for links from other pages and for `/profile`. */
export function settingsHref(tab: SettingsTab): string {
	return `${resolve('/settings')}?tab=${tab}`;
}

/** For `LeaveGuard`: the tabs share one path, so what a tab holds is lost on switching tabs too. */
export function staysOnSettingsTab(to: NavigationTarget, from: NavigationTarget): boolean {
	const tab = (target: NavigationTarget) =>
		target?.url.searchParams.get('tab') ?? DEFAULT_SETTINGS_TAB;
	return Boolean(to && from && to.url.pathname === from.url.pathname && tab(to) === tab(from));
}
