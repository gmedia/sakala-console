import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
import { ApiError } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import { getWorkspaceQuotas, getWorkspaceUsage, type UsageScope } from '$lib/api/resources/usage';
import { periodStart, type UsagePeriod } from './periods';

/** A refusal is an answer; asking again only keeps the skeleton up longer. */
function retryUsage(failureCount: number, error: unknown): boolean {
	if (error instanceof ApiError && error.status < 500 && error.status !== 408) return false;
	return failureCount < 1;
}

export function createWorkspaceQuotasQuery(scope: () => UsageScope, workspaceId: () => string) {
	return createQuery(() => {
		const id = workspaceId();
		return {
			queryKey:
				scope() === 'admin' ? queryKeys.admin.workspaceQuotas(id) : queryKeys.workspaces.quotas(id),
			queryFn: () => getWorkspaceQuotas(scope(), id),
			retry: retryUsage
		};
	});
}

/** Keeps the old period on screen while the next one loads, so the charts do not jump. */
export function createWorkspaceUsageQuery(
	scope: () => UsageScope,
	workspaceId: () => string,
	period: () => UsagePeriod,
	options: () => { enabled: boolean }
) {
	return createQuery(() => {
		const id = workspaceId();
		const days = period();
		return {
			queryKey:
				scope() === 'admin'
					? queryKeys.admin.workspaceUsage(id, days)
					: queryKeys.workspaces.usage(id, days),
			queryFn: () => getWorkspaceUsage(scope(), id, periodStart(days)),
			placeholderData: keepPreviousData,
			enabled: options().enabled,
			retry: retryUsage
		};
	});
}
