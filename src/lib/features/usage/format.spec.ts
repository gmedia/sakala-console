import { describe, expect, it } from 'vitest';
import {
	DURATION_AXIS_STEPS,
	formatAxisDuration,
	formatDay,
	formatDays,
	formatLongDay,
	formatUsageTime
} from './format';

describe('formatUsageTime', () => {
	it.each([
		[0, '0 menit'],
		[35, '35 detik'],
		[60, '1 menit'],
		[187, '3 menit 7 detik'],
		[599, '9 menit 59 detik'],
		[984, '16 menit'],
		[3_569, '59 menit'],
		// Rounded up to the hour, never "60 menit".
		[3_599, '1 jam'],
		[3_600, '1 jam'],
		[1_438 * 60, '23 jam 58 menit'],
		[86_400, '24 jam'],
		[99 * 3_600 + 3_599, '100 jam'],
		[61_480 * 60, '1.025 jam']
	])('writes %i seconds as %s', (seconds, text) => {
		expect(formatUsageTime(seconds)).toBe(text);
	});
});

describe('the time axis', () => {
	it('ticks only at values its short labels can name exactly', () => {
		for (const step of DURATION_AXIS_STEPS) {
			for (const times of [1, 2, 3]) {
				expect(formatAxisDuration(step * times)).toMatch(/^[\d.]+(,\d+)? (dtk|mnt|jam)$/);
			}
		}
		expect(formatAxisDuration(0)).toBe('0');
		expect(formatAxisDuration(86_400)).toBe('24 jam');
		expect(formatAxisDuration(600)).toBe('10 mnt');
	});

	it('has its steps in order, as uPlot expects', () => {
		expect([...DURATION_AXIS_STEPS].sort((a, b) => a - b)).toEqual(DURATION_AXIS_STEPS);
	});
});

describe('days', () => {
	it('are written as the WIB date they are, whatever the time zone here', () => {
		expect(formatDay('2027-01-09')).toBe('9 Jan');
		expect(formatLongDay('2027-01-09')).toBe('Sabtu, 9 Januari 2027');
	});

	it.each([
		[['2027-01-09'], '9 Jan'],
		[['2027-01-25', '2027-01-09'], '9 Jan dan 25 Jan'],
		[['2027-01-17', '2027-01-18'], '17–18 Jan'],
		[['2027-01-31', '2027-02-01'], '31 Jan–1 Feb'],
		[['2027-01-01', '2027-01-03', '2027-01-05', '2027-01-07', '2027-01-09'], '5 hari']
	])('%j read as %s', (days, text) => {
		expect(formatDays(days)).toBe(text);
	});
});
