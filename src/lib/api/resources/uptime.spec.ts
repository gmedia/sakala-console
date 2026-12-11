import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../client';
import { getProjectUptime, parseProjectUptimeResponse } from './uptime';
import down from '../../../../tests/fixtures/log-uptime/uptime-down.json';
import up from '../../../../tests/fixtures/log-uptime/uptime-up.json';
import unknown from '../../../../tests/fixtures/log-uptime/uptime-unknown.json';
import nodeUnsupported from '../../../../tests/fixtures/log-uptime/uptime-node-unsupported.json';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));

describe('parseProjectUptimeResponse', () => {
	it('reads a down app with its open incident (captured from sakala-api #247)', () => {
		const uptime = parseProjectUptimeResponse(down.body);

		expect(uptime.status).toBe('down');
		expect(uptime.not_monitored_reason).toBeNull();
		expect(uptime.consecutive_failures).toBe(14);
		expect(uptime.last_failure).toEqual({
			reason: 'http_5xx',
			status_code: 503,
			checked_at: '2026-12-05T07:59:20.000000Z'
		});
		expect(uptime.downtime_seconds_7d).toBe(1200);
		expect(uptime.incidents[0]).toMatchObject({
			ended_at: null,
			ended_reason: null,
			notified: true
		});
		expect(uptime.incidents[1]).toMatchObject({
			reason: 'no_connection',
			ended_reason: 'recovered'
		});
		expect(uptime.policy).toEqual({ failures_before_alert: 3, successes_before_recovery: 2 });
	});

	it('reads an app that answers, one never checked, and one on a node without checks', () => {
		expect(parseProjectUptimeResponse(up.body).status).toBe('up');
		expect(parseProjectUptimeResponse(unknown.body)).toMatchObject({
			status: 'unknown',
			status_since: null,
			last_failure: null,
			incidents: []
		});
		expect(parseProjectUptimeResponse(nodeUnsupported.body)).toMatchObject({
			status: 'not_monitored',
			not_monitored_reason: 'node_unsupported'
		});
	});

	it('keeps a status a newer API adds, for the label fallback', () => {
		expect(
			parseProjectUptimeResponse({ data: { ...unknown.body.data, status: 'degraded' } }).status
		).toBe('degraded');
	});

	it('refuses an answer without the policy', () => {
		const rest: Record<string, unknown> = structuredClone(unknown.body.data);
		delete rest.policy;
		expect(() => parseProjectUptimeResponse({ data: rest })).toThrow();
	});
});

describe('getProjectUptime', () => {
	beforeEach(() => vi.mocked(apiRequest).mockReset());

	it('asks the project’s uptime endpoint', async () => {
		vi.mocked(apiRequest).mockResolvedValueOnce(up.body);

		await getProjectUptime('p-1');

		expect(apiRequest).toHaveBeenCalledWith('/api/v1/app/projects/p-1/uptime');
	});
});
