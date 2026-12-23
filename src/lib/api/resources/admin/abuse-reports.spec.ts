import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '$lib/api/client';
import { ABUSE_ERROR_CODES } from '$lib/api/errors';
import {
	abuseFixtureNames,
	errorFromAbuseFixture,
	getAbuseFixture
} from '$lib/testing/abuse-fixtures';
import { parseAbuseRefusal } from '../abuse-refusals';
import { parsePilotLimitsResponse } from '../pilot-limits';
import {
	disableReportedDomain,
	getAbuseReport,
	liftSuspension,
	listAbuseReports,
	lockReportedBucket,
	lockReportedValkey,
	markAbuseReportDuplicate,
	parseAbuseReport,
	parseAbuseReports,
	parseOwnerSuspensions,
	recordAbuseReport,
	suspendOwnerProjects,
	suspendReportedProject,
	triageAbuseReport,
	upholdSuspension
} from './abuse-reports';

vi.mock('$lib/api/client', () => ({ apiRequest: vi.fn() }));

const request = vi.mocked(apiRequest);
const REPORTS = 'api/v1/admin/abuse-reports';

beforeEach(() => request.mockReset());

describe('abuse report responses', () => {
	const details = abuseFixtureNames().filter((name) => /^(report|appeal-report)/.test(name));

	it.each(details)('reads the captured %s', (name) => {
		const detail = parseAbuseReport(getAbuseFixture(name).body);
		expect(detail.report.reference).toMatch(/^LP-/);
		expect(detail.events.length).toBeGreaterThanOrEqual(0);
	});

	it.each(['list-open', 'list-all', 'list-empty'])('reads the captured %s', (name) => {
		const page = parseAbuseReports(getAbuseFixture(name).body);
		expect(page.data).toHaveLength(page.meta.total);
	});

	it('reads what happened to each project of an owner', () => {
		expect(
			parseOwnerSuspensions(getAbuseFixture('owner-suspended').body).map((item) => item.outcome)
		).toEqual(['suspended', 'failed', 'already_suspended']);
	});

	it('reads an empty PHP map as an empty one', () => {
		const body = getAbuseFixture('report').body as { data: Record<string, unknown> };
		body.data.evidence = [];
		expect(parseAbuseReport(body).evidence).toEqual({});
	});

	it('reads the flag, and an API that does not know it', () => {
		expect(parsePilotLimitsResponse(getAbuseFixture('pilot-limits-on').body).abuse_reports).toEqual(
			{ enabled: true, max_appeal_length: 2000 }
		);
		expect(
			parsePilotLimitsResponse(getAbuseFixture('pilot-limits-off').body).abuse_reports?.enabled
		).toBe(false);
		const old = getAbuseFixture('pilot-limits-off').body as { data: Record<string, unknown> };
		delete old.data.abuse_reports;
		expect(parsePilotLimitsResponse(old).abuse_reports).toBeUndefined();
	});
});

describe('abuse report requests', () => {
	beforeEach(() => request.mockResolvedValue(getAbuseFixture('report').body));

	it('lists with the filters and reads one by id', async () => {
		request.mockResolvedValueOnce(getAbuseFixture('list-open').body);
		await listAbuseReports({ open: '1' });
		expect(request).toHaveBeenLastCalledWith(REPORTS, { params: { open: '1' } });
		await getAbuseReport('a/b');
		expect(request).toHaveBeenLastCalledWith(`${REPORTS}/a%2Fb`);
	});

	it('names the project the admin saw, with a key', async () => {
		await suspendReportedProject('r', { project_id: 'p', reason: 'x' }, 'key');
		expect(request).toHaveBeenCalledWith(`${REPORTS}/r/suspend-project`, {
			method: 'POST',
			json: { project_id: 'p', reason: 'x' },
			headers: { 'Idempotency-Key': 'key' }
		});
	});

	it('sends the key where the API takes one', async () => {
		await liftSuspension('r', 'ok', 'lift');
		await recordAbuseReport({ source: 'email', category: 'spam', target_url: 'x.test' }, 'record');
		request.mockResolvedValueOnce(getAbuseFixture('owner-suspended').body);
		await suspendOwnerProjects('r', { user_id: 3, reason: 'x' }, 'owner');
		expect(request.mock.calls.map(([path, options]) => [path, options?.headers])).toEqual([
			[`${REPORTS}/r/lift-suspension`, { 'Idempotency-Key': 'lift' }],
			[REPORTS, { 'Idempotency-Key': 'record' }],
			[`${REPORTS}/r/suspend-owner-projects`, { 'Idempotency-Key': 'owner' }]
		]);
	});

	it.each([
		['triage', () => triageAbuseReport('r', { severity: 'high' }), { severity: 'high' }],
		[
			'duplicate',
			() => markAbuseReportDuplicate('r', { duplicate_of: 'o' }),
			{ duplicate_of: 'o' }
		],
		[
			'disable-domain',
			() => disableReportedDomain('r', { domain_id: 'd', reason: 'x' }),
			{ domain_id: 'd', reason: 'x' }
		],
		[
			'lock-bucket',
			() => lockReportedBucket('r', { bucket_id: 'b', reason: 'x' }),
			{ bucket_id: 'b', reason: 'x' }
		],
		[
			'lock-valkey',
			() => lockReportedValkey('r', { valkey_id: 'v', reason: 'x' }),
			{ valkey_id: 'v', reason: 'x' }
		],
		['uphold-suspension', () => upholdSuspension('r', 'tidak'), { message: 'tidak' }]
	])('posts %s', async (path, call, json) => {
		await call();
		expect(request).toHaveBeenCalledWith(`${REPORTS}/r/${path}`, { method: 'POST', json });
	});
});

describe('abuse refusals', () => {
	it.each([
		['refused-closed', ABUSE_ERROR_CODES.closed],
		['refused-not-matched', ABUSE_ERROR_CODES.notMatched],
		['refused-match-changed', ABUSE_ERROR_CODES.matchChanged],
		['refused-domain-state', ABUSE_ERROR_CODES.targetState],
		['refused-names-reporter', ABUSE_ERROR_CODES.namesReporter],
		['refused-is-appeal', ABUSE_ERROR_CODES.isAppeal],
		['refused-not-appeal', ABUSE_ERROR_CODES.notAppeal],
		['appeal-already-open', ABUSE_ERROR_CODES.appealOpen],
		['appeal-not-available', ABUSE_ERROR_CODES.appealUnavailable]
	])('%s carries %s', (name, code) => {
		expect(errorFromAbuseFixture(name).code).toBe(code);
	});

	it('reads the documented fields and nothing else', () => {
		expect(
			parseAbuseRefusal('ABUSE_REPORT_CLOSED', errorFromAbuseFixture('refused-closed').details)
		).toEqual({ status: 'actioned' });
		expect(
			parseAbuseRefusal('ABUSE_TARGET_STATE', errorFromAbuseFixture('refused-domain-state').details)
		).toEqual({ target_status: 'disabled' });
		expect(parseAbuseRefusal('ABUSE_REPORT_CLOSED', { status: 1 })).toBeNull();
	});
});
