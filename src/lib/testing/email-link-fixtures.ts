import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

/**
 * Responses of the two buttons behind email links (tests/fixtures/email-links), captured from
 * gmedia/sakala-api branch feat/email-confirm-step at b1b9452 (#308) with a throwaway Pest test.
 */
const fixtures = import.meta.glob<CapturedResponse>('../../../tests/fixtures/email-links/*.json', {
	eager: true,
	import: 'default'
});

export function getEmailLinkFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/email-links/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

/** The ApiError the client builds from a captured error response. */
export function errorFromEmailLinkFixture(name: string, retryAfterSeconds?: number): ApiError {
	const { status, body } = getEmailLinkFixture(name);
	const { message, code } = body as { message?: unknown; code?: unknown };
	return apiErrorFromResponse(status, { apiMessage: message, code, retryAfterSeconds });
}
