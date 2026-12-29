import { describe, expect, it, vi } from 'vitest';
import { getPilotLimits, parsePilotLimitsResponse } from './pilot-limits';
import { apiRequest } from '../client';
import limitsOn from '../../../../tests/fixtures/log-uptime/pilot-limits-on.json';
import limitsOff from '../../../../tests/fixtures/log-uptime/pilot-limits-off.json';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));

const response = {
	data: {
		quotas: {
			max_projects_per_user: 3,
			max_active_deployments_per_user: 2,
			max_active_deployments_per_project: 1,
			current_projects_count: 1,
			current_active_deployments_count: 0
		},
		runtime_defaults: { memory_mb: 256, cpu_millis: 500, pids_limit: 128 },
		runtime_maximums: { memory_mb: 512, cpu_millis: 1000, pids_limit: 256 },
		timeouts: {
			build_timeout_seconds: 600,
			start_timeout_seconds: 120,
			command_timeout_seconds: 900
		},
		deleted_project_retention_days: 30,
		log_bounds: {
			max_line_length: 4096,
			max_batch_lines: 500,
			max_total_bytes: 10485760,
			max_request_bytes: 1048576
		}
	}
};

describe('pilot limits resource', () => {
	it('reads the most replicas per project, and leaves it out for an older API', () => {
		const withReplicas = {
			data: { ...response.data, quotas: { ...response.data.quotas, max_replicas: 3 } }
		};

		expect(parsePilotLimitsResponse(withReplicas).quotas.max_replicas).toBe(3);
		expect(parsePilotLimitsResponse(response).quotas.max_replicas).toBeUndefined();
	});

	it('reads the quotas, the runtime defaults, and the timeouts', () => {
		const limits = parsePilotLimitsResponse(response);

		expect(limits.quotas.max_projects_per_user).toBe(3);
		expect(limits.runtime_defaults.memory_mb).toBe(256);
		expect(limits.timeouts.build_timeout_seconds).toBe(600);
	});

	it('reads runtime log search and uptime from the API, and leaves them out for an older one', () => {
		const on = parsePilotLimitsResponse(limitsOn.body);
		expect(on.runtime_log_search).toEqual({
			enabled: true,
			retention_days: 7,
			daily_bytes: 4194304,
			max_window_days: 7
		});
		expect(on.uptime).toEqual({
			enabled: true,
			failures_before_alert: 3,
			successes_before_recovery: 2
		});

		const off = parsePilotLimitsResponse(limitsOff.body);
		expect(off.runtime_log_search?.enabled).toBe(false);
		expect(off.uptime?.enabled).toBe(false);

		const older = parsePilotLimitsResponse(response);
		expect(older.runtime_log_search).toBeUndefined();
		expect(older.uptime).toBeUndefined();
	});

	it('reads whether databases can be exported, and leaves it out for an older API', () => {
		const { data } = response as { data: object };
		const on = parsePilotLimitsResponse({ data: { ...data, database_exports: { enabled: true } } });
		expect(on.database_exports).toEqual({ enabled: true });
		expect(parsePilotLimitsResponse(response).database_exports).toBeUndefined();
	});

	it('refuses a response without quotas, instead of showing an invented limit', () => {
		expect(() => parsePilotLimitsResponse({ data: {} })).toThrow();
	});

	it('asks the pilot limits endpoint', async () => {
		vi.mocked(apiRequest).mockResolvedValueOnce(response);

		await getPilotLimits();

		expect(apiRequest).toHaveBeenCalledWith('/api/v1/app/pilot-limits');
	});
});
