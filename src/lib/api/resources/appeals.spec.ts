import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '$lib/api/client';
import { getAbuseFixture } from '$lib/testing/abuse-fixtures';
import {
	listProjectAppeals,
	parseProjectAppeal,
	parseProjectAppeals,
	sendProjectAppeal
} from './appeals';

vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe('project appeals', () => {
	it.each([
		['appeals-none', []],
		['appeals-open', [null]],
		['appeals-upheld', ['upheld']],
		['appeals-after-lift', ['lifted']]
	])('reads the captured %s', (name, decisions) => {
		const appeals = parseProjectAppeals(getAbuseFixture(name).body);
		expect(appeals.map((appeal) => appeal.decision)).toEqual(decisions);
	});

	it('drops anything the API might add, so nothing about a report reaches the page', () => {
		const body = getAbuseFixture('appeal-created').body as { data: Record<string, unknown> };
		body.data.reporter = { email: 'rani.pelapor@example.test' };
		expect(JSON.stringify(parseProjectAppeal(body))).not.toContain('rani.pelapor');
	});

	it('reads and sends under the project', async () => {
		request.mockResolvedValueOnce(getAbuseFixture('appeals-none').body);
		await listProjectAppeals('p');
		expect(request).toHaveBeenLastCalledWith('api/v1/app/projects/p/appeals');
		request.mockResolvedValueOnce(getAbuseFixture('appeal-created').body);
		await sendProjectAppeal('p', 'halo');
		expect(request).toHaveBeenLastCalledWith('api/v1/app/projects/p/appeals', {
			method: 'POST',
			json: { message: 'halo' }
		});
	});
});
