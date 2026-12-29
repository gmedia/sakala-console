import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import type { CapturedResponse } from './workspace-fixtures';

/**
 * Responses captured from sakala-api for the export endpoints (tests/fixtures/database-exports),
 * with Laravel's debug fields dropped and the download link replaced by a made-up one.
 */
const fixtures = import.meta.glob<CapturedResponse>(
	'../../../tests/fixtures/database-exports/*.json',
	{ eager: true, import: 'default' }
);

export function getExportFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/database-exports/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

export function exportFixtureNames(): string[] {
	return Object.keys(fixtures).map((path) => path.replace(/^.*\/(.+)\.json$/, '$1'));
}

/** The ApiError the client builds from a captured error response, extra fields included. */
export function errorFromExportFixture(name: string): ApiError {
	const { status, body } = getExportFixture(name);
	const { message, code, ...details } = (body ?? {}) as Record<string, unknown>;
	return apiErrorFromResponse(status, { apiMessage: message, code, details });
}
