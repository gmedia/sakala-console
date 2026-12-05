import { createInfiniteQuery } from '@tanstack/svelte-query';
import {
	searchRuntimeLogs,
	type RuntimeLogPage,
	type RuntimeLogSearch
} from '$lib/api/resources/runtime-logs';
import { projectKeys } from '$lib/features/projects/queries';
import { RUNTIME_LOG_MAX_PAGES, retryRuntimeLogSearch } from './presentation';
import { toRuntimeLogSearch, type RuntimeLogFilters } from './search-params';

export const runtimeLogsKey = (projectId: string, filters: RuntimeLogFilters) =>
	[...projectKeys.detail(projectId), 'runtime-logs', filters] as const;

/** The next older page: the same filters, and the window the first page actually searched. */
type PageParam = Pick<RuntimeLogSearch, 'cursor' | 'since' | 'until'> | null;

export function nextRuntimeLogPage(page: RuntimeLogPage): PageParam | undefined {
	const cursor = page.meta.next_cursor;
	if (!cursor) return undefined;
	return { cursor, since: page.meta.window.since, until: page.meta.window.until };
}

/**
 * One search, newest first, a page at a time. Nothing polls: a search is a snapshot, and "Muat
 * ulang" reads it again with the window moved to now. The API allows 30 searches a minute per
 * user (`throttle:log-search`), so a refusal is never retried.
 */
export function createRuntimeLogsQuery(
	projectId: () => string,
	filters: () => RuntimeLogFilters,
	enabled: () => boolean
) {
	return createInfiniteQuery(() => {
		const id = projectId();
		const current = filters();
		return {
			queryKey: runtimeLogsKey(id, current),
			queryFn: ({ pageParam }: { pageParam: PageParam }) => {
				const search = toRuntimeLogSearch(current, Date.now());
				return searchRuntimeLogs(id, pageParam ? { ...search, ...pageParam } : search);
			},
			initialPageParam: null as PageParam,
			getNextPageParam: (page: RuntimeLogPage, pages: RuntimeLogPage[]) =>
				pages.length >= RUNTIME_LOG_MAX_PAGES ? undefined : nextRuntimeLogPage(page),
			enabled: Boolean(id) && enabled(),
			retry: retryRuntimeLogSearch,
			// A search shows what was there when it ran; switching tabs and back keeps it.
			staleTime: Infinity
		};
	});
}
