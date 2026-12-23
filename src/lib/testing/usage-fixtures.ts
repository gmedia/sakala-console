import { apiErrorFromResponse, type ApiError } from '$lib/api/errors';
import { parsePilotLimitsResponse, type PilotLimits } from '$lib/api/resources/pilot-limits';
import {
	parseWorkspaceQuotas,
	parseWorkspaceUsage,
	type WorkspaceQuotas,
	type WorkspaceUsage
} from '$lib/api/resources/usage';

/**
 * Responses captured from sakala-api main 536af89 (#288) with a throwaway Pest test
 * (tests/fixtures/usage); the `quota` notification bodies from a25d668 (#289). `usage` is a month in which every kind of day occurs: metering began on
 * 9 January 2027 (partly seen), 17 and 18 were missed, 22 had nothing running, 25 was partly seen,
 * 1 February can still change, and 2 and 3 February are not counted yet.
 */
export type CapturedResponse = { status: number; body: unknown };

const fixtures = import.meta.glob<CapturedResponse>('../../../tests/fixtures/usage/*.json', {
	eager: true,
	import: 'default'
});

export function getUsageFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/usage/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}

export const usageFixture = (name = 'usage'): WorkspaceUsage =>
	parseWorkspaceUsage(getUsageFixture(name).body);
export const quotasFixture = (name = 'quotas'): WorkspaceQuotas =>
	parseWorkspaceQuotas(getUsageFixture(name).body);
export const usageLimitsFixture = (name = 'pilot-limits-on'): PilotLimits =>
	parsePilotLimitsResponse(getUsageFixture(name).body);

/** The ApiError the client builds from a captured error response. */
export function errorFromUsageFixture(name: string): ApiError {
	const { status, body } = getUsageFixture(name);
	const payload = (body ?? {}) as { message?: unknown; errors?: never };
	return apiErrorFromResponse(status, { apiMessage: payload.message, errors: payload.errors });
}
