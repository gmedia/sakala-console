import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getEmailLinkFixture } from '$lib/testing/email-link-fixtures';
import { ensureCsrfCookie } from '../csrf';
import { confirmEmailChange, confirmEmailVerification } from './email-links';

vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));
vi.mock('../csrf', () => ({ ensureCsrfCookie: vi.fn(), readXsrfToken: () => 'token-from-cookie' }));

// Unsorted, with escapes of both cases: a rebuilt query would differ and break the signature.
const SEARCH = '?campus=1&expires=1798433894&hash=a%2fb%2Fc&user=2&signature=x+y%20z%3D';
const fetchMock = vi.fn();

function answer(name: string) {
	const { status, body } = getEmailLinkFixture(name);
	fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('confirming an email link', () => {
	it.each([
		['verify', () => confirmEmailVerification(SEARCH)],
		['change', () => confirmEmailChange(SEARCH)]
	] as const)('%s posts the query byte for byte and nothing else', async (path, send) => {
		answer(path);
		await send();

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(String(url)).toBe(`http://api.test/api/v1/public/email/${path}${SEARCH}`);
		expect(init).toMatchObject({
			method: 'POST',
			credentials: 'omit',
			referrerPolicy: 'no-referrer'
		});
		expect(init.body).toBeUndefined();
		expect([...(init.headers as Headers).keys()]).toEqual(['accept']);
		expect(ensureCsrfCookie).not.toHaveBeenCalled();
	});

	it.each([
		['verify', null],
		['verify-campus-verified', 'verified'],
		['verify-campus-refused', 'refused']
	] as const)('reads the campus part of %s as %s', async (name, campus) => {
		answer(name);
		await expect(confirmEmailVerification(SEARCH)).resolves.toBe(campus);
	});

	it('rejects a refused link with the API code', async () => {
		answer('verify-invalid');
		await expect(confirmEmailVerification(SEARCH)).rejects.toMatchObject({
			status: 422,
			code: 'EMAIL_LINK_INVALID'
		});
	});
});
