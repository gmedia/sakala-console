import { apiErrorFromResponse, parseRetryAfter, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

type Captured = CapturedResponse & { headers?: Record<string, string> };

/**
 * Responses captured from sakala-api for two-factor authentication (tests/fixtures/two-factor),
 * from branch feat/two-factor-core 14e8649 (gmedia/sakala-api#278) and, for `team-*`, main 0476b91
 * (gmedia/sakala-api#292), `team-invitations-mine` from fe4a364 (gmedia/sakala-api#298), with Laravel's debug fields dropped. The random secret and recovery codes
 * were replaced by the contract's example secret and by codes that read CONTOH, so no real one is in
 * git.
 */
const fixtures = import.meta.glob<Captured>('../../../tests/fixtures/two-factor/*.json', {
	eager: true,
	import: 'default'
});

export function getTwoFactorFixture(name: string): Captured {
	const fixture = fixtures[`../../../tests/fixtures/two-factor/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

/** The ApiError the client builds from a captured error response, extra fields included. */
export function errorFromTwoFactorFixture(name: string): ApiError {
	const { status, body, headers } = getTwoFactorFixture(name);
	const { message, code, errors, ...details } = (body ?? {}) as {
		message?: unknown;
		code?: unknown;
		errors?: Record<string, string[]>;
	} & Record<string, unknown>;
	return apiErrorFromResponse(status, {
		apiMessage: message,
		code,
		errors,
		details,
		retryAfterSeconds: parseRetryAfter(headers?.['Retry-After'] ?? null)
	});
}

/** What `apiRequest` does with a captured response: resolve its body, or throw its error. */
export async function answerFromFixture(name: string): Promise<unknown> {
	const { status, body } = getTwoFactorFixture(name);
	if (status >= 400) throw errorFromTwoFactorFixture(name);
	return status === 204 ? undefined : body;
}
