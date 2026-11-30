import { createQuery } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import { getCampusVerification } from '$lib/api/resources/institution-verification';

/** Only asked while the server has campus verification on; the endpoint is 404 otherwise. */
export function createCampusVerificationQuery(enabled: () => boolean) {
	return createQuery(() => ({
		queryKey: queryKeys.campusVerification,
		queryFn: getCampusVerification,
		enabled: enabled(),
		retry: false
	}));
}
