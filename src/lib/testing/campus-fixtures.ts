import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

/**
 * Responses captured from sakala-api for campus email verification (tests/fixtures/campus), from
 * gmedia/sakala-api main bda5a5f (#222), with Laravel's debug fields dropped; `request-not-eligible*`
 * and `status-grace-admin-profile` from branch fix/campus-staging-findings (`reason`); `status-offer*` from branch feat/campus-email-hint 0358aa0 (#306). Names starting with
 * `admin-` are admin endpoints; `-off` ones were taken with the flag off.
 */
const fixtures = import.meta.glob<CapturedResponse>('../../../tests/fixtures/campus/*.json', {
	eager: true,
	import: 'default'
});

export function getCampusFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/campus/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

export function campusFixtureNames(): string[] {
	return Object.keys(fixtures).map((path) => path.replace(/^.*\/(.+)\.json$/, '$1'));
}

/** The ApiError the client builds from a captured error response, extra fields included. */
export function errorFromCampusFixture(name: string): ApiError {
	const { status, body } = getCampusFixture(name);
	const { message, code, errors, ...details } = (body ?? {}) as {
		message?: unknown;
		code?: unknown;
		errors?: Record<string, string[]>;
	} & Record<string, unknown>;
	return apiErrorFromResponse(status, { apiMessage: message, code, errors, details });
}
