import { describe, expect, it } from 'vitest';
import {
	isClassLinkToken,
	rememberClassLink,
	takeClassLink,
	type PendingStorage
} from './pending-invite';

function memory(): PendingStorage & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: (key) => void values.delete(key)
	};
}

const TOKEN = 'V5cOWTUeB5DrIunN2iO4h1_xRsgxf6jRteJMcpny-eE';

describe('the class link waiting for a sign-in', () => {
	it('is read once', () => {
		const storage = memory();
		rememberClassLink(TOKEN, storage);
		expect(takeClassLink(storage)).toBe(TOKEN);
		expect(takeClassLink(storage)).toBeNull();
		expect(storage.values.size).toBe(0);
	});

	it('keeps only what the API would take as a token', () => {
		const storage = memory();
		rememberClassLink('../projects', storage);
		expect(storage.values.size).toBe(0);
		storage.values.set('sakala.pending-class-link', 'https://evil.example');
		expect(takeClassLink(storage)).toBeNull();
		expect(isClassLinkToken(TOKEN)).toBe(true);
		expect(isClassLinkToken('x'.repeat(129))).toBe(false);
	});

	it('survives storage that refuses access', () => {
		const broken: PendingStorage = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			},
			removeItem: () => {
				throw new Error('denied');
			}
		};
		expect(() => rememberClassLink(TOKEN, broken)).not.toThrow();
		expect(takeClassLink(broken)).toBeNull();
	});
});
