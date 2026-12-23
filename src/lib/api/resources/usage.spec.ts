import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../client';
import { getUsageFixture } from '$lib/testing/usage-fixtures';
import {
	getWorkspaceQuotas,
	getWorkspaceUsage,
	parseWorkspaceQuotas,
	parseWorkspaceUsage
} from './usage';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));

describe('usage contract', () => {
	it.each([
		'usage',
		'usage-7-days',
		'usage-90-days',
		'usage-admin',
		'usage-nothing-counted',
		'usage-unused',
		'usage-many-projects'
	])('reads %s without losing a field', (name) => {
		const { body } = getUsageFixture(name);
		expect(parseWorkspaceUsage(body)).toEqual((body as { data: unknown }).data);
	});

	it.each([
		'quotas',
		'quotas-admin',
		'quotas-class-seat',
		'quotas-unlimited-builds',
		'quotas-unused'
	])('reads %s without losing a field', (name) => {
		const { body } = getUsageFixture(name);
		expect(parseWorkspaceQuotas(body)).toEqual((body as { data: unknown }).data);
	});

	it('keeps a state, quota, or level it does not know', () => {
		const usage = getUsageFixture('usage-unused').body as { data: { days: { state: string }[] } };
		usage.data.days[0].state = 'adjusted';
		expect(parseWorkspaceUsage(usage).days[0].state).toBe('adjusted');

		const quotas = getUsageFixture('quotas').body as {
			data: { quotas: { quota: string; level: string | null }[] };
		};
		quotas.data.quotas[0].quota = 'gpus';
		quotas.data.quotas[0].level = 'exceeded';
		expect(parseWorkspaceQuotas(quotas).quotas[0]).toMatchObject({
			quota: 'gpus',
			level: 'exceeded'
		});
	});
});

describe('usage requests', () => {
	beforeEach(() => {
		vi.mocked(apiRequest).mockReset();
	});

	it('asks the member route for a member and the admin route for an admin', async () => {
		vi.mocked(apiRequest).mockResolvedValue(getUsageFixture('usage').body);
		await getWorkspaceUsage('app', 'w1');
		await getWorkspaceUsage('admin', 'w1', '2027-01-28');
		vi.mocked(apiRequest).mockResolvedValue(getUsageFixture('quotas').body);
		await getWorkspaceQuotas('app', 'w1');
		await getWorkspaceQuotas('admin', 'w1');

		expect(vi.mocked(apiRequest).mock.calls).toEqual([
			['api/v1/app/workspaces/w1/usage', { params: { from: undefined } }],
			['api/v1/admin/workspaces/w1/usage', { params: { from: '2027-01-28' } }],
			['api/v1/app/workspaces/w1/quotas'],
			['api/v1/admin/workspaces/w1/quotas']
		]);
	});
});
