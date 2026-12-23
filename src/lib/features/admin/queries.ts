import { createInfiniteQuery, createQuery, keepPreviousData } from '@tanstack/svelte-query';
import { ApiError } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import type { QueryParams } from '$lib/api/resources/admin/common';
import { getAdminOverview } from '$lib/api/resources/admin/overview';
import {
	getAdminUser,
	getAdminWorkspace,
	listAdminUsers,
	listAdminWorkspaces,
	listLimitProfiles,
	getLimitProfile
} from '$lib/api/resources/admin/accounts';
import { getAdminProject, listAdminProjects } from '$lib/api/resources/admin/projects';
import {
	getAdminDeployment,
	getAdminDeploymentEvents,
	getAdminDeploymentLogs,
	getFailureSummary,
	listFailedDeployments
} from '$lib/api/resources/admin/deployments';
import {
	getAdminAgent,
	getAgentCommand,
	listAdminAgents,
	listAgentCommands
} from '$lib/api/resources/admin/agents';
import { listAdminFeedback, listAuditEvents } from '$lib/api/resources/admin/audit';
import {
	getAdminClassroom,
	getAdminSnapshotTotals,
	listAdminClassrooms,
	listAdminSnapshots
} from '$lib/api/resources/admin/classrooms';
import { getAbuseReport, listAbuseReports } from '$lib/api/resources/admin/abuse-reports';
import { listAdminCustomDomains } from '$lib/api/resources/admin/custom-domains';
import {
	listAdminCampusClaims,
	listInstitutionDomains
} from '$lib/api/resources/admin/institutions';
import type { DeploymentEvent } from '$lib/api/resources/deployment';

/** The API caches the overview for 60 seconds; the page reads it again every five minutes. */
export const OVERVIEW_REFRESH_MS = 5 * 60_000;

/**
 * 403 and 404 are answers, not hiccups: retrying them only keeps the skeleton up longer.
 * Everything else gets the console's one retry.
 */
function retryAdmin(failureCount: number, error: unknown): boolean {
	if (error instanceof ApiError && error.status < 500 && error.status !== 408) return false;
	return failureCount < 1;
}

/** A list keeps showing the previous page while the next one loads, so the table does not jump. */
function listQuery<T>(key: readonly unknown[], fn: () => Promise<T>) {
	return {
		queryKey: key,
		queryFn: fn,
		placeholderData: keepPreviousData,
		retry: retryAdmin
	};
}

export function createAdminOverviewQuery(params: () => QueryParams) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.overview(params()),
		queryFn: () => getAdminOverview(params()),
		placeholderData: keepPreviousData,
		refetchInterval: OVERVIEW_REFRESH_MS,
		retry: retryAdmin
	}));
}

/** A count from `meta.total` of a one-row page, for summary cards across the whole table. */
export function createAdminCountQuery(kind: 'agents' | 'feedback', params: () => QueryParams) {
	return createQuery(() => {
		const query = { ...params(), per_page: 1 };
		return {
			queryKey: kind === 'agents' ? queryKeys.admin.agents(query) : queryKeys.admin.feedback(query),
			queryFn: async () =>
				(kind === 'agents' ? await listAdminAgents(query) : await listAdminFeedback(query)).meta
					.total,
			retry: retryAdmin
		};
	});
}

export function createAdminUsersQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.users(params()), () => listAdminUsers(params()))
	);
}

export function createAdminUserQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.user(id()),
		queryFn: () => getAdminUser(id()),
		retry: retryAdmin
	}));
}

export function createAdminWorkspacesQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.workspaces(params()), () => listAdminWorkspaces(params()))
	);
}

export function createAdminWorkspaceQuery(id: () => string, enabled: () => boolean = () => true) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.workspace(id()),
		queryFn: () => getAdminWorkspace(id()),
		enabled: enabled(),
		retry: retryAdmin
	}));
}

export function createLimitProfilesQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.limitProfiles(params()), () => listLimitProfiles(params()))
	);
}

export function createLimitProfileQuery(id: () => string, enabled: () => boolean = () => true) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.limitProfile(id()),
		queryFn: () => getLimitProfile(id()),
		enabled: enabled(),
		retry: retryAdmin
	}));
}

/** Every profile for a picker. A hundred is the API's page limit and far above what exists. */
export function createLimitProfileOptionsQuery(enabled: () => boolean = () => true) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.limitProfiles({ per_page: 100 }),
		queryFn: () => listLimitProfiles({ per_page: 100 }),
		enabled: enabled(),
		retry: retryAdmin
	}));
}

export function createAdminProjectsQuery(
	params: () => QueryParams,
	enabled: () => boolean = () => true
) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.projects(params()), () => listAdminProjects(params())),
		enabled: enabled()
	}));
}

export function createAdminProjectQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.project(id()),
		queryFn: () => getAdminProject(id()),
		retry: retryAdmin
	}));
}

