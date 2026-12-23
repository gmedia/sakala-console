import { describe, expect, it } from 'vitest';
import { usageLimitsFixture } from '$lib/testing/usage-fixtures';
import { periodStart, readUsagePeriod, usageAvailable, usagePeriods } from './periods';

describe('usage periods', () => {
	it('offers only what the server answers', () => {
		const metering = { enabled: true, retention_months: 13, max_period_days: 92 };
		expect(usagePeriods(metering)).toEqual([7, 30, 90]);
		expect(usagePeriods({ ...metering, max_period_days: 31 })).toEqual([7, 30]);
		expect(usagePeriods({ ...metering, retention_months: 1 })).toEqual([7]);
	});

	it('starts at a WIB day, also when it is still yesterday in UTC', () => {
		// 3 February 2027, 00.30 WIB.
		const now = new Date('2027-02-02T17:30:00Z');
		expect(periodStart(7, now)).toBe('2027-01-28');
		expect(periodStart(90, now)).toBe('2026-11-06');
		expect(periodStart(30, now)).toBeUndefined();
	});

	it('reads the address, and falls back to 30 days', () => {
		expect(readUsagePeriod(new URLSearchParams('periode=7'))).toBe(7);
		expect(readUsagePeriod(new URLSearchParams('periode=400'))).toBe(30);
		expect(readUsagePeriod(new URLSearchParams())).toBe(30);
	});

	it('is available with metering off, but not from an API without it', () => {
		expect(usageAvailable(usageLimitsFixture('pilot-limits-off'))).toBe(true);
		expect(usageAvailable({})).toBe(false);
		expect(usageAvailable(undefined)).toBe(false);
	});
});
