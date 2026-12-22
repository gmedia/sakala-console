import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	createApiToken,
	listApiTokens,
	regenerateApiToken,
	revokeAllApiTokens,
	revokeApiToken,
	type ApiToken,
	type CreateApiTokenInput,
	type IssuedApiToken
} from '$lib/api/resources/api-tokens';

/**
 * Receives the plaintext of a token that was just issued. The caller keeps it in component state
 * only; the mutation's own result is the token without it, so TanStack's mutation cache never
 * holds a plaintext.
 */
export type RevealToken = (issued: IssuedApiToken) => void;

/** The account's tokens; asked for only while the tab is open and the server has tokens on. */
export function createApiTokensQuery(enabled: () => boolean) {
	return createQuery(() => ({
		queryKey: queryKeys.apiTokens,
		queryFn: listApiTokens,
		enabled: enabled(),
		retry: false
	}));
}

function useInvalidateTokens() {
	const client = useQueryClient();
	return () => client.invalidateQueries({ queryKey: queryKeys.apiTokens });
}

export function createCreateApiTokenMutation(reveal: RevealToken) {
	const invalidate = useInvalidateTokens();
	return createMutation(() => ({
		mutationFn: async (input: CreateApiTokenInput): Promise<ApiToken> => {
			const issued = await createApiToken(input);
			reveal(issued);
			return issued.token;
		},
		onSettled: invalidate
	}));
}

export function createRegenerateApiTokenMutation(reveal: RevealToken) {
	const invalidate = useInvalidateTokens();
	return createMutation(() => ({
		mutationFn: async (id: ApiToken['id']): Promise<ApiToken> => {
			const issued = await regenerateApiToken(id);
			reveal(issued);
			return issued.token;
		},
		onSettled: invalidate
	}));
}

export function createRevokeApiTokenMutation() {
	const invalidate = useInvalidateTokens();
	return createMutation(() => ({
		mutationFn: (id: ApiToken['id']) => revokeApiToken(id),
		onSettled: invalidate
	}));
}

export function createRevokeAllApiTokensMutation() {
	const invalidate = useInvalidateTokens();
	return createMutation(() => ({
		mutationFn: () => revokeAllApiTokens(),
		onSettled: invalidate
	}));
}
