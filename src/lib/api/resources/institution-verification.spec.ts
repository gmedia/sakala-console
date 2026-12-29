import { describe, expect, it } from 'vitest';
import { ADMIN_CAMPUS_ERROR_CODES, CAMPUS_ERROR_CODES } from '$lib/api/errors';
import {
	campusFixtureNames,
	errorFromCampusFixture,
	getCampusFixture
} from '$lib/testing/campus-fixtures';
import { parseCampusVerificationResponse } from './institution-verification';
import { parsePilotLimitsResponse } from './pilot-limits';
import {
	parseAdminCampusClaim,
	parseAdminCampusClaims,
	parseInstitutionDomain,
	parseInstitutionDomains
} from './admin/institutions';
import {
	parseAdminUserDetail,
	parseAdminWorkspaceDetail,
	parseLimitProfile,
	parseLimitProfiles
} from './admin/accounts';
import { parseCampusRefusal } from './campus-refusals';

/** Each captured success, with the parser that reads it. A new fixture must be added here. */
const PARSERS: Record<string, (body: unknown) => unknown> = {
	'status-none': parseCampusVerificationResponse,
	'status-offer': parseCampusVerificationResponse,
	'status-offer-null': parseCampusVerificationResponse,
	'status-offer-pending': parseCampusVerificationResponse,
	'status-offer-expired': parseCampusVerificationResponse,
	'status-pending': parseCampusVerificationResponse,
	'status-verified': parseCampusVerificationResponse,
	'status-verified-admin-profile': parseCampusVerificationResponse,
	'status-grace-admin-profile': parseCampusVerificationResponse,
	'status-grace': parseCampusVerificationResponse,
	'status-grace-expiry': parseCampusVerificationResponse,
	'status-expired': parseCampusVerificationResponse,
	'status-revoked': parseCampusVerificationResponse,
	'request-accepted': parseCampusVerificationResponse,
	'request-renewal': parseCampusVerificationResponse,
	'confirm-verified': parseCampusVerificationResponse,
	'confirm-renewed': parseCampusVerificationResponse,
	'release-grace': parseCampusVerificationResponse,
	'pilot-limits-off': parsePilotLimitsResponse,
	'pilot-limits-none': parsePilotLimitsResponse,
	'pilot-limits-verified': parsePilotLimitsResponse,
	'pilot-limits-admin-profile': parsePilotLimitsResponse,
	'pilot-limits-expired': parsePilotLimitsResponse,
	'admin-verifications': parseAdminCampusClaims,
	'admin-verifications-stale': parseAdminCampusClaims,
	'admin-verifications-empty': parseAdminCampusClaims,
	'admin-verification-revoke': parseAdminCampusClaim,
	'admin-verification-allow-reclaim': parseAdminCampusClaim,
	'admin-domains': parseInstitutionDomains,
	'admin-domains-empty': parseInstitutionDomains,
	'admin-domain-create': parseInstitutionDomain,
	'admin-domain-block': parseInstitutionDomain,
	'admin-domain-unblock': parseInstitutionDomain,
	'admin-user-detail-campus': parseAdminUserDetail,
	'admin-user-detail-campus-none': parseAdminUserDetail,
	'admin-workspace-campus': parseAdminWorkspaceDetail,
	'admin-limit-profiles-campus': parseLimitProfiles,
	'admin-limit-profile-campus': parseLimitProfile,
	'admin-limit-profile-update-campus': parseLimitProfile
};

