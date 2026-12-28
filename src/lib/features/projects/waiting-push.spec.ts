import { describe, expect, it } from 'vitest';
import { summarizeWaitingPush, waitingPushReason } from './waiting-push';

describe('waitingPushReason', () => {
	it('says what the push waits for', () => {
		expect(waitingPushReason('active_deployment_limit')).toContain('deployment lain');
		expect(waitingPushReason('build_rate_limit')).toContain('Batas build per jam');
	});

	it('reads a reason it does not know as a plain wait', () => {
		expect(waitingPushReason('something_new')).toBe(
			'Push ini di-deploy otomatis begitu gilirannya tiba.'
		);
		expect(waitingPushReason('constructor')).toBe(waitingPushReason('something_new'));
	});
});

describe('summarizeWaitingPush', () => {
	it('leaves out what GitHub did not send', () => {
		const commit_sha = 'a3f2c9d0112233445566778899aabbccddeeff00';

		expect(
			summarizeWaitingPush({ commit_sha, commit_message: 'feat: x', pushed_by: 'bima' })
		).toEqual({ sha: 'a3f2c9d', message: 'feat: x', by: 'oleh bima' });
		expect(summarizeWaitingPush({ commit_sha, commit_message: null, pushed_by: null })).toEqual({
			sha: 'a3f2c9d',
			message: null,
			by: null
		});
	});
});
