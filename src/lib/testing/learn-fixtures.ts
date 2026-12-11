import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

/**
 * Responses captured from sakala-api for Sakala Learn (tests/fixtures/learn), from gmedia/sakala-api
 * main e1b96f0 (#236) through a one-off Pest test that is not committed to the API, with Laravel's
 * debug fields dropped. `-off` ones were taken with `SAKALA_LEARN_ENABLED` off. The end of a class,
 * the move, snapshots, the survey, and the admin tools (slices A4 to A6) come from the integration
 * branch of sakala-api #237, #238, and #240 (5450ba3) the same way.
 */
const fixtures = import.meta.glob<CapturedResponse>('../../../tests/fixtures/learn/*.json', {
	eager: true,
	import: 'default'
});

export function getLearnFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/learn/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

export function learnFixtureNames(): string[] {
	return Object.keys(fixtures).map((path) => path.replace(/^.*\/(.+)\.json$/, '$1'));
}

/** The ApiError the client builds from a captured error response, extra fields included. */
export function errorFromLearnFixture(name: string): ApiError {
	const { status, body } = getLearnFixture(name);
	const {
		message,
		code,
		errors,
		retry_after: retryAfter,
		...details
	} = (body ?? {}) as {
		message?: unknown;
		code?: unknown;
		errors?: Record<string, string[]>;
		retry_after?: unknown;
	} & Record<string, unknown>;
	// As the client does: `retry_after` in the body becomes `retryAfterSeconds`, not a detail.
	return apiErrorFromResponse(status, {
		apiMessage: message,
		code,
		errors,
		details,
		retryAfterSeconds: typeof retryAfter === 'number' ? retryAfter : undefined
	});
}
