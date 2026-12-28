import { describe, expect, it } from 'vitest';
import { changesBuild, changesRootDirectory, leavesProject, savedMessage } from './settings-draft';

const PROJECT = 'p-1';
const at = (id: string | null, params: Record<string, string> | null = { id: PROJECT }) => ({
	route: { id },
	params
});

describe('leavesProject', () => {
	it('keeps the draft across the project tabs and settings pages', () => {
		for (const route of [
			'/(app)/projects/[id]',
			'/(app)/projects/[id]/environments',
			'/(app)/projects/[id]/deployments/[deploymentId]',
			'/(app)/projects/[id]/settings/build',
			'/(app)/projects/[id]/settings/schedules/new'
		]) {
			expect(leavesProject(at(route), PROJECT), route).toBe(false);
		}
	});

	it('leaves for another project, another page of the Console, or no known route', () => {
		expect(leavesProject(at('/(app)/projects/[id]/settings/general', { id: 'p-2' }), PROJECT)).toBe(
			true
		);
		expect(leavesProject(at('/(app)/projects', {}), PROJECT)).toBe(true);
		expect(leavesProject(at('/(app)/databases/[databaseId]', { databaseId: 'd' }), PROJECT)).toBe(
			true
		);
		expect(leavesProject(at(null, null), PROJECT)).toBe(true);
		expect(leavesProject(null, PROJECT)).toBe(true);
	});
});

describe('what a save says', () => {
	it('says the change applies from the next deployment only for build and run fields', () => {
		expect(savedMessage({ build_command: 'npm run build' })).toBe(
			'Perubahan tersimpan. Berlaku mulai deployment berikutnya.'
		);
		expect(
			savedMessage({ name: 'Toko', branch: 'dev', auto_deploy: true, search_hidden: true })
		).toBe('Perubahan tersimpan.');
		expect(changesBuild({ replicas: 2 })).toBe(true);
	});

	it('asks for a new inspection only when the folder changed', () => {
		expect(changesRootDirectory({ root_directory: 'apps/web' })).toBe(true);
		expect(changesRootDirectory({ build_command: 'x' })).toBe(false);
	});
});
