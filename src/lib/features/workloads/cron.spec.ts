import { describe, expect, it } from 'vitest';
import {
	checkCronExpression,
	describeCron,
	nextCronRuns,
	normalizeCronExpression,
	shortestCronGapMinutes
} from './cron';

// The moment sakala-api's own schedule tests travel to.
const NOW = new Date('2026-11-24T10:07:30Z');
const WIB = 'Asia/Jakarta';

describe('checkCronExpression', () => {
	it('takes five standard fields and collapses spaces like the API', () => {
		expect(checkCronExpression('30  2 * * *')).toEqual({ valid: true, expression: '30 2 * * *' });
		expect(normalizeCronExpression('  */15  *   * * * ')).toBe('*/15 * * * *');
	});

	it.each([
		['', 'empty'],
		['   ', 'empty'],
		['@daily', 'macro'],
		['0 * * *', 'fields'],
		['0 0 * * * *', 'fields'],
		['61 * * * *', 'value'],
		['0 25 * * *', 'value'],
		['nonsense here a b c', 'value']
	])('refuses %j as %s', (expression, reason) => {
		expect(checkCronExpression(expression)).toEqual({ valid: false, reason });
	});
});

describe('nextCronRuns', () => {
	it('reads the expression in WIB and answers instants: 02.30 WIB is 19.30 UTC the day before', () => {
		expect(nextCronRuns('30 2 * * *', WIB, 2, NOW).map((date) => date.toISOString())).toEqual([
			'2026-11-24T19:30:00.000Z',
			'2026-11-25T19:30:00.000Z'
		]);
	});

	it('reads the same expression in UTC as UTC', () => {
		expect(nextCronRuns('30 2 * * *', 'UTC', 1, NOW)[0].toISOString()).toBe(
			'2026-11-25T02:30:00.000Z'
		);
	});

	it('combines day of month and day of week with OR, as Vixie cron and the API do', () => {
		// The 1st of the month or any Monday: from Tuesday 24 November, Monday 30 comes first.
		const [first, second] = nextCronRuns('0 9 1 * 1', WIB, 2, NOW);
		expect(first.toISOString()).toBe('2026-11-30T02:00:00.000Z');
		expect(second.toISOString()).toBe('2026-12-01T02:00:00.000Z');
	});

	it('answers nothing for an expression that never comes or does not parse', () => {
		expect(nextCronRuns('0 0 31 2 *', WIB, 3, NOW)).toEqual([]);
		expect(nextCronRuns('@daily', WIB, 3, NOW)).toEqual([]);
	});
});

describe('shortestCronGapMinutes', () => {
	it.each([
		['*/15 * * * *', 15],
		['*/5 * * * *', 5],
		['0,5 * * * *', 5],
		['17 * * * *', 60],
		['30 2 * * *', 24 * 60]
	])('measures %s as %i minutes', (expression, minutes) => {
		expect(shortestCronGapMinutes(expression, WIB, NOW)).toBe(minutes);
	});

	it('has no gap for an expression with fewer than two slots', () => {
		expect(shortestCronGapMinutes('0 0 31 2 *', WIB, NOW)).toBeNull();
	});
});

describe('describeCron', () => {
	it.each([
		// Every N minutes, when N divides the hour.
		['* * * * *', 'Setiap menit'],
		['*/1 * * * *', 'Setiap menit'],
		['*/15 * * * *', 'Setiap 15 menit'],
		// Every hour at minute M (the hourly preset), and every N hours when N divides the day.
		['3 * * * *', 'Setiap jam, pada menit ke-03'],
		['0 * * * *', 'Setiap jam, pada menit ke-00'],
		['45 */1 * * *', 'Setiap jam, pada menit ke-45'],
		['0 */2 * * *', 'Setiap 2 jam, pada menit ke-00'],
		// Every day at HH.MM (the daily preset).
		['3 2 * * *', 'Setiap hari pukul 02.03'],
		['30 14 * * *', 'Setiap hari pukul 14.30'],
		// Given days of the week (the weekly preset), ranges and lists, 0 and 7 both Sunday.
		['3 2 * * 1', 'Setiap Senin pukul 02.03'],
		['0 9 * * 1-5', 'Setiap Senin sampai Jumat pukul 09.00'],
		['0 22 * * 6,0', 'Setiap Sabtu dan Minggu pukul 22.00'],
		['0 7 * * 7', 'Setiap Minggu pukul 07.00'],
		['0 8 * * 1,3,5', 'Setiap Senin, Rabu, dan Jumat pukul 08.00'],
		// Given dates of the month.
		['0 8 1 * *', 'Setiap bulan tanggal 1 pukul 08.00'],
		['3 2 1,15 * *', 'Setiap bulan tanggal 1 dan 15 pukul 02.03']
	])('says %s as "%s"', (expression, sentence) => {
		expect(describeCron(expression)).toBe(sentence);
	});

	// Shapes the layer leaves alone: cronstrue's words, with the clock written 02.30.
	it.each([
		// Uneven steps restart at the hour or at midnight, so "setiap N" would not be true.
		['*/7 * * * *', 'Setiap 7 menit'],
		['15 */5 * * *', 'Pada 15 menit melewati jam, setiap 5 jam'],
		['15 9,17 * * *', 'Pada 09.15 dan 17.15'],
		['*/10 9-17 * * 1-5', 'Setiap 10 menit, di antara 09.00 dan 17.59, Senin sampai Jumat'],
		['0 0 1 1 *', 'Pada 00.00, pada hari 1 dalam sebulan, hanya pada Januari'],
		['0 3 * * MON', 'Pada 03.00, hanya pada Senin'],
		// Both day fields: either one matches, as in Vixie cron.
		['0 3 1 * 1', 'Pada 03.00, pada hari 1 dalam sebulan, dan pada Senin']
	])('leaves %s to cronstrue: "%s"', (expression, sentence) => {
		expect(describeCron(expression)).toBe(sentence);
	});

	it('reads extra spaces the way the API saves them', () => {
		expect(describeCron('  3   2 * *  1 ')).toBe('Setiap Senin pukul 02.03');
	});

	it('says nothing for what the API would refuse', () => {
		expect(describeCron('@daily')).toBeNull();
		expect(describeCron('0 * * *')).toBeNull();
	});
});
