import { describe, expect, it } from 'vitest';
import { ApiError } from '$lib/api/errors';
import {
	canDeployCommitOf,
	DEPLOY_COMMIT_COPY,
	getCommitFieldError,
	getDeployCommitErrorMessage,
	normalizeCommitSha,
	shortSha,
	validateCommitSha
} from './deploy-commit';

const FULL_SHA = '3e91b22a2e560a9f42b9d0921ca9b66c94462e5d';

describe('validateCommitSha', () => {
	it.each(['3e91b22', FULL_SHA, '  3E91B22A  ', FULL_SHA.toUpperCase()])('accepts %s', (value) => {
		expect(validateCommitSha(value)).toBeNull();
	});

	it.each(['', '3e91b2', `${FULL_SHA}0`, '3e91b2g', 'main', '3e91 b22'])(
		'refuses %j with the sentence for the field',
		(value) => {
			expect(validateCommitSha(value)).toBe(DEPLOY_COMMIT_COPY.invalid);
		}
	);
});

describe('normalizeCommitSha and shortSha', () => {
	it('trims and lowercases what the member typed, as the API compares it', () => {
		expect(normalizeCommitSha('  3E91B22 ')).toBe('3e91b22');
	});

	it('shows seven characters, like GitHub', () => {
		expect(shortSha(FULL_SHA)).toBe('3e91b22');
	});
});

describe('canDeployCommitOf', () => {
	const row = { status: 'succeeded', commit_sha: FULL_SHA, branch: 'main', is_active: false };

	it('offers a finished row of the project branch with a commit', () => {
		expect(canDeployCommitOf(row, 'main')).toBe(true);
		expect(canDeployCommitOf({ ...row, status: 'failed' }, 'main')).toBe(true);
		expect(canDeployCommitOf({ ...row, status: 'cancelled' }, 'main')).toBe(true);
	});

	it.each([
		['still running', { status: 'building' }],
		['without a commit', { commit_sha: null }],
		['from another branch', { branch: 'develop' }],
		['serving now, which Redeploy covers', { is_active: true }]
	])('does not offer a row %s', (_case, change) => {
		expect(canDeployCommitOf({ ...row, ...change }, 'main')).toBe(false);
	});
});

describe('errors', () => {
	it('reads the API refusal of the commit from its field', () => {
		const error = new ApiError('Commit tidak ditemukan.', 422, {
			commit_sha: ['Commit 3e91b22 bukan bagian dari branch main.']
		});

		expect(getCommitFieldError(error)).toBe('Commit 3e91b22 bukan bagian dari branch main.');
	});

	it('leaves other refusals to the shared deploy wording', () => {
		const error = new ApiError('Proyek ini sedang ditangguhkan.', 409, {}, undefined, {
			code: 'PROJECT_SUSPENDED'
		});

		expect(getCommitFieldError(error)).toBeUndefined();
		expect(getDeployCommitErrorMessage(error)).toBeTruthy();
		expect(getDeployCommitErrorMessage(new Error('boom'))).toBe(DEPLOY_COMMIT_COPY.failed);
	});
});
