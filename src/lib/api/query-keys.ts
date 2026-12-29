import type { GetInstallationRepositoriesParams } from './resources/github';
import type { NotificationListParams } from './resources/notifications';
import type { ProjectsQueryParams } from './resources/projects';
import type { QueryParams } from './resources/admin/common';
import type { QueryKey } from '@tanstack/svelte-query';

export const queryKeys = {
	auth: {
		currentUser: ['auth', 'currentUser'] as const,
		options: ['auth', 'options'] as const,
		/** Each legal document as it stands with this account. */
		legalAcceptance: ['auth', 'legal-acceptance'] as const,
		/** Whether the account uses two-factor authentication; never a secret or a code. */
		twoFactor: ['auth', 'two-factor'] as const,
		/** The login on this session that waits for its second step. */
		twoFactorChallenge: ['auth', 'two-factor-challenge'] as const
	},
	projects: {
		all: ['projects'] as const,
		lists: ['projects', 'list'] as const,
		list: (params: ProjectsQueryParams) => [...queryKeys.projects.lists, params] as const,
		detail: (projectId: string) => ['projects', 'detail', projectId] as const
	},
	deployments: {
		all: ['deployments'] as const,
		detail: (projectId: string, deploymentId: string) =>
			[...queryKeys.deployments.all, 'detail', projectId, deploymentId] as const,
		events: (projectId: string, deploymentId: string) =>
			[...queryKeys.deployments.all, 'events', projectId, deploymentId] as const,
		logs: (deploymentId: string) => ['deployments', 'logs', deploymentId] as const,
		logsTail: (deploymentId: string) => ['deployments', 'logs-tail', deploymentId] as const
	},
	notifications: {
		all: ['notifications'] as const,
		list: (params: NotificationListParams) => ['notifications', 'list', params] as const,
		unreadCount: ['notifications', 'unread-count'] as const,
		preferences: ['notification-preferences'] as const
	},
	/** Every workspace read starts with `workspaces`, so a membership change refreshes them at once. */
	workspaces: {
		all: ['workspaces'] as const,
		list: ['workspaces', 'list'] as const,
		members: (workspaceId: string) => ['workspaces', 'members', workspaceId] as const,
		invitations: (workspaceId: string) => ['workspaces', 'invitations', workspaceId] as const,
		myInvitations: ['workspaces', 'my-invitations'] as const,
		/** One workspace's databases; the detail keys sit under it, so invalidating it refreshes both. */
		databases: (workspaceId: string) => ['workspaces', 'databases', workspaceId] as const,
		database: (workspaceId: string, databaseId: string) =>
			['workspaces', 'databases', workspaceId, databaseId] as const,
		/** The newest export of a database. Never holds a download link. */
		databaseExport: (workspaceId: string, databaseId: string) =>
			['workspaces', 'databases', workspaceId, databaseId, 'export'] as const,
		/** One workspace's buckets, with the detail keys under it, like databases. */
		buckets: (workspaceId: string) => ['workspaces', 'buckets', workspaceId] as const,
		bucket: (workspaceId: string, bucketId: string) =>
			['workspaces', 'buckets', workspaceId, bucketId] as const,
		/** One workspace's Valkey stores, with the detail keys under it, like buckets. */
		valkeys: (workspaceId: string) => ['workspaces', 'valkeys', workspaceId] as const,
		valkey: (workspaceId: string, valkeyId: string) =>
			['workspaces', 'valkeys', workspaceId, valkeyId] as const,
		/** A host team's classes (ADR-026); leaving or deleting the team drops them with it. */
		classrooms: (workspaceId: string) => ['workspaces', 'classrooms', workspaceId] as const,
		/** Current use against each limit, and what was metered over a period of that many days. */
		quotas: (workspaceId: string) => ['workspaces', 'quotas', workspaceId] as const,
		usage: (workspaceId: string, days: number) =>
			['workspaces', 'usage', workspaceId, days] as const,
		/** Under `pilot-limits`, so invalidating that prefix still refreshes every workspace's limits. */
		limits: (workspaceId: string | null) => ['pilot-limits', workspaceId ?? 'personal'] as const
	},
	/**
	 * One invitation behind a link. Outside `workspaces` on purpose: accepting refreshes every
	 * workspace read, and reading this one again would only answer that it was accepted.
	 */
	workspaceInvitation: (id: string, token: string | null) =>
		['workspace-invitation', id, token] as const,
	github: {
		all: ['github'] as const,
		installations: () => ['github', 'installations'] as const,
		repositories: (installationId: string, params?: GetInstallationRepositoriesParams) =>
			params
				? (['github', 'repositories', installationId, params] as const)
				: (['github', 'repositories', installationId] as const),
		branches: (source: string) => ['github', 'branches', source] as const
	},
	/** Every admin read starts with `admin`, so an admin change refreshes them all at once. */
	admin: {
		all: ['admin'] as const,
		overview: (params: QueryParams) => ['admin', 'overview', params] as const,
		users: (params: QueryParams) => ['admin', 'users', params] as const,
		user: (id: string) => ['admin', 'user', id] as const,
		workspaces: (params: QueryParams) => ['admin', 'workspaces', params] as const,
		workspace: (id: string) => ['admin', 'workspace', id] as const,
		workspaceQuotas: (id: string) => ['admin', 'workspace-quotas', id] as const,
		workspaceUsage: (id: string, days: number) => ['admin', 'workspace-usage', id, days] as const,
		limitProfiles: (params: QueryParams) => ['admin', 'limit-profiles', params] as const,
		limitProfile: (id: string) => ['admin', 'limit-profile', id] as const,
		projects: (params: QueryParams) => ['admin', 'projects', params] as const,
		project: (id: string) => ['admin', 'project', id] as const,
		failures: (params: QueryParams) => ['admin', 'failures', params] as const,
		failureSummary: (params: QueryParams) => ['admin', 'failure-summary', params] as const,
		deployment: (id: string) => ['admin', 'deployment', id] as const,
		deploymentEvents: (id: string) => ['admin', 'deployment-events', id] as const,
		deploymentLogs: (id: string) => ['admin', 'deployment-logs', id] as const,
		agents: (params: QueryParams) => ['admin', 'agents', params] as const,
		agent: (id: string) => ['admin', 'agent', id] as const,
		agentCommands: (id: string, params: QueryParams) =>
			['admin', 'agent-commands', id, params] as const,
		agentCommand: (agentId: string, commandId: string) =>
			['admin', 'agent-command', agentId, commandId] as const,
		feedback: (params: QueryParams) => ['admin', 'feedback', params] as const,
		audit: (params: QueryParams) => ['admin', 'audit', params] as const,
		customDomains: (params: QueryParams) => ['admin', 'custom-domains', params] as const,
		abuseReports: (params: QueryParams) => ['admin', 'abuse-reports', params] as const,
		abuseReport: (id: string) => ['admin', 'abuse-report', id] as const,
		campusClaims: (params: QueryParams) => ['admin', 'campus-claims', params] as const,
		institutionDomains: (params: QueryParams) => ['admin', 'institution-domains', params] as const,
		classrooms: (params: QueryParams) => ['admin', 'classrooms', params] as const,
		classroom: (id: string) => ['admin', 'classroom', id] as const,
		snapshots: (params: QueryParams) => ['admin', 'assignment-snapshots', params] as const,
		snapshotTotals: (params: QueryParams) =>
			['admin', 'assignment-snapshot-totals', params] as const
	},
	/**
	 * A project's worker processes and schedules (ADR-022). Everything about one project starts with
	 * `['workloads', projectId]`, and a schedule's runs and their output sit under the schedule.
	 */
	workloads: {
		project: (projectId: string) => ['workloads', projectId] as const,
		processes: (projectId: string) => ['workloads', projectId, 'processes'] as const,
		schedules: (projectId: string) => ['workloads', projectId, 'schedules'] as const,
		schedule: (projectId: string, scheduleId: string) =>
			['workloads', projectId, 'schedules', scheduleId] as const,
		runs: (projectId: string, scheduleId: string) =>
			['workloads', projectId, 'schedules', scheduleId, 'runs'] as const,
		runLogs: (projectId: string, scheduleId: string, runId: string) =>
			['workloads', projectId, 'schedules', scheduleId, 'run-logs', runId] as const
	},
	/** Appeals against a project's suspension, for the people who manage it. */
	appeals: {
		list: (projectId: string) => ['appeals', projectId] as const
	},
	/** A project's custom domains (ADR-024). */
	customDomains: {
		list: (projectId: string) => ['custom-domains', projectId] as const
	},
	/**
	 * One class (ADR-026) and what hangs off it, read by its staff. Every key starts with the class's
	 * detail key, so invalidating that one refreshes them all.
	 */
	classrooms: {
		all: ['classrooms'] as const,
		detail: (classroomId: string) => ['classrooms', classroomId] as const,
		joinLink: (classroomId: string) => ['classrooms', classroomId, 'join-link'] as const,
		/** The calling teacher's end-of-class survey. */
		survey: (classroomId: string) => ['classrooms', classroomId, 'survey'] as const,
		/** Deadline snapshots of the class's assignments. */
		snapshots: (classroomId: string) => ['classrooms', classroomId, 'snapshots'] as const,
		staff: (classroomId: string) => ['classrooms', classroomId, 'staff'] as const,
		/** Every page and filter of the roster. */
		participantsAll: (classroomId: string) => ['classrooms', classroomId, 'participants'] as const,
		participants: (classroomId: string, page: number, perPage: number, status: string) =>
			['classrooms', classroomId, 'participants', { page, perPage, status }] as const,
		/** The class's assignments, for its staff. */
		assignments: (classroomId: string) => ['classrooms', classroomId, 'assignments'] as const,
		/** The signed-in participant's assignments with their own progress. */
		myAssignments: (classroomId: string) =>
			['classrooms', classroomId, 'me', 'assignments'] as const
	},
	/**
	 * One assignment (ADR-026, slice A3) and what hangs off it. Every key starts with the detail key,
	 * so invalidating that one refreshes the summary, the participants, and the checks too.
	 */
	assignments: {
		all: ['assignments'] as const,
		detail: (assignmentId: string) => ['assignments', assignmentId] as const,
		summary: (assignmentId: string) => ['assignments', assignmentId, 'summary'] as const,
		participantsAll: (assignmentId: string) =>
			['assignments', assignmentId, 'participants'] as const,
		participants: (assignmentId: string, page: number, perPage: number, status: string) =>
			['assignments', assignmentId, 'participants', { page, perPage, status }] as const,
		participant: (assignmentId: string, enrollmentId: string) =>
			['assignments', assignmentId, 'participants', 'one', enrollmentId] as const,
		participantChecks: (assignmentId: string, enrollmentId: string) =>
			['assignments', assignmentId, 'checks', enrollmentId] as const,
		submission: (assignmentId: string) => ['assignments', assignmentId, 'submission'] as const,
		submissionChecks: (assignmentId: string) =>
			['assignments', assignmentId, 'submission', 'checks'] as const
	},
	/**
	 * The public side of a class link. Read once: the token either works or it does not, and the
	 * API limits these reads per IP.
	 */
	classroomInvite: (token: string) => ['classroom-invite', token] as const,
	/** The signed-in account's campus email verification (ADR-025). */
	campusVerification: ['campus-verification'] as const,
	domainPreview: (name: string) => ['domain-preview', name] as const,
	regions: ['regions'] as const,
	pilotLimits: ['pilot-limits'] as const,
	/** The account's personal access tokens (api #130); never holds a plaintext token. */
	apiTokens: ['api-tokens'] as const
};

/**
 * The workspace a read belongs to, or `null` for a read that spans workspaces or has none. Leaving
 * a team, deleting it, or losing access to it drops exactly these reads, so nothing asks the API
 * about that workspace again.
 */
export function workspaceIdOfQueryKey(key: QueryKey): string | null {
	const [root, kind, scope] = key;
	if (
		root === 'workspaces' &&
		(kind === 'members' ||
			kind === 'invitations' ||
			kind === 'databases' ||
			kind === 'buckets' ||
			kind === 'valkeys' ||
			kind === 'classrooms' ||
			kind === 'quotas' ||
			kind === 'usage')
	) {
		return typeof scope === 'string' && scope ? scope : null;
	}
	if (root === 'pilot-limits') {
		return typeof kind === 'string' && kind !== 'personal' ? kind : null;
	}
	if (root === 'projects' && kind === 'list' && scope && typeof scope === 'object') {
		const workspaceId = (scope as { workspace_id?: unknown }).workspace_id;
		return typeof workspaceId === 'string' && workspaceId ? workspaceId : null;
	}
	return null;
}
