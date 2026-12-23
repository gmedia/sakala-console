import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError, apiErrorFromResponse } from '$lib/api/errors';
import { errorFromTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import { expectCodes, hasUnseenCodes, noteCodesSeen } from './unseen-codes';

const stored = new Map<string, string>();
vi.stubGlobal('sessionStorage', {
	getItem: (key: string) => stored.get(key) ?? null,
	setItem: (key: string, value: string) => void stored.set(key, value),
	removeItem: (key: string) => void stored.delete(key)
});

beforeEach(() => stored.clear());
const fail = (error: unknown) => expectCodes(7, () => Promise.reject(error)).catch(() => undefined);

describe('recovery codes that were asked for', () => {
	it('stay unseen until they are on screen, and no code is stored', async () => {
		await expectCodes(7, async () => ['AAAAA-AAAAA']);
		expect(hasUnseenCodes(7)).toBe(true);
		expect([...stored.values()]).toEqual(['7']);
		noteCodesSeen();
		expect(hasUnseenCodes(7)).toBe(false);
	});

	it.each([
		['a lost answer', new NetworkError()],
		['a server error', apiErrorFromResponse(502)],
		['an ended session', apiErrorFromResponse(401)]
	])('are remembered after %s, for this account only', async (_, error) => {
		await fail(error);
		expect(hasUnseenCodes(7)).toBe(true);
		expect(hasUnseenCodes(8)).toBe(false);
		expect(hasUnseenCodes(undefined)).toBe(false);
	});

	it('are forgotten after a plain refusal, unless an earlier answer was lost', async () => {
		await fail(errorFromTwoFactorFixture('code-invalid'));
		expect(hasUnseenCodes(7)).toBe(false);
		await fail(new NetworkError());
		await fail(errorFromTwoFactorFixture('enrol-already-enabled'));
		expect(hasUnseenCodes(7)).toBe(true);
	});
});
