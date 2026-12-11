import { describe, expect, it } from 'vitest';
import { ApiError, LOG_SEARCH_TOO_BROAD, NetworkError } from '$lib/api/errors';
import type { RuntimeLogLine } from '$lib/api/resources/runtime-logs';
import {
	budgetNotice,
	displayRuntimeMessage,
	groupRuntimeLinesByDay,
	retryRuntimeLogSearch,
	runtimeLineHref,
	runtimeLogFailure,
	runtimeLogSearchEnabled
} from './presentation';

function line(recordedAt: Date, id: number): RuntimeLogLine {
	return {
		id,
		deployment_id: 'dep-1',
		deployment_sequence: 12,
		sequence: id,
		stream: 'stdout',
		process: null,
		message: '[runtime] ok',
		recorded_at: recordedAt.toISOString()
	};
}

describe('displayRuntimeMessage', () => {
	it('strips the wire prefix and terminal colours, and nothing else', () => {
		expect(displayRuntimeMessage('[runtime] \u001b[32mGET /health 200\u001b[0m 2ms')).toBe(
			'GET /health 200 2ms'
		);
		expect(displayRuntimeMessage('[sakala] batas tercapai')).toBe('[sakala] batas tercapai');
		expect(displayRuntimeMessage('x [runtime] y')).toBe('x [runtime] y');
	});
});

describe('runtimeLineHref', () => {
	it('opens the line in its deployment log', () => {
		expect(runtimeLineHref('p-1', { deployment_id: 'dep-1', sequence: 4410 })).toBe(
			'/projects/p-1/deployments/dep-1#L4410'
		);
	});
});

describe('groupRuntimeLinesByDay', () => {
	it('keeps the order and heads each local day once', () => {
		const now = new Date(2026, 11, 5, 15, 0);
		const days = groupRuntimeLinesByDay(
			[
				line(new Date(2026, 11, 5, 14, 58), 3),
				line(new Date(2026, 11, 5, 9, 0), 2),
				line(new Date(2026, 11, 4, 23, 0), 1),
				line(new Date(2026, 11, 1, 8, 0), 0)
			],
			now
		);

		expect(days.map((day) => [day.label, day.lines.map((item) => item.id)])).toEqual([
			['Hari ini', [3, 2]],
			['Kemarin', [1]],
			[expect.stringContaining('1 Des 2026'), [0]]
		]);
	});
});

describe('budgetNotice', () => {
	const day = { day: '2026-12-05', limit_bytes: 4194304 };

	it('stays quiet for an ordinary day', () => {
		expect(budgetNotice({ ...day, used_bytes: 120394, dropped_lines: 0 })).toBeNull();
	});

	it('warns from 80 percent', () => {
		expect(budgetNotice({ ...day, used_bytes: 3500000, dropped_lines: 0 })).toMatchObject({
			tone: 'info',
			title: 'Log hari ini 3,3 MB dari 4 MB'
		});
	});

	it('says how many lines were dropped, and until when, once the day is full', () => {
		const notice = budgetNotice({ ...day, used_bytes: 4194304, dropped_lines: 1520 });
		const reset = new Date(Date.UTC(2026, 11, 6)).toLocaleTimeString('id-ID', {
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		});

		expect(notice).toEqual({
			tone: 'warning',
			title: 'Batas log hari ini (4 MB) tercapai',
			detail: `1.520 baris baru tidak disimpan. Penyimpanan lanjut sampai pukul ${reset}.`
		});
	});

	it('ignores a budget of zero', () => {
		expect(budgetNotice({ ...day, limit_bytes: 0, used_bytes: 0, dropped_lines: 0 })).toBeNull();
	});
});

describe('runtimeLogFailure', () => {
	it('reads LOG_SEARCH_TOO_BROAD with its suggested window', () => {
		const error = new ApiError('Persempit.', 422, {}, undefined, {
			code: LOG_SEARCH_TOO_BROAD,
			details: { suggested_window_hours: 24 }
		});

		expect(runtimeLogFailure(error)).toEqual({
			kind: 'too_broad',
			message: 'Persempit.',
			suggestedHours: 24
		});
	});

	it('tells the flag off, a refused filter, a rate limit, and the network apart', () => {
		expect(runtimeLogFailure(new ApiError('', 404))).toEqual({ kind: 'unavailable' });
		expect(runtimeLogFailure(new ApiError('Format process salah.', 422))).toEqual({
			kind: 'invalid',
			message: 'Format process salah.'
		});
		expect(
			runtimeLogFailure(new ApiError('', 429, {}, undefined, { retryAfterSeconds: 12 }))
		).toEqual({
			kind: 'rate_limited',
			message: 'Terlalu banyak pencarian. Coba lagi dalam 12 detik.'
		});
		expect(runtimeLogFailure(new NetworkError())).toMatchObject({ kind: 'failed' });
		expect(runtimeLogFailure(new ApiError('', 500))).toMatchObject({ kind: 'failed' });
	});

	it('asks again only after a network or server error, once', () => {
		expect(retryRuntimeLogSearch(0, new ApiError('', 422))).toBe(false);
		expect(retryRuntimeLogSearch(0, new ApiError('', 503))).toBe(true);
		expect(retryRuntimeLogSearch(1, new NetworkError())).toBe(false);
	});
});

describe('runtimeLogSearchEnabled', () => {
	it('is on only when the limits say so', () => {
		expect(runtimeLogSearchEnabled(undefined)).toBe(false);
		expect(
			runtimeLogSearchEnabled({
				runtime_log_search: { enabled: true }
			} as Parameters<typeof runtimeLogSearchEnabled>[0])
		).toBe(true);
	});
});
