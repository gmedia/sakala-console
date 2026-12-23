import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { ApiError } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import { logout, submitTwoFactorChallenge, type CurrentUser } from '$lib/api/resources/auth';
import {
	confirmIdentity,
	confirmTwoFactorEnrolment,
	disableTwoFactor,
	getTwoFactorChallenge,
	getTwoFactorStatus,
	regenerateRecoveryCodes,
	startTwoFactorEnrolment,
	type IdentityProof,
	type TwoFactorEnrolment,
	type TwoFactorProof,
	type TwoFactorStatus
} from '$lib/api/resources/two-factor';
import { forgetSession, noteTwoFactorDisabled } from '$lib/features/auth/session-notice';
import { openWorkspacesAfterEnrolment } from '$lib/features/workspaces/closure';
import { disconnectEcho } from '$lib/realtime/echo';
import { toPendingChallenge } from './challenge';
import { expectCodes } from './unseen-codes';

/*
 * Codes, passwords, secrets, and recovery codes never enter TanStack Query, which would keep them
 * in its cache for minutes: what is sent is read when the request starts (`read`), and what is
 * shown once is handed straight to the component (`reveal`), whose state is its only copy.
 */

/** The login waiting on this session. An answer the login form already had is used as it is. */
export function createTwoFactorChallengeQuery() {
	return createQuery(() => ({
		queryKey: queryKeys.auth.twoFactorChallenge,
		queryFn: async () => toPendingChallenge(await getTwoFactorChallenge()),
		// No refetch may move the end of a login that is being answered.
		staleTime: Infinity,
		refetchOnReconnect: false,
		retry: (failureCount: number, error: Error) =>
			!(error instanceof ApiError && error.status < 500) && failureCount < 1
	}));
}

export function createTwoFactorChallengeMutation(read: () => TwoFactorProof) {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: () => submitTwoFactorChallenge(read()),
		onSuccess: (user) => {
			client.removeQueries({ queryKey: queryKeys.auth.twoFactorChallenge });
			client.setQueryData(queryKeys.auth.currentUser, user);
		}
	}));
}

/** Gives up the waiting login. The API drops it on logout, although nobody is signed in yet. */
export function createCancelChallengeMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: logout,
		meta: { handlesUnauthenticated: true },
		onSettled: () => client.removeQueries({ queryKey: queryKeys.auth.twoFactorChallenge })
	}));
}

/** `404` comes from an API without two-factor authentication, and does not get better by asking. */
export function createTwoFactorStatusQuery(enabled: () => boolean = () => true) {
	return createQuery(() => ({
		queryKey: queryKeys.auth.twoFactor,
		queryFn: getTwoFactorStatus,
		enabled: enabled(),
		retry: false
	}));
}

function useRefreshStatus() {
	const client = useQueryClient();
	return () => client.invalidateQueries({ queryKey: queryKeys.auth.twoFactor });
}

/** The account, and which set of recovery codes it has, as last read. */
function useCodeSet() {
	const client = useQueryClient();
	return () => ({
		userId: client.getQueryData<CurrentUser>(queryKeys.auth.currentUser)?.id,
		generatedAt:
			client.getQueryData<TwoFactorStatus>(queryKeys.auth.twoFactor)?.recovery_codes_generated_at ??
			null
	});
}

export function createStartEnrolmentMutation(reveal: (enrolment: TwoFactorEnrolment) => void) {
	const refresh = useRefreshStatus();
	return createMutation(() => ({
		mutationFn: async () => reveal(await startTwoFactorEnrolment()),
		// Refused because another tab turned it on, or the server stopped offering it.
		onError: refresh
	}));
}

export function createConfirmEnrolmentMutation(
	read: () => string,
	reveal: (codes: string[]) => void
) {
	const client = useQueryClient();
	const refresh = useRefreshStatus();
	const codeSet = useCodeSet();
	return createMutation(() => ({
		mutationFn: async () =>
			reveal(await expectCodes(codeSet(), () => confirmTwoFactorEnrolment(read()))),
		// Known without asking, so the admin area and the teams that require it are open even when
		// reading them again fails.
		onSuccess: () => {
			client.setQueryData<TwoFactorStatus>(
				queryKeys.auth.twoFactor,
				(status) => status && { ...status, enabled: true }
			);
			openWorkspacesAfterEnrolment(client);
		},
		onSettled: refresh
	}));
}

export function createRegenerateCodesMutation(reveal: (codes: string[]) => void) {
	const refresh = useRefreshStatus();
	const codeSet = useCodeSet();
	return createMutation(() => ({
		mutationFn: async () => reveal(await expectCodes(codeSet(), regenerateRecoveryCodes)),
		onSettled: refresh
	}));
}

/** Turning it off ends this session as well, so the login page takes over and says why. */
export function createDisableTwoFactorMutation() {
	const client = useQueryClient();
	const refresh = useRefreshStatus();
	return createMutation(() => ({
		mutationFn: disableTwoFactor,
		onSuccess: () => {
			forgetSession();
			noteTwoFactorDisabled();
			client.clear();
			void disconnectEcho();
			void goto(resolve('/login'));
		},
		onError: refresh
	}));
}

export function createConfirmIdentityMutation(read: () => IdentityProof) {
	return createMutation(() => ({ mutationFn: () => confirmIdentity(read()) }));
}
