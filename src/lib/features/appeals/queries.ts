import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import { rateLimitWait } from '$lib/api/rate-limit';
import {
	listProjectAppeals,
	sendProjectAppeal,
	type ProjectAppeal
} from '$lib/api/resources/appeals';
import { APPEAL_POLL_MS, isAppealUnavailable } from './presentation';

/** While a decision is due it asks once a minute; otherwise a read on focus is enough. */
export function appealPollInterval(
	appeals: readonly ProjectAppeal[] | undefined,
	error?: unknown
): number | false {
	const wait = rateLimitWait(error);
	if (wait !== undefined) return wait;
	return appeals?.some((appeal) => appeal.decision === null) ? APPEAL_POLL_MS : false;
}

export function createProjectAppealsQuery(projectId: () => string, enabled: () => boolean) {
	return createQuery(() => ({
		queryKey: queryKeys.appeals.list(projectId()),
		queryFn: () => listProjectAppeals(projectId()),
		enabled: Boolean(projectId()) && enabled(),
		// 403 and 404 are answers: asking again only repeats them.
		retry: (failureCount: number, error: unknown) =>
			!isAppealUnavailable(error) && failureCount < 2,
		refetchInterval: (query: { state: { data: ProjectAppeal[] | undefined; error: unknown } }) =>
			appealPollInterval(query.state.data, query.state.error)
	}));
}

export function createSendAppealMutation() {
	const queryClient = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ projectId, message }: { projectId: string; message: string }) =>
			sendProjectAppeal(projectId, message),
		// Either way: a refusal means that the page was out of date, and a lost answer that only a
		// fresh list says whether the appeal arrived.
		onSettled: (_data, _error, input) =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.appeals.list(input.projectId) }),
				queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(input.projectId) })
			])
	}));
}
