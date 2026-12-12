import { describe, expect, it } from 'vitest';
import { SERVING_MODES, servesFiles } from './serving';

describe('servesFiles', () => {
	it("trusts the node's report for the active deployment", () => {
		expect(servesFiles({ serving_mode: SERVING_MODES.files })).toBe(true);
		expect(servesFiles({ serving_mode: SERVING_MODES.container })).toBe(false);
	});

	it('treats no active deployment, and an API from before static files, as a container', () => {
		expect(servesFiles({ serving_mode: null })).toBe(false);
		expect(servesFiles({})).toBe(false);
	});
});
