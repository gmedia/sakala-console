import { describe, expect, it } from 'vitest';
import { quotasFixture, usageLimitsFixture } from '$lib/testing/usage-fixtures';
import { quotaGroups, quotaSummary, type QuotaGroup } from './quotas';

const limits = usageLimitsFixture();
const rowsOf = (groups: QuotaGroup[]) => groups.flatMap((group) => group.rows);
const row = (groups: QuotaGroup[], id: string) => {
	const found = rowsOf(groups).find((item) => item.id.startsWith(id));
	if (!found) throw new Error(`${id} is not shown`);
	return found;
};

describe('quotaGroups', () => {
	const groups = quotaGroups(quotasFixture().quotas, limits);

	it('puts every quota under the question it answers', () => {
		expect(groups.map((group) => [group.title, group.rows.map((item) => item.kind)])).toEqual([
			['Proyek dan container', ['projects', 'active_containers', 'worker_containers', 'schedules']],
			['Deployment', ['active_deployments', 'builds_per_hour']],
			[
				'Penyimpanan',
				[
					'databases',
					'database_storage',
					'buckets',
					'bucket_allocation',
					'valkeys',
					'valkey_allocation',
					'bucket_usage',
					'bucket_usage',
					'valkey_usage'
				]
			]
		]);
	});

	it('says what stops, and what to do, only near a limit', () => {
		expect(row(groups, 'projects')).toMatchObject({
			text: '4 dari 5',
			level: 'warning',
			consequence: 'Kalau penuh: proyek baru tidak bisa dibuat.',
			action: 'Hapus proyek yang tidak dipakai lagi.'
		});
		expect(row(groups, 'buckets')).toMatchObject({
			level: 'full',
			consequence: 'Bucket baru tidak bisa dibuat.'
		});
		expect(row(groups, 'active_containers')).toMatchObject({
			level: 'ok',
			consequence: null,
			action: null
		});
	});

	it('writes sizes in MB and GB, and never an unmeasured one as zero', () => {
		expect(row(groups, 'database_storage').text).toBe('372 MB dari 512 MB');
		const [unmeasured, measured] = rowsOf(groups).filter((item) => item.kind === 'bucket_usage');
		expect(unmeasured).toMatchObject({
			text: 'Belum diukur, kuota 512 MB',
			meter: null,
			resource: { name: 'arsip' }
		});
		expect(measured).toMatchObject({ text: '231 MB dari 256 MB', level: 'warning' });
		// Rounded down: 99,6 % must not read as full.
		expect(measured.meter?.accessibleLabel).toBe('231 MB dari 256 MB, 90%');
	});

	it('leaves out what the server or the workspace does not have', () => {
		const seat = quotaGroups(quotasFixture('quotas-class-seat').quotas, limits);
		expect(rowsOf(seat).map((item) => item.kind)).toEqual([
			'projects',
			'active_containers',
			'active_deployments',
			'builds_per_hour'
		]);
		// Custom domains are off on this server, though the profile allows one.
		expect(rowsOf(groups).some((item) => item.kind === 'custom_domains')).toBe(false);
	});

	it('shows a quota without a limit as such, without a bar', () => {
		const unlimited = quotaGroups(quotasFixture('quotas-unlimited-builds').quotas, limits);
		expect(row(unlimited, 'builds_per_hour')).toMatchObject({
			text: '0, tanpa batas',
			meter: null
		});
	});

	it('shows something held over a limit of zero as full', () => {
		const [group] = quotaGroups(
			[{ quota: 'databases', unit: 'count', used: 1, limit: 0, level: 'reached', resource: null }],
			limits
		);
		expect(group.rows[0]).toMatchObject({ text: '1 dari 0', level: 'full', meter: { ratio: 1 } });
	});

	it('skips a quota it does not know', () => {
		expect(
			quotaGroups(
				[{ quota: 'gpus', unit: 'count', used: 1, limit: 1, level: 'reached', resource: null }],
				limits
			)
		).toEqual([]);
	});
});

describe('a store at its limit', () => {
	const full = {
		quota: 'valkey_usage',
		unit: 'bytes',
		used: 64,
		limit: 64,
		level: 'reached',
		resource: { id: 'v1', name: 'antrean' }
	};

	it('is an alarm in persistent mode, where new data is refused', () => {
		const groups = quotaGroups([full], limits, { v1: 'persistent' });
		expect(groups[0].rows[0]).toMatchObject({
			needsAttention: true,
			consequence: 'Data baru ditolak, termasuk job antrean.',
			meter: { level: 'full' }
		});
		expect(quotaSummary(groups).state).toBe('near');
	});

	it.each([
		['in cache mode', { v1: 'cache' }],
		['with a mode nobody told', {}]
	])('is no alarm %s, and says why', (_name, modes) => {
		const groups = quotaGroups([full], limits, modes);
		expect(groups[0].rows[0]).toMatchObject({ needsAttention: false, meter: { level: 'ok' } });
		expect(groups[0].rows[0].consequence).toContain('penuh itu wajar');
		// Not counted as an alarm, and never called "below the limit" either.
		expect(quotaSummary(groups)).toEqual({
			text: 'Ada Valkey yang penuh atau hampir penuh. Lihat keterangannya di bawah.',
			state: 'check'
		});
	});
});

describe('full database storage', () => {
	it('does not ask to delete rows from a database that is locked', () => {
		const storage = (level: string) =>
			quotaGroups(
				[
					{
						quota: 'database_storage',
						unit: 'bytes',
						used: 9,
						limit: 10,
						level,
						resource: null
					}
				],
				limits
			)[0].rows[0];
		expect(storage('warning').action).toContain('Hapus data ');
		expect(storage('reached').action).not.toContain('Hapus data ');
		expect(storage('reached').consequence).toContain('aplikasi tidak bisa terhubung');
	});
});

describe('quotaSummary', () => {
	it('answers whether anything needs attention', () => {
		expect(quotaSummary(quotaGroups(quotasFixture().quotas, limits))).toEqual({
			text: '3 batas sudah penuh, 2 hampir penuh.',
			state: 'near'
		});
		expect(quotaSummary(quotaGroups(quotasFixture('quotas-unused').quotas, limits))).toEqual({
			text: 'Semua masih di bawah batas.',
			state: 'ok'
		});
	});
});
