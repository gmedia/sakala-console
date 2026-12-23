import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { ApiError } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import {
	assignAdminUserLimitProfile,
	assignAdminWorkspaceLimitProfile,
	createLimitProfile,
	deleteLimitProfile,
	resetAdminUserTwoFactor,
	updateAdminUserRole,
	updateAdminUserTeamLimit,
	updateLimitProfile,
	type LimitProfileFields
} from '$lib/api/resources/admin/accounts';
import {
	controlAdminProject,
	type ProjectControlAction,
	type ProjectControlRequest
} from '$lib/api/resources/admin/projects';
import { provisionAgent, revokeAgent, rotateAgentToken } from '$lib/api/resources/admin/agents';
import { updateAdminFeedbackStatus, type FeedbackStatus } from '$lib/api/resources/admin/audit';
import type { WithReason } from '$lib/api/resources/admin/common';
import {
	appointAdminClassroomTeacher,
	endAdminClassroom,
	reopenAdminClassroom,
	revokeAdminClassroomStaff
} from '$lib/api/resources/admin/classrooms';
import {
	disableAdminCustomDomain,
	enableAdminCustomDomain
} from '$lib/api/resources/admin/custom-domains';
import {
	allowAdminCampusReclaim,
	revokeAdminCampusClaim,
	saveInstitutionDomain,
	updateInstitutionDomain,
	type InstitutionDomainChange
} from '$lib/api/resources/admin/institutions';

/**
 * Every admin change refreshes every admin read. One change touches several views at once (a
 * project's status shows in the list, the detail, the overview, and the audit log), and admin
 * pages are few and light, so a precise invalidation map would only be a place for bugs to hide.
 */
function createAdminMutation<TVariables, TResult>(
	mutationFn: (variables: TVariables) => Promise<TResult>,
	options: { keepResult?: boolean; refreshOnConflict?: boolean } = {}
) {
	const queryClient = useQueryClient();
	return createMutation(() => ({
		mutationFn,
		// A token must not outlive the dialog that shows it, so its result is dropped at once.
		gcTime: options.keepResult === false ? 0 : undefined,
		onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.admin.all }),
		// Refused because the page shows a state that has changed since it was read.
		onError: (error: Error) => {
			if (options.refreshOnConflict && error instanceof ApiError && error.status === 409) {
				void queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
			}
		}
	}));
}

export function createProjectControlMutation() {
	return createAdminMutation(
		(input: { id: string; action: ProjectControlAction } & ProjectControlRequest) =>
			controlAdminProject(input.id, input.action, input)
	);
}

export function createUserRoleMutation() {
	return createAdminMutation((input: WithReason & { id: number; role: 'user' | 'admin' }) =>
		updateAdminUserRole(input.id, { role: input.role, reason: input.reason })
	);
}

export function createResetTwoFactorMutation() {
	return createAdminMutation(
		(input: WithReason & { id: number }) =>
			resetAdminUserTwoFactor(input.id, { reason: input.reason }),
		{ refreshOnConflict: true }
	);
}

export function createUserTeamLimitMutation() {
	return createAdminMutation((input: WithReason & { id: number; max_owned_teams: number | null }) =>
		updateAdminUserTeamLimit(input.id, {
			max_owned_teams: input.max_owned_teams,
			reason: input.reason
		})
	);
}

export function createAssignLimitProfileMutation() {
	return createAdminMutation(
		(
			input: WithReason & {
				target: { kind: 'user'; id: number } | { kind: 'workspace'; id: string };
				limit_profile_id: string | null;
			}
		) => {
			const body = { limit_profile_id: input.limit_profile_id, reason: input.reason };
			return input.target.kind === 'user'
				? assignAdminUserLimitProfile(input.target.id, body)
				: assignAdminWorkspaceLimitProfile(input.target.id, body);
		}
	);
}

export function createSaveLimitProfileMutation() {
	return createAdminMutation(
		(input: WithReason & { id: string | null; fields: Partial<LimitProfileFields> }) =>
			input.id === null
				? createLimitProfile({ ...(input.fields as LimitProfileFields), reason: input.reason })
				: updateLimitProfile(input.id, { ...input.fields, reason: input.reason })
	);
}

export function createDeleteLimitProfileMutation() {
	return createAdminMutation((input: WithReason & { id: string }) =>
		deleteLimitProfile(input.id, { reason: input.reason })
	);
}

export function createProvisionAgentMutation() {
	return createAdminMutation(
		(input: WithReason & { name: string; description: string | null }) => provisionAgent(input),
		{ keepResult: false }
	);
}

export function createRotateAgentMutation() {
	return createAdminMutation(
		(input: WithReason & { id: string }) => rotateAgentToken(input.id, { reason: input.reason }),
		{ keepResult: false }
	);
}

export function createRevokeAgentMutation() {
	return createAdminMutation((input: WithReason & { id: string }) =>
		revokeAgent(input.id, { reason: input.reason })
	);
}

export function createFeedbackStatusMutation() {
	return createAdminMutation((input: WithReason & { id: string; status: FeedbackStatus }) =>
		updateAdminFeedbackStatus(input.id, { status: input.status, reason: input.reason })
	);
}

/** Disable with a reason the project's people are told, or lift an admin's disable (ADR-024). */
export function createCustomDomainControlMutation() {
	return createAdminMutation(
		(
			input: { id: string; action: 'disable'; reason: string } | { id: string; action: 'enable' }
		) =>
			input.action === 'disable'
				? disableAdminCustomDomain(input.id, input.reason)
				: enableAdminCustomDomain(input.id)
	);
}

/** Revoke a campus claim, or let its account claim the address again (ADR-025). */
export function createCampusClaimControlMutation() {
	return createAdminMutation(
		(input: WithReason & { id: string; action: 'revoke' | 'allow-reclaim' }) =>
			input.action === 'revoke'
				? revokeAdminCampusClaim(input.id, input.reason)
				: allowAdminCampusReclaim(input.id, input.reason)
	);
}

/** Create or update an institution domain: `id` null posts by domain, an id patches that row. */
export function createSaveInstitutionDomainMutation() {
	return createAdminMutation(
		(input: InstitutionDomainChange & { id: string | null; domain?: string }) => {
			const { id, domain, ...change } = input;
			return id === null
				? saveInstitutionDomain({ ...change, domain: domain ?? '' })
				: updateInstitutionDomain(id, change);
		}
	);
}

export type AdminClassroomAction =
	| { action: 'end' }
	| { action: 'reopen'; ends_at: string }
	| { action: 'appoint'; user_id: number }
	| { action: 'revoke'; staff_id: string };

/** End, reopen, appoint a teacher, or take staff off a class (ADR-026); every one with a reason. */
export function createAdminClassroomMutation() {
	return createAdminMutation((input: WithReason & { id: string } & AdminClassroomAction) => {
		const { id, reason } = input;
		switch (input.action) {
			case 'end':
				return endAdminClassroom(id, { reason });
			case 'reopen':
				return reopenAdminClassroom(id, { reason, ends_at: input.ends_at });
			case 'appoint':
				return appointAdminClassroomTeacher(id, { reason, user_id: input.user_id });
			case 'revoke':
				return revokeAdminClassroomStaff(id, input.staff_id, { reason });
		}
	});
}
