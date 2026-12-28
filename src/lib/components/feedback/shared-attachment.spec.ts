import { describe, expect, it } from 'vitest';
import { attachedProjectNames } from './shared-attachment';

const named = (...names: string[]) => names.map((name) => ({ name }));

describe('attachedProjectNames', () => {
	it.each([
		[named('api'), 'api'],
		[named('api', 'web'), 'api dan web'],
		[named('api', 'web', 'admin'), 'api, web, dan admin'],
		[named('api', 'web', 'admin', 'kasir', 'laporan'), 'api, web, admin, dan 2 proyek lain']
	])('names up to three projects and counts the rest', (projects, text) => {
		expect(attachedProjectNames(projects)).toBe(text);
	});
});
