import { describe, expect, it } from 'vitest';
import { apiErrorFromResponse } from '$lib/api/errors';
import { parseApiTokenList } from '$lib/api/resources/api-tokens';
import { parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { errorFromTwoFactorFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import limitRefusal from '../../../../tests/fixtures/api-tokens/create-limit-exceeded.json';
import scopeRefusal from '../../../../tests/fixtures/api-tokens/create-scope-not-allowed.json';
import validation from '../../../../tests/fixtures/api-tokens/create-validation.json';
import listDemoted from '../../../../tests/fixtures/api-tokens/list-demoted.json';
import limitsOff from '../../../../tests/fixtures/api-tokens/pilot-limits-off.json';
import limitsOn from '../../../../tests/fixtures/api-tokens/pilot-limits-on.json';
import {
	allowedSelection,
	canRegenerate,
	apiTokenSettings,
	apiTokensEnabled,
	createErrorView,
	disabledScopes,
	expiryBadge,
	expiryState,
	inactiveNote,
	isPaused,
	lastUsedText,
	matchingPreset,
	nameProblem,
	tokenBadge,
	tokenWorkspaceName
} from './presentation';

const limits = parsePilotLimitsResponse(limitsOn.body);
const settings = apiTokenSettings(limits)!;
const tokens = parseApiTokenList(listDemoted.body).data;
const NOW = Date.parse('2026-12-12T03:00:00Z');

function refusal(fixture: { status: number; body: Record<string, unknown> }) {
	const { message, code, errors, ...details } = fixture.body;
	return apiErrorFromResponse(fixture.status, {
		apiMessage: message,
		code,
		errors: errors as Record<string, string[]> | undefined,
		details
	});
}

describe('api token rules', () => {
	it('follows the server flag', () => {
		expect(apiTokensEnabled(limits)).toBe(true);
		expect(apiTokensEnabled(parsePilotLimitsResponse(limitsOff.body))).toBe(false);
		expect(apiTokensEnabled(undefined)).toBe(false);
		expect(apiTokenSettings(parsePilotLimitsResponse(limitsOff.body))).toBeNull();
	});

	it('turns off the scopes a viewer cannot hold, with the design sentence', () => {
		expect(disabledScopes(settings, 'viewer')).toEqual({
			deploy: 'Peranmu di workspace ini pengamat, jadi izin ini tidak tersedia.',
			'variables:write': 'Peranmu di workspace ini pengamat, jadi izin ini tidak tersedia.'
		});
		expect(disabledScopes(settings, 'member')).toEqual({});
		expect(disabledScopes(settings, 'owner')).toEqual({});
	});

	it('keeps only allowed scopes after switching workspace, and matches the presets', () => {
		const viewer = disabledScopes(settings, 'viewer');
		expect(allowedSelection(['projects:read', 'deploy'], viewer)).toEqual(['projects:read']);
		expect(matchingPreset(settings, ['logs:read', 'projects:read'])).toBe('read_only');
		expect(matchingPreset(settings, ['projects:read', 'logs:read', 'deploy'])).toBe('ci_deploy');
		expect(matchingPreset(settings, ['deploy'])).toBeNull();
	});

	it('checks the name like the API', () => {
		expect(nameProblem('  ')).toBe('Isi nama token.');
		expect(nameProblem('a'.repeat(101))).toBe('Nama token paling banyak 100 karakter.');
		expect(nameProblem('ci\u0007')).toBe('Nama token tidak boleh berisi karakter kontrol.');
		expect(nameProblem(' github-actions ')).toBeNull();
	});

	it('says expired, ending soon, or active', () => {
		const [fresh, ci, old] = tokens;
		expect(expiryBadge(expiryState(old, NOW))).toEqual({ label: 'Sudah berakhir', tone: 'muted' });
		expect(expiryBadge(expiryState(ci, NOW))).toEqual({
			label: 'Berakhir 2 hari lagi',
			tone: 'warning'
		});
		expect(expiryBadge(expiryState(fresh, NOW))).toEqual({ label: 'Aktif', tone: 'success' });
	});

	it('says where a token was last used from, or that it never was', () => {
		const [fresh, ci] = tokens;
		expect(lastUsedText(fresh, NOW)).toBe('Belum pernah dipakai');
		expect(lastUsedText(ci, NOW)).toBe('2 jam yang lalu dari 203.0.113.7');
	});

	it('names the personal workspace Pribadi when the list knows its type', () => {
		const [fresh, ci] = tokens;
		const workspaces = [{ id: fresh.workspace!.id, name: 'Rani Putri', type: 'personal' as const }];
		expect(tokenWorkspaceName(fresh, workspaces)).toBe('Pribadi');
		expect(tokenWorkspaceName(ci, workspaces)).toBe('Tim Capstone');
		expect(tokenWorkspaceName({ workspace: null }, workspaces)).toBe('Tidak ada workspace');
	});

	it('notes scopes that no longer apply after a demotion, and all of them after leaving', () => {
		const [fresh, ci] = tokens;
		expect(inactiveNote(fresh)).toBeNull();
		expect(inactiveNote(ci)).toEqual({
			sentence: 'Sebagian izin tidak berlaku lagi karena peranmu berubah.',
			scopes: ['deploy']
		});
		expect(
			inactiveNote({
				...ci,
				workspace: { ...ci.workspace!, role: null },
				inactive_scopes: ci.scopes
			})?.sentence
		).toBe('Token ini tidak berlaku lagi karena kamu bukan anggota workspace ini.');
	});

	it('tells a role that lost every scope from a workspace that was left', () => {
		const [, ci] = tokens;
		const demoted = { ...ci, scopes: ['deploy' as const], inactive_scopes: ['deploy' as const] };
		expect(inactiveNote(demoted)?.sentence).toBe(
			'Semua izin token ini tidak berlaku lagi karena peranmu berubah.'
		);
		expect(tokenBadge(demoted, NOW)).toEqual({ label: 'Tidak berlaku', tone: 'muted' });
		expect(tokenBadge(ci, NOW).label).toBe('Berakhir 2 hari lagi');
	});

	it('places each refusal of creating a token', () => {
		expect(createErrorView(refusal(scopeRefusal))).toEqual({
			scopes:
				'Peranmu di workspace ini pengamat, jadi izin ini tidak tersedia: Deploy dan rollback.',
			refresh: 'workspaces'
		});
		expect(createErrorView(refusal(limitRefusal))).toEqual({
			form: 'Kamu sudah punya 2 token aktif. Cabut yang tidak dipakai dulu.',
			refresh: 'tokens'
		});
		expect(createErrorView(refusal(validation))).toMatchObject({
			name: 'Kolom nama wajib diisi.',
			scopes: 'Pilih paling tidak satu izin.'
		});
	});
});

describe('a token whose workspace waits for two-factor authentication', () => {
	const awaiting = parseApiTokenList(getTwoFactorFixture('team-api-tokens-awaiting').body).data;
	const paused = awaiting.find((token) => token.awaiting_two_factor)!;
	const other = awaiting.find((token) => !token.awaiting_two_factor)!;

	it('is paused, not active and not revoked, and cannot be regenerated', () => {
		const now = Date.parse('2026-12-23T03:00:00Z');
		expect(tokenBadge(paused, now)).toEqual({ label: 'Dijeda', tone: 'warning' });
		expect(isPaused(paused, now)).toBe(true);
		expect(canRegenerate(paused)).toBe(false);
		expect(isPaused(other, now)).toBe(false);
		expect(canRegenerate(other)).toBe(true);
	});

	it('says what ended it for good before what only pauses it', () => {
		expect(tokenBadge({ ...paused, expired: true }).label).toBe('Sudah berakhir');
		expect(tokenBadge({ ...paused, workspace: { ...paused.workspace!, role: null } }).label).toBe(
			'Tidak berlaku'
		);
	});

	it('names the workspace on its field when creating one is refused', () => {
		expect(createErrorView(errorFromTwoFactorFixture('team-api-token-create-refused'))).toEqual({
			workspace:
				'Tim Facility mewajibkan verifikasi dua langkah. Aktifkan dulu di Akun dan keamanan.',
			refresh: null
		});
	});
});
