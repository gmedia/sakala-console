import { describe, expect, it, vi } from 'vitest';
import { afterChallengePath, challengePath, loginAgainPath, toPendingChallenge } from './challenge';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

describe('where a login goes', () => {
	it('keeps a deep link on the way to the code and back', () => {
		expect(challengePath('/projects/1?tab=a&b=c')).toBe(
			'/login/verifikasi?returnTo=%2Fprojects%2F1%3Ftab%3Da%26b%3Dc'
		);
		expect(loginAgainPath('/projects/1')).toBe('/login?returnTo=%2Fprojects%2F1');
		expect(challengePath(null)).toBe('/login/verifikasi');
	});

	it.each(['https://jahat.example', '//jahat.example', '/\\jahat.example', 'javascript:alert(1)'])(
		'never leaves the Console for %s',
		(target) => {
			expect(challengePath(target)).toBe('/login/verifikasi');
			expect(loginAgainPath(target)).toBe('/login');
			expect(afterChallengePath('password', target)).toBe('/projects');
		}
	);

	it('opens the wanted page after a password, and the provider page after a provider', () => {
		expect(afterChallengePath('password', '/databases')).toBe('/databases');
		expect(afterChallengePath('password', null)).toBe('/projects');
		expect(afterChallengePath('github', '/databases')).toBe('/auth/github/callback');
		expect(afterChallengePath('google', null)).toBe('/dashboard');
	});
});

it('ends the login on this clock, not by a server date', () => {
	const challenge = { code: 'TWO_FACTOR_REQUIRED', methods: ['totp'], via: 'x', expires_in: 300 };
	expect(toPendingChallenge({ ...challenge, code: 'TWO_FACTOR_REQUIRED' }, 1_000).expiresAt).toBe(
		301_000
	);
});
