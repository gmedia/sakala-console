import { describe, expect, it, vi } from 'vitest';
import { ADMIN_RETURN_PARAM, adminEnrolmentHref, adminReturnPath } from './admin-return';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

describe('the admin page to come back to', () => {
	it.each(['/admin', '/admin/users?role=admin&page=2', '/admin/users/3'])(
		'survives the way through the account settings: %s',
		(path) => {
			const url = new URL(adminEnrolmentHref(path), 'http://app.test');
			expect(url.pathname).toBe('/settings');
			expect(url.searchParams.get('tab')).toBe('account');
			expect(adminReturnPath(url.searchParams.get(ADMIN_RETURN_PARAM))).toBe(path);
		}
	);

	it('has no part that would read as a route parameter', () => {
		expect(adminReturnPath('/admin/[x]?search=[y]')).toBe('/admin/%5Bx%5D?search=%5By%5D');
	});

	it.each([
		null,
		'',
		'https://evil.test/admin',
		'//evil.test/admin',
		'/\\evil.test/admin',
		'javascript:alert(1)',
		'/administrator',
		'/projects',
		'/admin/../login?error=x',
		'/%zz'
	])('is nothing but an admin page: %s', (value) => {
		expect(adminReturnPath(value)).toBeNull();
	});
});
