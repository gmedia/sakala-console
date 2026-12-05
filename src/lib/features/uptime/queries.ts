import { createQuery } from '@tanstack/svelte-query';
import { rateLimitWait } from '$lib/api/rate-limit';
import { getProjectUptime } from '$lib/api/resources/uptime';
import { projectKeys } from '$lib/features/projects/queries';
import { UPTIME_POLL_MS, isUptimeOff } from './presentation';

export const projectUptimeKey = (projectId: string) =>
	[...projectKeys.detail(projectId), 'uptime'] as const;

/** Stops asking after a 404 (the feature went off) and waits out a rate limit. */
export function resolveUptimePollInterval(error: unknown): number | false {
	if (isUptimeOff(error)) return false;
	return rateLimitWait(error) ?? UPTIME_POLL_MS;
}

/**
 * The project's uptime, re-read every minute while the page is open; TanStack Query pauses the
 * interval while the tab is hidden. A 404 is an answer, not a hiccup, so it is not retried.
 */
export function createProjectUptimeQuery(projectId: () => string, enabled: () => boolean) {
	return createQuery(() => ({
		queryKey: projectUptimeKey(projectId()),
		queryFn: () => getProjectUptime(projectId()),
		enabled: Boolean(projectId()) && enabled(),
		retry: (failureCount: number, error: unknown) => !isUptimeOff(error) && failureCount < 1,
		refetchInterval: (query: { state: { error: unknown } }) =>
			resolveUptimePollInterval(query.state.error)
	}));
}