export function createFailedDeploymentsQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.failures(params()), () => listFailedDeployments(params()))
	);
}

export function createFailureSummaryQuery(params: () => QueryParams) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.failureSummary(params()),
		queryFn: () => getFailureSummary(params()),
		placeholderData: keepPreviousData,
		refetchInterval: OVERVIEW_REFRESH_MS,
		retry: retryAdmin
	}));
}

export function createAdminDeploymentQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.deployment(id()),
		queryFn: () => getAdminDeployment(id()),
		retry: retryAdmin
	}));
}

/** A finished deployment's timeline is short; this reads all of it, at most 50 pages of ten. */
export function createAdminDeploymentEventsQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.deploymentEvents(id()),
		queryFn: async () => {
			const events: DeploymentEvent[] = [];
			let cursor: string | undefined;
			for (let page = 0; page < 50; page++) {
				const response = await getAdminDeploymentEvents(id(), cursor);
				events.push(...response.data);
				if (!response.meta.next_cursor) break;
				cursor = response.meta.next_cursor;
			}
			return events;
		},
		retry: retryAdmin
	}));
}

/** Newest page first; older pages on request. */
export function createAdminDeploymentLogsQuery(id: () => string) {
	return createInfiniteQuery(() => ({
		queryKey: queryKeys.admin.deploymentLogs(id()),
		queryFn: ({ pageParam }: { pageParam: string | null }) =>
			getAdminDeploymentLogs(id(), pageParam ?? undefined),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.meta.next_cursor,
		retry: retryAdmin
	}));
}

export function createAdminAgentsQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.agents(params()), () => listAdminAgents(params()))
	);
}

export function createAdminAgentQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.agent(id()),
		queryFn: () => getAdminAgent(id()),
		retry: retryAdmin
	}));
}

export function createAgentCommandsQuery(id: () => string, params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.agentCommands(id(), params()), () =>
			listAgentCommands(id(), params())
		)
	);
}

export function createAgentCommandQuery(agentId: () => string, commandId: () => string | null) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.agentCommand(agentId(), commandId() ?? ''),
		queryFn: () => getAgentCommand(agentId(), commandId()!),
		enabled: commandId() !== null,
		retry: retryAdmin
	}));
}

export function createAdminFeedbackQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.feedback(params()), () => listAdminFeedback(params()))
	);
}

export function createAuditEventsQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.audit(params()), () => listAuditEvents(params()))
	);
}

/** Custom domains of every project (ADR-024); 404 while the server has them off. */
export function createAdminCustomDomainsQuery(params: () => QueryParams, enabled: () => boolean) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.customDomains(params()), () => listAdminCustomDomains(params())),
		enabled: enabled()
	}));
}

/** Campus email claims of every account (ADR-025); 404 while the server has them off. */
export function createAdminCampusClaimsQuery(params: () => QueryParams, enabled: () => boolean) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.campusClaims(params()), () => listAdminCampusClaims(params())),
		enabled: enabled()
	}));
}

/** Institution domains admins name or block (ADR-025); 404 while the server has them off. */
export function createInstitutionDomainsQuery(params: () => QueryParams, enabled: () => boolean) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.institutionDomains(params()), () =>
			listInstitutionDomains(params())
		),
		enabled: enabled()
	}));
}

/** Classes across hosts (ADR-026). The API keeps these on while Learn is off. */
export function createAdminClassroomsQuery(
	params: () => QueryParams,
	enabled: () => boolean = () => true
) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.classrooms(params()), () => listAdminClassrooms(params())),
		enabled: enabled()
	}));
}

export function createAdminClassroomQuery(id: () => string) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.classroom(id()),
		queryFn: () => getAdminClassroom(id()),
		enabled: Boolean(id()),
		retry: retryAdmin
	}));
}

export function createAdminSnapshotsQuery(params: () => QueryParams) {
	return createQuery(() =>
		listQuery(queryKeys.admin.snapshots(params()), () => listAdminSnapshots(params()))
	);
}

export function createAdminSnapshotTotalsQuery(params: () => QueryParams) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.snapshotTotals(params()),
		queryFn: () => getAdminSnapshotTotals(params()),
		retry: retryAdmin
	}));
}

/** Abuse reports and appeals; 404 while the server has them off. */
export function createAbuseReportsQuery(params: () => QueryParams, enabled: () => boolean) {
	return createQuery(() => ({
		...listQuery(queryKeys.admin.abuseReports(params()), () => listAbuseReports(params())),
		enabled: enabled()
	}));
}

/** One report. It is read again whenever the page is looked at, because two admins may work on it. */
export function createAbuseReportQuery(id: () => string, enabled: () => boolean) {
	return createQuery(() => ({
		queryKey: queryKeys.admin.abuseReport(id()),
		queryFn: () => getAbuseReport(id()),
		enabled: enabled(),
		refetchOnWindowFocus: 'always' as const,
		retry: retryAdmin
	}));
}
