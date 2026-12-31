import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	confirmCampusCode,
	releaseCampusVerification,
	requestCampusCode,
	type CampusVerificationStatus
} from '$lib/api/resources/institution-verification';

/**
 * Every campus change answers with the whole status, which replaces the cached one. Confirming
 * and releasing can attach or release the personal workspace's profile, so its limits are read
 * again too. A refusal (a full quota, a blocked domain) means the cached offer may no longer hold: it
 * is dropped, and whoever shows it next reads the status again. Not at once, because the tab is
 * showing the refusal.
 */
function createCampusMutation<TVariables>(
	mutationFn: (variables: TVariables) => Promise<CampusVerificationStatus>,
	{ refreshLimits }: { refreshLimits: boolean }
) {
	const queryClient = useQueryClient();
	return createMutation(() => ({
		mutationFn,
		onSuccess: (status: CampusVerificationStatus) => {
			queryClient.setQueryData(queryKeys.campusVerification, status);
			if (refreshLimits) void queryClient.invalidateQueries({ queryKey: queryKeys.pilotLimits });
		},
		onError: () => {
			queryClient.setQueryData<CampusVerificationStatus>(
				queryKeys.campusVerification,
				(status) => status && { ...status, account_email_offer: null }
			);
			void queryClient.invalidateQueries({
				queryKey: queryKeys.campusVerification,
				refetchType: 'none'
			});
		}
	}));
}

export function createRequestCampusCodeMutation() {
	return createCampusMutation((email: string) => requestCampusCode(email), {
		refreshLimits: false
	});
}

export function createConfirmCampusCodeMutation() {
	return createCampusMutation((code: string) => confirmCampusCode(code), { refreshLimits: true });
}

export function createReleaseCampusMutation() {
	return createCampusMutation(() => releaseCampusVerification(), { refreshLimits: true });
}
