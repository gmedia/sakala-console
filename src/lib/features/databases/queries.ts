import { createQuery } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import { getDatabaseExportState } from '$lib/api/resources/database-exports';
import { getDatabase, listDatabases } from '$lib/api/resources/databases';
import { listRegions } from '$lib/api/resources/regions';
import { isExportsOff, resolveExportPollInterval } from './exports';
import { resolveDatabasePollInterval } from './presentation';

/** A workspace's databases, polled only while the node creates or drops one of them. */
export function createDatabasesQuery(
	workspaceId: () => string | null,
	options: () => { enabled?: boolean } = () => ({})
) {
	return createQuery(() => {
		const id = workspaceId();
		return {
			queryKey: queryKeys.workspaces.databases(id ?? ''),
			queryFn: () => listDatabases(id ?? ''),
			enabled: Boolean(id) && (options().enabled ?? true),
			refetchInterval: (query) => resolveDatabasePollInterval(query.state.data)
		};
	});
}

export function createDatabaseQuery(workspaceId: () => string | null, databaseId: () => string) {
	return createQuery(() => {
		const id = workspaceId();
		const database = databaseId();
		return {
			queryKey: queryKeys.workspaces.database(id ?? '', database),
			queryFn: () => getDatabase(id ?? '', database),
			enabled: Boolean(id) && Boolean(database),
			// A database that is gone stays gone; asking again only repeats the 404.
			retry: false,
			refetchInterval: (query) =>
				resolveDatabasePollInterval(query.state.data ? [query.state.data] : undefined)
		};
	});
}

/**
 * The newest export of a database, re-read only while it waits or runs, and when someone comes back
 * to the tab. `enabled` has to rule out viewers, whom the API refuses. `poll: false` is for a second
 * reader on the same page, so the two do not ask twice.
 */
export function createDatabaseExportQuery(
	workspaceId: () => string,
	databaseId: () => string,
	options: () => { enabled: boolean; poll?: boolean }
) {
	return createQuery(() => {
		const { enabled, poll = true } = options();
		return {
			queryKey: queryKeys.workspaces.databaseExport(workspaceId(), databaseId()),
			queryFn: () => getDatabaseExportState(workspaceId(), databaseId()),
			enabled,
			retry: (failureCount: number, error: unknown) => !isExportsOff(error) && failureCount < 1,
			meta: { notFoundMeansOff: true },
			refetchOnWindowFocus: true,
			refetchInterval: (query) =>
				poll && resolveExportPollInterval(query.state.data, query.state.error)
		};
	});
}

/** The regions rarely change during a visit. */
export function createRegionsQuery(enabled: () => boolean = () => true) {
	return createQuery(() => ({
		queryKey: queryKeys.regions,
		queryFn: listRegions,
		staleTime: 5 * 60_000,
		enabled: enabled()
	}));
}
