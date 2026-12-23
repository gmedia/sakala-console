import { describe, expect, it } from 'vitest';
import { usageFixture } from '$lib/testing/usage-fixtures';
import { formatUsageTime } from './format';
import {
	computeDays,
	dataNotes,
	dayRemark,
	describeDay,
	hasValue,
	peakDay,
	readWeb,
	readWorker,
	recordedDays,
	storageDays,
	type ChartDay
} from './days';

const usage = usageFixture();
const days = recordedDays(usage);
const on = (list: readonly ChartDay[], day: string) => {
	const found = list.find((item) => item.day === day);
	if (!found) throw new Error(`${day} is not in the chart`);
	return found;
};

describe('recordedDays', () => {
	it('starts where metering did, so the time before it never looks unused', () => {
		expect(usage.days[0]).toMatchObject({ day: '2027-01-05', state: 'unavailable' });
		expect(days[0].day).toBe('2027-01-09');
		expect(days).toHaveLength(26);
	});

	it('is empty when nothing was ever recorded', () => {
		expect(recordedDays({ days: usage.days.filter((day) => day.state === 'unavailable') })).toEqual(
			[]
		);
	});
});

describe('computeDays', () => {
	const containers = computeDays(days, [readWeb, readWorker]);

	it('gives only counted days a value, and never turns a missing one into zero', () => {
		for (const day of ['2027-01-17', '2027-01-18']) {
			expect(on(containers, day)).toMatchObject({ mark: 'missed', values: [] });
		}
		for (const day of ['2027-02-02', '2027-02-03']) {
			expect(on(containers, day)).toMatchObject({ mark: 'pending', values: [] });
		}
	});

	it('keeps a real zero as a value', () => {
		expect(on(containers, '2027-01-22')).toMatchObject({ mark: 'counted', values: [0, 0] });
		expect(hasValue(on(containers, '2027-01-22'))).toBe(true);
	});

	it('marks a partly seen day, and one that can still change', () => {
		expect(on(containers, '2027-01-25')).toMatchObject({
			mark: 'incomplete',
			values: [2_237 * 60, 895 * 60]
		});
		expect(on(containers, '2027-02-01').provisional).toBe(true);
		expect(on(containers, '2027-01-31').provisional).toBe(false);
	});

	it('counts a day without any container as complete: there was nothing to miss', () => {
		const unused = computeDays(recordedDays(usageFixture('usage-unused')), [readWeb]);
		expect(on(unused, '2027-02-01')).toMatchObject({ mark: 'counted', values: [0] });
	});

	it('treats a state from a newer API as not known', () => {
		const [day] = usageFixture('usage-unused').days.slice(-1);
		expect(computeDays([{ ...day, state: 'adjusted' }], [readWeb])[0]).toMatchObject({
			mark: 'unknown',
			values: []
		});
	});
});

describe('storageDays', () => {
	it('tells none, empty, and unknown apart', () => {
		const buckets = storageDays(days, 'bucket');
		expect(on(buckets, '2027-01-19')).toMatchObject({ mark: 'none', values: [] });
		expect(on(buckets, '2027-01-20')).toMatchObject({ mark: 'counted', values: [0] });
		// Part of the day was not seen, so "no bucket" is not certain.
		expect(on(buckets, '2027-01-09')).toMatchObject({ mark: 'unknown', values: [] });
		// A Valkey that was there, whose size its node had not reported.
		expect(on(storageDays(days, 'valkey'), '2027-01-26')).toMatchObject({
			mark: 'unknown',
			values: []
		});
		expect(on(storageDays(days, 'valkey'), '2027-01-28').values).toEqual([11 * 1024 * 1024]);
	});

	it('marks a missed day as missed, whatever the kind', () => {
		for (const kind of ['database', 'bucket', 'valkey'] as const) {
			expect(on(storageDays(days, kind), '2027-01-17').mark).toBe('missed');
		}
	});
});

describe('a day in words', () => {
	const series = [{ label: 'Web' }, { label: 'Worker' }];
	const containers = computeDays(days, [readWeb, readWorker]);
	const say = (day: string) => describeDay(on(containers, day), series, formatUsageTime);

	it('names every value, and what is wrong with the day', () => {
		expect(say('2027-01-31')).toBe(
			'Minggu, 31 Januari 2027: Web 58 jam 55 menit, Worker 23 jam 58 menit.'
		);
		expect(say('2027-01-25')).toBe(
			'Senin, 25 Januari 2027: Web 37 jam 17 menit, Worker 14 jam 55 menit, kurang lengkap.'
		);
		expect(say('2027-01-17')).toBe('Minggu, 17 Januari 2027: tidak tercatat.');
		expect(say('2027-02-03')).toBe('Rabu, 3 Februari 2027: belum dihitung.');
	});

	it('uses the kind of storage for a day without one', () => {
		const day = on(storageDays(days, 'bucket'), '2027-01-19');
		expect(dayRemark(day, 'Tidak ada bucket')).toBe('Tidak ada bucket');
	});

	it('has no remark on a full, final day', () => {
		expect(dayRemark(on(containers, '2027-01-31'))).toBeNull();
		expect(
			dayRemark({ day: '2027-02-01', mark: 'incomplete', values: [1], provisional: true })
		).toBe('Kurang lengkap, masih bisa berubah');
	});
});

describe('peakDay', () => {
	it('is the day with the most over all series', () => {
		expect(peakDay(computeDays(days, [readWeb, readWorker]))?.day).toBe('2027-01-30');
		expect(peakDay(computeDays(days.slice(8, 10), [readWeb]))).toBeNull();
	});
});

describe('dataNotes', () => {
	it('names each kind of day once, with its dates', () => {
		expect(dataNotes(usage).map((note) => [note.id, note.days])).toEqual([
			['incomplete', '9 Jan dan 25 Jan'],
			['missed', '17–18 Jan'],
			['pending', '2–3 Feb'],
			['provisional', '1 Feb'],
			['start', '9 Jan']
		]);
	});

	it('says that counting is late only when a day older than yesterday still waits', () => {
		const text = (from: typeof usage) =>
			dataNotes(from).find((note) => note.id === 'pending')?.text;
		expect(text(usage)).toContain('00.30 WIB');
		const late = {
			...usage,
			days: usage.days.map((day) =>
				day.day === '2027-02-01' ? { ...day, state: 'pending', compute: null, storage: null } : day
			)
		};
		expect(text(late)).toContain('tertunda');
	});

	it('says nothing about days that are all full and final', () => {
		const settled = {
			...usage,
			days: usage.days.filter((day) => day.day >= '2027-01-26' && day.day <= '2027-01-31'),
			period: { ...usage.period, to: '2027-01-31', unavailable_days: 0 }
		};
		expect(dataNotes(settled)).toEqual([]);
	});
});