/** Each captured refusal, with the status and `code` the Console reads. */
const REFUSALS: Record<string, { status: number; code?: string }> = {
	'status-off': { status: 404 },
	'admin-verifications-off': { status: 404 },
	'admin-domains-off': { status: 404 },
	'request-not-eligible': { status: 422, code: CAMPUS_ERROR_CODES.notEligible },
	'request-not-eligible-address': { status: 422, code: CAMPUS_ERROR_CODES.notEligible },
	'request-invalid-email': { status: 422 },
	'request-blocked': { status: 422, code: CAMPUS_ERROR_CODES.domainBlocked },
	'request-revoked': { status: 422, code: CAMPUS_ERROR_CODES.revoked },
	'request-full': { status: 422, code: CAMPUS_ERROR_CODES.full },
	'request-rate-limited': { status: 429, code: CAMPUS_ERROR_CODES.rateLimited },
	'request-account-unverified': { status: 403, code: CAMPUS_ERROR_CODES.accountUnverified },
	'request-email-unavailable': { status: 503, code: 'EMAIL_DELIVERY_UNAVAILABLE' },
	'request-unavailable': { status: 503, code: CAMPUS_ERROR_CODES.unavailable },
	'confirm-invalid': { status: 422, code: CAMPUS_ERROR_CODES.codeInvalid },
	'confirm-malformed': { status: 422 },
	'confirm-taken': { status: 409, code: CAMPUS_ERROR_CODES.taken },
	'admin-verification-revoke-ended': { status: 409, code: ADMIN_CAMPUS_ERROR_CODES.notActive },
	'admin-verification-revoke-no-reason': { status: 422 },
	'admin-verification-allow-reclaim-not-blocking': {
		status: 409,
		code: ADMIN_CAMPUS_ERROR_CODES.notBlocking
	},
	'admin-domain-create-invalid': { status: 422 },
	'admin-limit-profile-delete-automatic': {
		status: 409,
		code: ADMIN_CAMPUS_ERROR_CODES.profileAutomatic
	},
	'admin-limit-profile-update-campus-null-base': { status: 422 }
};

describe('campus verification contract (tests/fixtures/campus)', () => {
	it('covers every captured response', () => {
		const known = new Set([...Object.keys(PARSERS), ...Object.keys(REFUSALS)]);
		expect(campusFixtureNames().filter((name) => !known.has(name))).toEqual([]);
	});

	it.each(Object.entries(PARSERS))('parses %s', (name, parse) => {
		const { status, body } = getCampusFixture(name);
		expect(status).toBeLessThan(300);
		expect(() => parse(body)).not.toThrow();
	});

	it.each(Object.entries(REFUSALS))('reads the refusal %s', (name, expected) => {
		const error = errorFromCampusFixture(name);
		expect(error.status).toBe(expected.status);
		expect(error.code).toBe(expected.code);
	});

	it('reads the status of a verified claim and of a renewal waiting for its code', () => {
		const verified = parseCampusVerificationResponse(getCampusFixture('status-verified').body);
		expect(verified).toMatchObject({
			status: 'verified',
			email: 'rani.putri@mhs.uinsaizu.ac.id',
			institution: { domain: 'uinsaizu.ac.id', name: 'UIN Saizu Purwokerto' },
			pending: null,
			profile_applied: true,
			profile_source: 'institution'
		});
		const renewal = parseCampusVerificationResponse(getCampusFixture('request-renewal').body);
		expect(renewal.status).toBe('verified');
		expect(renewal.pending?.email).toBe('rani.putri@mhs.uinsaizu.ac.id');
	});

	it('reads the flag and the profile source from pilot-limits', () => {
		expect(parsePilotLimitsResponse(getCampusFixture('pilot-limits-off').body)).toMatchObject({
			campus_verification: { enabled: false }
		});
		const verified = parsePilotLimitsResponse(getCampusFixture('pilot-limits-verified').body);
		expect(verified.campus_verification?.enabled).toBe(true);
		expect(verified.limit_profile).toMatchObject({
			name: 'Kampus terverifikasi',
			source: 'institution'
		});
	});

	it('reads the five null base fields of the campus profile, and its grant', () => {
		const profile = parseLimitProfile(getCampusFixture('admin-limit-profile-campus').body);
		expect(profile).toMatchObject({
			automatic_grant: 'campus_email',
			max_projects: null,
			max_active_containers: null,
			max_active_deployments: null,
			max_memory_mb: null,
			max_cpu_millis: null,
			max_databases: 1,
			max_database_storage_mb: 256
		});
	});

	it('reads the wait of a rate-limited code request from the body', () => {
		const error = errorFromCampusFixture('request-rate-limited');
		expect(parseCampusRefusal(CAMPUS_ERROR_CODES.rateLimited, error.details)).toEqual({
			retry_after_seconds: 2400
		});
		expect(parseCampusRefusal(CAMPUS_ERROR_CODES.rateLimited, {})).toBeNull();
	});

	it('reads the claim on the admin user detail, with no account inside it', () => {
		const detail = parseAdminUserDetail(getCampusFixture('admin-user-detail-campus').body);
		expect(detail.campus_verification).toMatchObject({ status: 'verified', user: null });
		const none = parseAdminUserDetail(getCampusFixture('admin-user-detail-campus-none').body);
		expect(none.campus_verification).toBeNull();
	});
});
