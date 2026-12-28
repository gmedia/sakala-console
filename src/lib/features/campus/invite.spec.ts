import { describe, expect, it } from 'vitest';
import { NetworkError } from '$lib/api/errors';
import { parseCampusVerificationResponse } from '$lib/api/resources/institution-verification';
import { parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import {
	campusFixtureNames,
	errorFromCampusFixture,
	getCampusFixture
} from '$lib/testing/campus-fixtures';
import {
	campusInviteDismissedKey,
	dismissCampusInvite,
	hasNoCampusClaim,
	isCampusInviteDismissed,
	mayInviteToCampus,
	refusalEndsInvite,
	type CampusInviteFacts
} from './invite';

const status = (name: string) => parseCampusVerificationResponse(getCampusFixture(name).body);
const limits = (name: string) => parsePilotLimitsResponse(getCampusFixture(name).body);

const OWN_EMAIL = 'rani.putri@mhs.uinsaizu.ac.id';
const eligible: CampusInviteFacts = {
	accountEmail: OWN_EMAIL,
	workspace: { type: 'personal' },
	limits: limits('pilot-limits-none'),
	dismissed: false,
	refused: false
};

describe('who may be invited, before the claim is read', () => {
	it('is an account with a campus address, on its personal workspace, without a limit profile', () => {
		expect(mayInviteToCampus(eligible)).toBe(true);
	});

	const ruledOut: [string, Partial<CampusInviteFacts>][] = [
		['another kind of address', { accountEmail: 'rani@gmail.com' }],
		['an address that only looks like one', { accountEmail: 'rani@kampus.ac.id.contoh.com' }],
		['a domain that only ends in the letters', { accountEmail: 'rani@kampusac.id' }],
		['the suffix itself, without a campus', { accountEmail: 'rani@ac.id' }],
		['an unknown account', { accountEmail: undefined }],
		['a team workspace', { workspace: { type: 'team' } }],
		['an unknown workspace', { workspace: null }],
		['limits that are loading or failed', { limits: undefined }],
		['a server with the feature off', { limits: limits('pilot-limits-off') }],
		[
			'an API before the feature',
			{ limits: { ...limits('pilot-limits-none'), campus_verification: undefined } }
		],
		['an admin profile', { limits: limits('pilot-limits-admin-profile') }],
		['the campus profile', { limits: limits('pilot-limits-verified') }],
		[
			'an API that does not say the profile',
			{ limits: { ...limits('pilot-limits-none'), limit_profile: undefined } }
		],
		['a dismissed invitation', { dismissed: true }],
		['an account the API refused', { refused: true }]
	];
	it.each(ruledOut)('is not %s', (_, facts) => {
		expect(mayInviteToCampus({ ...eligible, ...facts })).toBe(false);
	});
});

describe('no claim', () => {
	it('holds only for an account that never verified, of all captured answers', () => {
		const statuses = campusFixtureNames().filter(
			(name) => name.startsWith('status-') && name !== 'status-off'
		);
		expect(statuses.length).toBeGreaterThan(5);
		expect(statuses.filter((name) => hasNoCampusClaim(status(name)))).toEqual(['status-none']);
	});

	it('does not hold while unknown, for a new kind of status, or under a profile', () => {
		const none = status('status-none');
		expect(hasNoCampusClaim(undefined)).toBe(false);
		expect(hasNoCampusClaim({ ...none, status: 'paused' })).toBe(false);
		expect(hasNoCampusClaim({ ...none, profile_source: 'admin' })).toBe(false);
		expect(hasNoCampusClaim({ ...none, profile_applied: true })).toBe(false);
	});
});

describe('a refusal ends the invitation', () => {
	it.each([
		'request-full',
		'request-unavailable',
		'request-email-unavailable',
		'request-account-unverified'
	])('for any address: %s', (name) => {
		expect(refusalEndsInvite(errorFromCampusFixture(name), 'lain@kampus.ac.id', OWN_EMAIL)).toBe(
			true
		);
	});

	it.each([
		'request-not-eligible',
		'request-not-eligible-address',
		'request-blocked',
		'request-revoked',
		'confirm-taken'
	])('only for the account’s own address: %s', (name) => {
		const error = errorFromCampusFixture(name);
		expect(refusalEndsInvite(error, ` ${OWN_EMAIL.toUpperCase()} `, OWN_EMAIL)).toBe(true);
		expect(refusalEndsInvite(error, 'rani@gmail.com', OWN_EMAIL)).toBe(false);
	});

	it('not for one that passes: too many requests, a wrong code, no connection', () => {
		for (const error of [
			errorFromCampusFixture('request-rate-limited'),
			errorFromCampusFixture('confirm-invalid'),
			new NetworkError()
		]) {
			expect(refusalEndsInvite(error, OWN_EMAIL, OWN_EMAIL)).toBe(false);
		}
	});
});

describe('dismissing', () => {
	it('is remembered per user', () => {
		const values = new Map<string, string>();
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => void values.set(key, value)
		};
		dismissCampusInvite(storage, 7);
		expect([...values.keys()]).toEqual([campusInviteDismissedKey(7)]);
		expect(isCampusInviteDismissed(storage, 7)).toBe(true);
		expect(isCampusInviteDismissed(storage, 8)).toBe(false);
	});

	it('survives storage that is missing or refuses', () => {
		const refusing = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(isCampusInviteDismissed(null, 7)).toBe(false);
		expect(isCampusInviteDismissed(refusing, 7)).toBe(false);
		expect(() => dismissCampusInvite(refusing, 7)).not.toThrow();
	});
});
