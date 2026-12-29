import { describe, expect, it } from 'vitest';
import { parseCampusVerificationResponse } from '$lib/api/resources/institution-verification';
import { campusFixtureNames, getCampusFixture } from '$lib/testing/campus-fixtures';
import {
	CAMPUS_INVITE_COPY,
	campusInviteDismissedKey,
	campusInviteOffer,
	dismissCampusInvite,
	isCampusInviteDismissed
} from './invite';

const status = (name: string) => parseCampusVerificationResponse(getCampusFixture(name).body);

describe('the offer to show', () => {
	it('is what the API sends to an account that never started a verification', () => {
		expect(campusInviteOffer(status('status-offer'))).toEqual({
			max_databases: 1,
			max_database_storage_mb: 256
		});
	});

	it('is there for no other captured answer, an API without the field included', () => {
		const statuses = campusFixtureNames().filter(
			(name) => name.startsWith('status-') && name !== 'status-off'
		);
		expect(status('status-none')).not.toHaveProperty('account_email_offer');
		expect(statuses).toEqual(
			expect.arrayContaining(['status-none', 'status-offer-null', 'status-offer-pending'])
		);
		expect(statuses.filter((name) => campusInviteOffer(status(name)))).toEqual(['status-offer']);
	});

	it.each(['verified', 'grace', 'expired', 'revoked', 'paused'])(
		'is not there with status %s, even if the API offers one',
		(name) => {
			expect(campusInviteOffer({ ...status('status-offer'), status: name })).toBeNull();
		}
	);

	it('is not there while the status is unknown', () => {
		expect(campusInviteOffer(undefined)).toBeNull();
	});
});

describe('the first line', () => {
	it('names the numbers of the offer', () => {
		const title = (max_databases: number, max_database_storage_mb: number) =>
			CAMPUS_INVITE_COPY.title({ max_databases, max_database_storage_mb });
		expect(title(1, 256)).toBe('Dapatkan 1 database 256\u00a0MB');
		expect(title(3, 1536)).toBe('Dapatkan 3 database, total 1,5\u00a0GB');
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
