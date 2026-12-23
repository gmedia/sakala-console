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

const FIRST = '2026-12-23T03:00:00+00:00';
const SECOND = '2026-12-23T04:00:00+00:00';
const on = (generatedAt: string | null) => ({
	enabled: true,
	recovery_codes_generated_at: generatedAt
});
const fail = (error: unknown, generatedAt: string | null = FIRST) =>
	expectCodes({ userId: 7, generatedAt }, () => Promise.reject(error)).catch(() => undefined);

beforeEach(() => stored.clear());

describe('recovery codes that were asked for', () => {
	it('stay unseen until they are on screen, and no code is stored', async () => {
		await expectCodes({ userId: 7, generatedAt: null }, async () => ['AAAAA-AAAAA']);
		expect(hasUnseenCodes(7, on(FIRST))).toBe(true);
		expect(JSON.stringify([...stored.values()])).not.toContain('AAAAA');
		noteCodesSeen();
		expect(hasUnseenCodes(7, on(FIRST))).toBe(false);
	});

	it.each([
		['a lost answer', new NetworkError()],
		['a server error', apiErrorFromResponse(502)]
	])('are remembered after %s, for this account only', async (_, error) => {
		await fail(error);
		expect(hasUnseenCodes(7, on(SECOND))).toBe(true);
		expect(hasUnseenCodes(8, on(SECOND))).toBe(false);
		expect(hasUnseenCodes(undefined, on(SECOND))).toBe(false);
		expect(hasUnseenCodes(7, undefined)).toBe(false);
		expect(hasUnseenCodes(7, { ...on(null), enabled: false })).toBe(false);
	});

	it('do not exist when the lost request never arrived, also after a retry on an ended session', async () => {
		await fail(new NetworkError());
		await fail(apiErrorFromResponse(401));
		expect(hasUnseenCodes(7, on(FIRST))).toBe(false);
	});

	it('are still unseen when the lost request did arrive and the retry found an ended session', async () => {
		await fail(new NetworkError());
		// The status was read again in between, so the retry knows the new set already.
		await fail(apiErrorFromResponse(401), SECOND);
		expect(hasUnseenCodes(7, on(SECOND))).toBe(true);
	});

	it.each([
		['a wrong code', errorFromTwoFactorFixture('code-invalid')],
		['an ended session', apiErrorFromResponse(401)]
	])('were not made after %s', async (_, error) => {
		await fail(error);
		expect(stored.size).toBe(0);
	});

	it('survive a storage value this version did not write', async () => {
		stored.set('sakala_recovery_codes_unseen', '7');
		expect(hasUnseenCodes(7, on(FIRST))).toBe(false);
		await fail(new NetworkError());
		expect(hasUnseenCodes(7, on(SECOND))).toBe(true);
	});
});
