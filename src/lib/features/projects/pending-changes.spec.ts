import { describe, expect, it } from 'vitest';
import { pendingChangeRows, summarizePendingChanges } from './pending-changes';
import type { PendingChanges } from './type';

const none = { added: [], changed: [], removed: [] };

function changes(overrides: Partial<PendingChanges> = {}): PendingChanges {
	return {
		deployment_id: 'd-6',
		deployment_sequence: 6,
		variables: none,
		settings: [],
		processes: none,
		resources: [],
		...overrides
	};
}

describe('summarizePendingChanges', () => {
	it('names one kind of variable change with its verb, and the deployment', () => {
		expect(summarizePendingChanges(changes({ variables: { ...none, changed: ['A', 'B'] } }))).toBe(
			'2 variabel diubah sejak deployment #6.'
		);
		expect(summarizePendingChanges(changes({ variables: { ...none, added: ['A'] } }))).toBe(
			'1 variabel ditambah sejak deployment #6.'
		);
		expect(summarizePendingChanges(changes({ variables: { ...none, removed: ['A'] } }))).toBe(
			'1 variabel dihapus sejak deployment #6.'
		);
	});

	it('counts mixed variable changes together', () => {
		expect(
			summarizePendingChanges(
				changes({ variables: { added: ['A'], changed: ['B'], removed: ['C'] } })
			)
		).toBe('3 variabel berubah sejak deployment #6.');
	});

	it('joins every part in one sentence, in a fixed order', () => {
		expect(
			summarizePendingChanges(
				changes({
					variables: { ...none, changed: ['A', 'B'] },
					settings: ['build_command'],
					processes: { ...none, added: ['queue'] },
					resources: [{ type: 'database', change: 'attached' }]
				})
			)
		).toBe(
			'2 variabel diubah, build command diubah, 1 worker ditambah, dan database dipasang sejak deployment #6.'
		);
	});

	it('names one setting, and counts several', () => {
		expect(summarizePendingChanges(changes({ settings: ['branch'] }))).toBe(
			'Branch diubah sejak deployment #6.'
		);
		expect(summarizePendingChanges(changes({ settings: ['branch', 'port', 'replicas'] }))).toBe(
			'3 pengaturan diubah sejak deployment #6.'
		);
	});

	it('says what happened to each resource, naming the credential a rotation replaced', () => {
		expect(
			summarizePendingChanges(
				changes({
					resources: [
						{ type: 'database', change: 'updated' },
						{ type: 'bucket', change: 'detached' },
						{ type: 'valkey', change: 'replaced' }
					]
				})
			)
		).toBe('Kata sandi database diganti, bucket dilepas, dan Valkey diganti sejak deployment #6.');
		expect(
			summarizePendingChanges(changes({ resources: [{ type: 'valkey', change: 'updated' }] }))
		).toBe('Koneksi Valkey diperbarui sejak deployment #6.');
	});

	it('is null without changes, so the notice keeps its plain sentence', () => {
		expect(summarizePendingChanges(null)).toBeNull();
		expect(summarizePendingChanges(undefined)).toBeNull();
		expect(summarizePendingChanges(changes())).toBeNull();
	});
});

describe('pendingChangeRows', () => {
	it('lists names per kind, then settings, workers, and resources', () => {
		const rows = pendingChangeRows(
			changes({
				variables: { added: ['NEW_A', 'NEW_B'], changed: ['TOKEN'], removed: [] },
				settings: ['branch', 'release_command'],
				processes: { ...none, removed: ['mailer'] },
				resources: [{ type: 'bucket', change: 'updated' }]
			})
		);

		expect(rows).toEqual([
			{ id: 'variables-added', label: 'Variabel ditambah', names: ['NEW_A', 'NEW_B'] },
			{ id: 'variables-changed', label: 'Variabel diubah', names: ['TOKEN'] },
			{ id: 'settings', label: 'Pengaturan diubah', text: 'Branch dan Release command' },
			{ id: 'processes-removed', label: 'Worker dihapus', names: ['mailer'] },
			{ id: 'resource-bucket', label: 'Bucket', text: 'Secret key diganti', resource: 'bucket' }
		]);
	});

	it('has no rows without changes', () => {
		expect(pendingChangeRows(changes())).toEqual([]);
	});
});
