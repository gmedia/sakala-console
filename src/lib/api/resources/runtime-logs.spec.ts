import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../client';
import {
	RUNTIME_LOG_PAGE_SIZE,
	parseRuntimeLogPage,
	parseTooBroadSuggestion,
	searchRuntimeLogs
} from './runtime-logs';
import pageOne from '../../../../tests/fixtures/log-uptime/runtime-logs-page-1.json';
import budgetReached from '../../../../tests/fixtures/log-uptime/runtime-logs-budget-reached.json';
import tooBroad from '../../../../tests/fixtures/log-uptime/runtime-logs-too-broad.json';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));

describe('parseRuntimeLogPage', () => {
	it('reads the lines and meta the API sends (captured from sakala-api #246)', () => {
		const page = parseRuntimeLogPage(pageOne.body);

		expect(page.data).toHaveLength(4);
		expect(page.data[1]).toEqual({
			id: 7,
			deployment_id: '01a2441e-606d-7ccc-8113-de76eaad4dea',
			deployment_sequence: 12,
			sequence: 4410,
			stream: 'stderr',
			process: null,
			message: '[runtime] Error: connect ECONNREFUSED 10.0.0.5:5432',
			recorded_at: '2026-12-05T07:50:00.000000Z'
		});
		expect(page.data[2].process).toBe('queue');
		expect(page.meta.next_cursor).toEqual(expect.any(String));
		expect(page.meta.window).toEqual({
			since: '2026-12-04T08:00:00.000000Z',
			until: '2026-12-05T08:00:00.000000Z'
		});
		expect(page.meta.today).toEqual({
			day: '2026-12-05',
			limit_bytes: 4194304,
			used_bytes: 120394,
			dropped_lines: 0
		});
	});

	it('reads a day whose budget ran out', () => {
		const { today } = parseRuntimeLogPage(budgetReached.body).meta;

		expect(today.used_bytes).toBe(today.limit_bytes);
		expect(today.dropped_lines).toBe(1520);
	});

	it('drops a broken line instead of failing the page', () => {
		const page = parseRuntimeLogPage({
			...pageOne.body,
			data: [{ id: 'x' }, pageOne.body.data[0]]
		});

		expect(page.data.map((line) => line.sequence)).toEqual([4412]);
	});

	it('drops a line whose deployment ID is not a UUID, since it goes into the link', () => {
		const page = parseRuntimeLogPage({
			...pageOne.body,
			data: [{ ...pageOne.body.data[0], deployment_id: '../admin' }, pageOne.body.data[1]]
		});

		expect(page.data.map((line) => line.sequence)).toEqual([4410]);
	});

	it('refuses an answer without meta', () => {
		expect(() => parseRuntimeLogPage({ data: [] })).toThrow();
	});
});

describe('searchRuntimeLogs', () => {
	beforeEach(() => vi.mocked(apiRequest).mockReset());

	it('sends the filters, the cursor, and the page size, and leaves out an empty query', async () => {
		vi.mocked(apiRequest).mockResolvedValueOnce(pageOne.body);

		await searchRuntimeLogs('project 1', {
			q: '',
			since: '2026-12-04T08:00:00.000Z',
			process: 'queue',
			stream: 'stderr',
			cursor: 'abc'
		});

		expect(apiRequest).toHaveBeenCalledWith('/api/v1/app/projects/project%201/runtime-logs', {
			params: {
				q: undefined,
				since: '2026-12-04T08:00:00.000Z',
				until: undefined,
				process: 'queue',
				stream: 'stderr',
				cursor: 'abc',
				per_page: RUNTIME_LOG_PAGE_SIZE
			}
		});
	});
});

describe('parseTooBroadSuggestion', () => {
	it('reads the suggested window of LOG_SEARCH_TOO_BROAD', () => {
		const { message, code, ...details } = tooBroad.body;

		expect(code).toBe('LOG_SEARCH_TOO_BROAD');
		expect(message).toContain('24 jam');
		expect(parseTooBroadSuggestion(details)).toBe(24);
	});

	it('gives null without the field', () => {
		expect(parseTooBroadSuggestion({})).toBeNull();
		expect(parseTooBroadSuggestion({ suggested_window_hours: 'x' })).toBeNull();
	});
});
