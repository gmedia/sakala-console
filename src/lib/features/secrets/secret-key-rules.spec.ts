import { describe, expect, it } from 'vitest';
import { isSecretKeyName, SECRET_KEY_EXAMPLES, secretKeyWords } from './secret-key-rules';

describe('secret key rules shared with sakala-api', () => {
	it('has examples on both sides', () => {
		expect(SECRET_KEY_EXAMPLES.secret.length).toBeGreaterThan(0);
		expect(SECRET_KEY_EXAMPLES.not_secret.length).toBeGreaterThan(0);
	});

	it.each(SECRET_KEY_EXAMPLES.secret)('%s is secret', (name) => {
		expect(isSecretKeyName(name)).toBe(true);
	});

	it.each(SECRET_KEY_EXAMPLES.not_secret)('%s is not secret', (name) => {
		expect(isSecretKeyName(name)).toBe(false);
	});

	it.each([
		['dbPassword', ['DB', 'PASSWORD']],
		['APIKey', ['API', 'KEY']],
		['x-api-key', ['X', 'API', 'KEY']],
		['services.github.token', ['SERVICES', 'GITHUB', 'TOKEN']]
	])('splits %s into words the same way as the API', (name, words) => {
		expect(secretKeyWords(name)).toEqual(words);
	});
});
