import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/errors';
import { errorFromEmailLinkFixture } from '$lib/testing/email-link-fixtures';
import {
	emailLinkFailure,
	isCompleteEmailLink,
	startsCampusVerification
} from './email-link-confirm';

const FIELDS = { expires: '1', hash: 'h', user: '7', signature: 's' };

describe('isCompleteEmailLink', () => {
	it('needs every field the API signs', () => {
		expect(isCompleteEmailLink(new URLSearchParams(FIELDS))).toBe(true);
		for (const name of Object.keys(FIELDS)) {
			expect(isCompleteEmailLink(new URLSearchParams({ ...FIELDS, [name]: '' })), name).toBe(false);
		}
		expect(isCompleteEmailLink(new URLSearchParams())).toBe(false);
	});
});

describe('startsCampusVerification', () => {
	it.each([
		['campus=1', true],
		['campus=0&campus=1', true],
		['campus=0', false],
		['campus=', false],
		['', false]
	])('reads "%s" as %s', (query, expected) => {
		expect(startsCampusVerification(new URLSearchParams(query))).toBe(expected);
	});
});

describe('emailLinkFailure', () => {
	it.each(['verify-invalid', 'change-invalid'])('asks for a new link after %s', (name) => {
		expect(emailLinkFailure(errorFromEmailLinkFixture(name))).toEqual({ kind: 'invalid' });
	});

	it('says when to try again after a rate limit', () => {
		expect(emailLinkFailure(errorFromEmailLinkFixture('rate-limited', 60))).toMatchObject({
			kind: 'retry',
			description: expect.stringContaining('60 detik')
		});
		expect(emailLinkFailure(errorFromEmailLinkFixture('rate-limited'))).toMatchObject({
			kind: 'retry',
			description: expect.stringContaining('Tunggu sebentar')
		});
	});

	it.each([
		['no connection', new NetworkError()],
		['a rate limit', errorFromEmailLinkFixture('rate-limited', 60)],
		['a server error', new ApiError('Server Error', 500)],
		['an API without the route', new ApiError('Not found', 404)],
		['an answer it cannot read', new Error('zod')]
	])('offers another try after %s, without claiming that nothing changed', (_name, error) => {
		const failure = emailLinkFailure(error);
		expect(failure.kind).toBe('retry');
		expect(JSON.stringify(failure)).not.toMatch(/(belum|tidak) ada yang berubah/i);
	});
});
