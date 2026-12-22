import { describe, expect, it, vi } from 'vitest';
import {
	DEFAULT_SETTINGS_TAB,
	isFeatureTab,
	settingsHref,
	settingsTabFrom,
	visibleSettingsTabs
} from './tabs';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

describe('settings tabs', () => {
	it('opens Profil when no tab, or an unknown one, is asked for', () => {
		expect(DEFAULT_SETTINGS_TAB).toBe('profile');
		expect(settingsTabFrom(null)).toBe('profile');
		expect(settingsTabFrom('keamanan')).toBe('profile');
	});

	it('keeps a known tab', () => {
		expect(settingsTabFrom('account')).toBe('account');
		expect(settingsTabFrom('notifications')).toBe('notifications');
	});

	it('offers Kampus only where the server has campus verification on', () => {
		expect(visibleSettingsTabs({ campus: false, apiTokens: false }).map((tab) => tab.id)).toEqual([
			'profile',
			'account',
			'notifications'
		]);
		expect(visibleSettingsTabs({ campus: true, apiTokens: false }).map((tab) => tab.id)).toEqual([
			'profile',
			'account',
			'campus',
			'notifications'
		]);
		expect(settingsTabFrom('campus')).toBe('profile');
		expect(settingsTabFrom('campus', { campus: true, apiTokens: false })).toBe('campus');
	});

	it('offers Token API only where the server has tokens on, at the end', () => {
		expect(visibleSettingsTabs({ campus: false, apiTokens: true }).map((tab) => tab.id)).toEqual([
			'profile',
			'account',
			'notifications',
			'api-tokens'
		]);
		// The flag off: the link from sakala-api's email opens Profil, not an empty tab.
		expect(settingsTabFrom('api-tokens')).toBe('profile');
		expect(settingsTabFrom('api-tokens', { campus: false, apiTokens: true })).toBe('api-tokens');
		expect(isFeatureTab('api-tokens')).toBe(true);
		expect(isFeatureTab('campus')).toBe(true);
		expect(isFeatureTab('account')).toBe(false);
	});

	it('links to a tab by its query parameter', () => {
		expect(settingsHref('account')).toBe('/settings?tab=account');
		expect(settingsHref('campus')).toBe('/settings?tab=campus');
		expect(settingsHref('api-tokens')).toBe('/settings?tab=api-tokens');
	});
});
