import { describe, expect, it } from 'vitest';
import created from '../../../../tests/fixtures/api-tokens/create.json';
import limitRefusal from '../../../../tests/fixtures/api-tokens/create-limit-exceeded.json';
import scopeRefusal from '../../../../tests/fixtures/api-tokens/create-scope-not-allowed.json';
import listDemoted from '../../../../tests/fixtures/api-tokens/list-demoted.json';
import listEmpty from '../../../../tests/fixtures/api-tokens/list-empty.json';
import limitsOff from '../../../../tests/fixtures/api-tokens/pilot-limits-off.json';
import limitsOn from '../../../../tests/fixtures/api-tokens/pilot-limits-on.json';
import regenerated from '../../../../tests/fixtures/api-tokens/regenerate.json';
import {
	parseApiTokenList,
	parseIssuedApiToken,
	parseLimitRefusal,
	parseScopeRefusal
} from './api-tokens';
import { parsePilotLimitsResponse } from './pilot-limits';

/* Bodies captured from sakala-api main 19bb60e (tests/fixtures/api-tokens). */

/** The body without `message` and `code`, as `ApiError.details` holds it. */
function details(body: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(body).filter(([key]) => key !== 'message' && key !== 'code')
	);
}

describe('api-tokens contract', () => {
	it('reads the list the API sends, newest first, with expiry and last use', () => {
		const list = parseApiTokenList(listDemoted.body);

		expect(list.meta).toEqual({ limit: 10, unexpired_count: 2 });
		expect(list.data.map((token) => token.name)).toEqual([
			'laptop-kampus',
			'github-actions',
			'laptop-lama'
		]);
		const [fresh, ci, old] = list.data;
		expect(fresh.last_used_at).toBeNull();
		expect(ci.workspace?.role).toBe('viewer');
		expect(ci.inactive_scopes).toEqual(['deploy']);
		expect(ci.last_used_ip).toBe('203.0.113.7');
		expect(old.expired).toBe(true);
	});

	it('reads an empty list', () => {
		expect(parseApiTokenList(listEmpty.body)).toEqual({
			data: [],
			meta: { limit: 10, unexpired_count: 0 }
		});
	});

	it('reads the plaintext only from a create or regenerate answer', () => {
		const issued = parseIssuedApiToken(created.body);
		expect(issued.plain_text_token).toMatch(/^skl_pat_/);
		expect(issued.token).toMatchObject({ name: 'laptop-kampus', expired: false });

		const again = parseIssuedApiToken(regenerated.body);
		expect(again.token).toMatchObject({ id: 2, last_used_at: null });
	});

	it('drops a scope a newer API added instead of failing the list', () => {
		const body = structuredClone(listDemoted.body);
		body.data[0].scopes.push('databases:read');
		expect(parseApiTokenList(body).data[0].scopes).toEqual(['projects:read', 'logs:read']);
	});

	it('reads the extra fields of both refusals', () => {
		expect(parseScopeRefusal(details(scopeRefusal.body))).toEqual({
			scopes: ['deploy'],
			role: 'viewer'
		});
		expect(parseLimitRefusal(details(limitRefusal.body))).toEqual({ limit: 2, current: 2 });
		expect(parseLimitRefusal({})).toBeNull();
		expect(parseScopeRefusal({ scopes: ['deploy'] })).toBeNull();
	});

	it('reads the flag and the rules from pilot-limits, and an API without them', () => {
		expect(parsePilotLimitsResponse(limitsOn.body).api_tokens).toMatchObject({
			enabled: true,
			max_per_user: 10,
			expiry_days: [7, 30, 90],
			default_expiry_days: 30
		});
		expect(parsePilotLimitsResponse(limitsOff.body).api_tokens?.enabled).toBe(false);

		const older = structuredClone(limitsOn.body) as { data: Record<string, unknown> };
		delete older.data.api_tokens;
		expect(parsePilotLimitsResponse(older).api_tokens).toBeUndefined();
	});
});
