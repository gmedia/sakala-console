import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

/**
 * Responses captured from sakala-api for abuse reports and appeals (tests/fixtures/abuse), from
 * gmedia/sakala-api 374c57d (#294, #295), with Laravel's debug fields dropped. A 429 keeps its
 * `Retry-After` under `headers`.
 */
export type CapturedAbuseResponse = CapturedResponse & { headers?: Record<string, string> };

const fixtures = import.meta.glob<CapturedAbuseResponse>('../../../tests/fixtures/abuse/*.json', {
	eager: true,
	import: 'default'
});

export function getAbuseFixture(name: string): CapturedAbuseResponse {
	const fixture = fixtures[`../../../tests/fixtures/abuse/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

export function abuseFixtureNames(): string[] {
	return Object.keys(fixtures).map((path) => path.replace(/^.*\/(.+)\.json$/, '$1'));
}

/** The ApiError the client builds from a captured error response, extra fields included. */
export function errorFromAbuseFixture(name: string): ApiError {
	const { status, body, headers } = getAbuseFixture(name);
	const { message, code, errors, ...details } = (body ?? {}) as {
		message?: unknown;
		code?: unknown;
		errors?: Record<string, string[]>;
	} & Record<string, unknown>;
	const retryAfter = headers?.['retry-after'];
	return apiErrorFromResponse(status, {
		apiMessage: message,
		code,
		errors,
		details,
		retryAfterSeconds: retryAfter ? Number(retryAfter) : undefined
	});
}
