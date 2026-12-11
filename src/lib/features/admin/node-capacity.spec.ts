import { describe, expect, it } from 'vitest';
import type { AdminAgentCapacity } from '$lib/api/resources/admin/agents';
import {
	CAPACITY_COPY,
	CAPACITY_HELP,
	CPU_CRITICAL_RATIO,
	MEMORY_CRITICAL_RATIO,
	NODE_CAPACITY_WARNING_RATIO,
	nodeCapacity,
	type CapacityMetric
} from './node-capacity';

const GB = 1024 ** 3;
const SEEN = '2026-12-03T03:00:00+00:00';

/** What the API sends for a node at its last heartbeat, the agent's documented example. */
const reported: AdminAgentCapacity = {
	memory_total_bytes: 8 * GB,
	memory_available_bytes: 4 * GB,
	active_workloads: 2,
	maximum_active_workloads: 20,
	free_workload_slots: 18,
	cpu_total: 4,
	cpu_load_1m: 0.42,
	disk_total_bytes: 100 * GB,
	disk_available_bytes: 50 * GB,
	disk_minimum_free_bytes: 2 * GB,
	reported_at: SEEN
};

function capacityOf(overrides: Partial<AdminAgentCapacity> = {}, status = 'ready') {
	return nodeCapacity({
		status,
		last_seen_at: SEEN,
		capacity: { ...reported, ...overrides }
	});
}

function meterOf(metric: CapacityMetric, overrides: Partial<AdminAgentCapacity> = {}) {
	const found = capacityOf(overrides).meters.find((item) => item.metric === metric);
	if (!found) throw new Error(`no ${metric} meter`);
	return found;
}

describe('nodeCapacity', () => {
	it('reads the four metrics in a fixed order with their figures', () => {
		const capacity = capacityOf();

		expect(capacity.meters.map((item) => [item.name, item.short, item.figure])).toEqual([
			['Container', '2/20', '2 dari 20 container'],
			['Memori', '50%', '4 GB dari 8 GB'],
			['CPU', '11%', 'Load 0,42 dari 4 core'],
			['Disk', '50%', '50 GB dari 100 GB']
		]);
		expect(capacity.level).toBe('ok');
		expect(capacity.reported).toBe(true);
		expect(capacity.reportedAt).toBe(SEEN);
		expect(capacity.stale).toBe(false);
	});

	it('turns amber from the warning ratio and red at each metric’s own line', () => {
		expect(meterOf('containers', { active_workloads: 15 }).level).toBe('ok');
		expect(meterOf('containers', { active_workloads: 16 })).toMatchObject({
			level: 'warning',
			levelText: 'hampir penuh'
		});
		expect(meterOf('containers', { active_workloads: 20 })).toMatchObject({
			level: 'critical',
			levelText: 'penuh',
			ratio: 1
		});

		// Memory: 80 % used is amber, 90 % used is red.
		expect(meterOf('memory', { memory_available_bytes: 1.6 * GB }).level).toBe('warning');
		expect(meterOf('memory', { memory_available_bytes: 0.8 * GB })).toMatchObject({
			level: 'critical',
			levelText: 'kritis'
		});

		// CPU: a load equal to the cores is red, and the bar stops at full while the figure goes on.
		expect(meterOf('cpu', { cpu_load_1m: 3.2 }).levelText).toBe('sibuk');
		expect(meterOf('cpu', { cpu_load_1m: 6 })).toMatchObject({
			level: 'critical',
			levelText: 'kewalahan',
			ratio: 1,
			percent: 150,
			short: '150%'
		});

		// Disk: 80 % used is amber; red only below the agent's build floor.
		expect(meterOf('disk', { disk_available_bytes: 15 * GB }).level).toBe('warning');
		expect(meterOf('disk', { disk_available_bytes: 1 * GB })).toMatchObject({
			level: 'critical',
			levelText: 'build ditolak'
		});
	});

	it('names the worst level for the node', () => {
		expect(capacityOf({ active_workloads: 17 }).level).toBe('warning');
		expect(capacityOf({ active_workloads: 17, disk_available_bytes: GB }).level).toBe('critical');
	});

	it('says what was not reported instead of drawing zero', () => {
		const capacity = nodeCapacity({ status: 'ready', last_seen_at: SEEN, capacity: undefined });

		expect(capacity.reported).toBe(false);
		expect(capacity.meters.every((item) => item.ratio === null)).toBe(true);
		expect(capacity.meters.map((item) => item.figure)).toEqual(
			Array(4).fill(CAPACITY_COPY.notReported)
		);
		expect(capacity.reportedAt).toBe(SEEN);
	});

	it('shows a count without a bar when the node runs without a reported limit', () => {
		expect(meterOf('containers', { maximum_active_workloads: null })).toMatchObject({
			ratio: null,
			short: '2',
			figure: '2 berjalan, batas tidak dilaporkan',
			reported: true
		});
		expect(meterOf('cpu', { cpu_total: null })).toMatchObject({
			ratio: null,
			figure: 'Load 0,42, jumlah core tidak dilaporkan'
		});
	});

	it('treats a limit of zero containers as full', () => {
		expect(
			meterOf('containers', { active_workloads: 0, maximum_active_workloads: 0 })
		).toMatchObject({ level: 'critical', ratio: 1 });
	});

	it('reads an older API without the P-28 fields', () => {
		const capacity = capacityOf({
			cpu_total: undefined,
			cpu_load_1m: undefined,
			disk_total_bytes: undefined,
			disk_available_bytes: undefined,
			disk_minimum_free_bytes: undefined,
			reported_at: undefined
		});

		expect(capacity.meters.map((item) => item.reported)).toEqual([true, true, false, false]);
		expect(capacity.reportedAt).toBe(SEEN);
	});

	it('marks an offline node’s numbers as its last report', () => {
		expect(capacityOf({}, 'offline').stale).toBe(true);
	});

	it('gives a screen reader the figure, the share, and the level', () => {
		expect(meterOf('memory', { memory_available_bytes: 0.8 * GB }).accessibleLabel).toBe(
			'7,2 GB dari 8 GB terpakai, 90%, kritis'
		);
	});

	it('explains the thresholds from the same constants', () => {
		expect(NODE_CAPACITY_WARNING_RATIO).toBe(0.8);
		expect(MEMORY_CRITICAL_RATIO).toBe(0.9);
		expect(CPU_CRITICAL_RATIO).toBe(1);
		expect(CAPACITY_HELP.thresholds).toContain('Kuning mulai 80%');
		expect(CAPACITY_HELP.thresholds).toContain('memori 90%');
		expect(CAPACITY_HELP.thresholds).toContain('load CPU 100%');
	});
});
