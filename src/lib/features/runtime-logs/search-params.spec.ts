import { describe, expect, it } from 'vitest';
import { nextSearch } from '$lib/features/admin/url-state';
import {
	CLEAR_FILTERS_PATCH,
	WIDEST_WINDOW_CLOCK_MARGIN_MS,
	hasNarrowingFilters,
	readRuntimeLogFilters,
	suggestedWindow,
	toRuntimeLogSearch,
	windowPatch
} from './search-params';

const read = (search: string) => readRuntimeLogFilters(new URLSearchParams(search));
const NOW = Date.parse('2026-12-05T08:00:00Z');
const HOUR = 3_600_000;

describe('readRuntimeLogFilters', () => {
	it('opens on the last 24 hours of everything', () => {
		expect(read('')).toEqual({
			query: '',
			window: '24h',
			since: null,
			until: null,
			process: '',
			stream: ''
		});
	});

	it('reads a shared search', () => {
		expect(read('q=+ECONNREFUSED+&window=7d&process=queue&stream=stderr')).toEqual({
			query: 'ECONNREFUSED',
			window: '7d',
			since: null,
			until: null,
			process: 'queue',
			stream: 'stderr'
		});
		expect(read('process=web').process).toBe('web');
	});

	it('drops what the API would refuse, instead of failing the page', () => {
		const filters = read(`q=${'x'.repeat(250)}&window=30d&process=Bad%20Name&stream=stdin`);

		expect(filters.query).toHaveLength(200);
		expect(filters.window).toBe('24h');
		expect(filters.process).toBe('');
		expect(filters.stream).toBe('');
		expect(read(`process=${'a'.repeat(31)}`).process).toBe('');
	});

	it('reads the start the uptime email links with, and an end only after it', () => {
		expect(read('since=2026-12-05T07:46:00Z').since).toBe('2026-12-05T07:46:00.000Z');
		expect(read('since=kemarin').since).toBeNull();
		expect(read('since=2026-12-05T07:46:00Z&until=2026-12-05T08:00:00Z').until).toBe(
			'2026-12-05T08:00:00.000Z'
		);
		expect(read('since=2026-12-05T07:46:00Z&until=2026-12-05T07:00:00Z').until).toBeNull();
		expect(read('until=2026-12-05T08:00:00Z').until).toBeNull();
	});
});

describe('toRuntimeLogSearch', () => {
	it('counts a preset window back from now', () => {
		expect(toRuntimeLogSearch(read('window=1h&q=err'), NOW)).toEqual({
			q: 'err',
			since: new Date(NOW - HOUR).toISOString(),
			until: undefined,
			process: undefined,
			stream: undefined
		});
	});

	it('starts the widest window a little later, so clocks apart never pass 7 days', () => {
		const { since } = toRuntimeLogSearch(read('window=7d'), NOW);

		expect(NOW - Date.parse(since as string)).toBe(7 * 24 * HOUR - WIDEST_WINDOW_CLOCK_MARGIN_MS);
	});

	it('keeps a start from a link as it is', () => {
		expect(
			toRuntimeLogSearch(read('since=2026-12-05T07:46:00Z&window=1h&process=web'), NOW)
		).toMatchObject({ since: '2026-12-05T07:46:00.000Z', until: undefined, process: 'web' });
	});
});

describe('address changes', () => {
	it('drops a start from a link when a window is picked, and leaves the default out', () => {
		const current = new URLSearchParams('since=2026-12-05T07:46:00Z&q=err');

		expect(nextSearch(current, windowPatch('7d'))).toBe('?q=err&window=7d');
		expect(nextSearch(new URLSearchParams('window=7d'), windowPatch('24h'))).toBe('');
	});

	it('clears every filter at once', () => {
		const current = new URLSearchParams('q=err&window=1h&process=queue&stream=stderr&since=x');

		expect(nextSearch(current, CLEAR_FILTERS_PATCH)).toBe('');
	});

	it('tells a narrowed search from a plain one', () => {
		expect(hasNarrowingFilters(read('window=7d'))).toBe(false);
		expect(hasNarrowingFilters(read('stream=stderr'))).toBe(true);
	});
});

describe('suggestedWindow', () => {
	it('offers the widest preset within the suggestion that is narrower than the search', () => {
		expect(suggestedWindow(24, read('window=7d'))).toBe('24h');
		expect(suggestedWindow(24, read('since=2026-12-01T00:00:00Z'))).toBe('24h');
		expect(suggestedWindow(24, read(''))).toBe('1h');
		expect(suggestedWindow(24, read('window=1h'))).toBeNull();
	});
});
