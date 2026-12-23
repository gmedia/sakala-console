import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	answerFromFixture,
	errorFromTwoFactorFixture,
	getTwoFactorFixture
} from '$lib/testing/two-factor-fixtures';
import { apiRequest } from '../client';
import { REAUTHENTICATION_REQUIRED, apiErrorFromResponse, TWO_FACTOR_ERROR_CODES } from '../errors';
import { login, submitTwoFactorChallenge } from './auth';
import {
	confirmIdentity,
	confirmTwoFactorEnrolment,
	disableTwoFactor,
	getTwoFactorChallenge,
	getTwoFactorStatus,
	parseStepUpMethods,
	regenerateRecoveryCodes,
	startTwoFactorEnrolment
} from './two-factor';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);
const answerWith = (name: string) => request.mockImplementation(() => answerFromFixture(name));

beforeEach(() => void request.mockReset());

describe('login with a second factor', () => {
	it('tells a login that waits for a code from one that signed in', async () => {
		answerWith('login-challenge');
		await expect(login({ email: 'rani@example.test', password: 'x' })).resolves.toEqual({
			status: 'two_factor_required',
			challenge: {
				code: 'TWO_FACTOR_REQUIRED',
				methods: ['totp', 'recovery_code'],
				via: 'password',
				expires_in: 300
			}
		});
	});

	it('reads the waiting login, and signs in with the user the code answers', async () => {
		answerWith('challenge');
		await expect(getTwoFactorChallenge()).resolves.toMatchObject({ via: 'password' });
		answerWith('challenge-signed-in');
		await expect(submitTwoFactorChallenge({ code: '123456' })).resolves.toMatchObject({
			email: 'rani@example.test'
		});
		expect(request).toHaveBeenLastCalledWith('api/v1/auth/two-factor-challenge', {
			method: 'POST',
			json: { code: '123456' }
		});
	});

	it('knows a waiting login that ended', () => {
		expect(errorFromTwoFactorFixture('challenge-expired').code).toBe(
			TWO_FACTOR_ERROR_CODES.challengeExpired
		);
	});
});

describe('managing two-factor authentication', () => {
	it.each(['status-off', 'status-on', 'status-unavailable', 'status-on-unavailable'])(
		'reads %s as it is',
		async (name) => {
			answerWith(name);
			const { data } = getTwoFactorFixture(name).body as { data: unknown };
			await expect(getTwoFactorStatus()).resolves.toEqual(data);
		}
	);

	it('enrols, confirms, regenerates, and disables at the right addresses', async () => {
		answerWith('enrolment');
		const enrolment = await startTwoFactorEnrolment();
		expect(enrolment.otpauth_uri).toContain(enrolment.secret);

		answerWith('recovery-codes');
		await expect(confirmTwoFactorEnrolment('123456')).resolves.toHaveLength(10);
		await expect(regenerateRecoveryCodes()).resolves.toHaveLength(10);
		answerWith('disable');
		await disableTwoFactor();

		expect(request.mock.calls).toEqual([
			['api/v1/auth/two-factor', { method: 'POST' }],
			['api/v1/auth/two-factor/confirm', { method: 'POST', json: { code: '123456' } }],
			['api/v1/auth/two-factor/recovery-codes', { method: 'POST' }],
			['api/v1/auth/two-factor', { method: 'DELETE' }]
		]);
	});

	it('refuses an address that is not for an authenticator app', async () => {
		request.mockResolvedValue({
			data: { secret: 'X', otpauth_uri: 'javascript:alert(1)', expires_at: '' }
		});
		await expect(startTwoFactorEnrolment()).rejects.toThrow();
	});
});

describe('step-up', () => {
	it.each([
		['reauth-code', ['totp', 'recovery_code']],
		['reauth-password', ['password']],
		['reauth-login', ['login']]
	])('reads the methods of %s', (name, methods) => {
		expect(parseStepUpMethods(errorFromTwoFactorFixture(name))).toEqual(methods);
	});

	it('leaves other refusals alone, account deletion without methods included', () => {
		expect(parseStepUpMethods(errorFromTwoFactorFixture('code-invalid'))).toBeNull();
		expect(
			parseStepUpMethods(apiErrorFromResponse(403, { code: REAUTHENTICATION_REQUIRED }))
		).toBeNull();
		expect(parseStepUpMethods(new Error('x'))).toBeNull();
	});

	it('sends one proof', async () => {
		answerWith('reauth-confirmed');
		await confirmIdentity({ password: 'rahasia' });
		expect(request).toHaveBeenCalledWith('api/v1/auth/confirm', {
			method: 'POST',
			json: { password: 'rahasia' }
		});
	});
});
