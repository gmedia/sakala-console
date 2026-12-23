import { describe, expect, it, vi } from 'vitest';
import { ENROLMENT_RETURN_PARAM, enrolmentHref, enrolmentReturnPath } from './enrolment-return';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

describe('the page to come back to', () => {
	it.each([
		'/admin',
		'/admin/users?role=admin&page=2',
		'/projects',
		'/projects/019a/logs?q=error#L120',
		'/databases/019a?workspace=019b',
		'/kelas/019a/peserta',
		'/workspaces/019a/usage'
	])('survives the way through the account settings: %s', (path) => {
		const url = new URL(enrolmentHref(path), 'http://app.test');
		expect(url.pathname).toBe('/settings');
		expect(url.searchParams.get('tab')).toBe('account');
		expect(enrolmentReturnPath(url.searchParams.get(ENROLMENT_RETURN_PARAM), true)).toBe(path);
	});

	it('has no part that would read as a route parameter', () => {
		expect(enrolmentReturnPath('/admin/[x]?search=[y]', true)).toBe(
			'/admin/%5Bx%5D?search=%5By%5D'
		);
	});

	it('is an admin page only for an admin', () => {
		expect(enrolmentReturnPath('/admin/users', false)).toBeNull();
		expect(enrolmentReturnPath('/projects/019a', false)).toBe('/projects/019a');
	});

	it.each([
		null,
		'',
		'https://evil.test/admin',
		'//evil.test/projects',
		'/\\evil.test/projects',
		'javascript:alert(1)',
		'/administrator',
		'/projectsx',
		'/settings?tab=account',
		'/admin/../login?error=x',
		'/projects/../login?error=x',
		'/%zz'
	])('is nothing but a page that waits for it: %s', (value) => {
		expect(enrolmentReturnPath(value, true)).toBeNull();
	});
});
