import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { nodeCapacity } from '../node-capacity';
import NodeCapacityMeters from './NodeCapacityMeters.svelte';

const GB = 1024 ** 3;

const busyNode = nodeCapacity({
	status: 'ready',
	last_seen_at: '2026-12-03T03:00:00+00:00',
	capacity: {
		memory_total_bytes: 8 * GB,
		memory_available_bytes: 0.8 * GB,
		active_workloads: 17,
		maximum_active_workloads: 20,
		free_workload_slots: 3,
		cpu_total: 4,
		cpu_load_1m: 0.42,
		disk_total_bytes: null,
		disk_available_bytes: null,
		disk_minimum_free_bytes: 2 * GB,
		reported_at: '2026-12-03T03:00:00+00:00'
	}
});

describe('NodeCapacityMeters', () => {
	it('gives every reported metric a meter a screen reader can read, and none for the rest', async () => {
		render(NodeCapacityMeters, { capacity: busyNode });

		const meters = page.getByRole('meter');
		await expect.element(meters.nth(2)).toBeInTheDocument();
		expect(meters.elements()).toHaveLength(3);

		const memory = page.getByRole('meter', { name: 'Memori' });
		await expect.element(memory).toHaveAttribute('aria-valuenow', '90');
		await expect
			.element(memory)
			.toHaveAttribute('aria-valuetext', '7,2 GB dari 8 GB terpakai, 90%, kritis');
		await expect
			.element(page.getByRole('meter', { name: 'Container' }))
			.toHaveAttribute('aria-valuetext', '17 dari 20 container, 85%, hampir penuh');
		await expect.element(page.getByRole('meter', { name: 'Disk' })).not.toBeInTheDocument();
	});

	it('writes the level next to the figure, so it never rests on colour', async () => {
		render(NodeCapacityMeters, { capacity: busyNode });

		await expect.element(page.getByText('kritis')).toBeVisible();
		await expect.element(page.getByText('hampir penuh')).toBeVisible();
		await expect.element(page.getByText('Load 0,42 dari 4 core')).toBeVisible();
		await expect.element(page.getByText('Tidak dilaporkan')).toBeVisible();
	});

	it('fits a table cell with short figures and keeps the full one for assistive technology', async () => {
		render(NodeCapacityMeters, { capacity: busyNode, variant: 'compact' });

		await expect.element(page.getByText('17/20')).toBeVisible();
		await expect.element(page.getByText('90%')).toBeVisible();
		await expect.element(page.getByText('Load 0,42 dari 4 core')).not.toBeInTheDocument();
		// Disk has no bar here: its figure is still read out instead of a bare dash.
		await expect.element(page.getByText('Tidak dilaporkan')).toBeInTheDocument();
		expect(page.getByRole('meter').elements()).toHaveLength(3);
	});
});
