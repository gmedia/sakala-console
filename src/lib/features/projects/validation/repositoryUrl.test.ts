import { describe, expect, it } from 'vitest';
import {
	matchBranchHint,
	normalizeGithubRepositoryUrl,
	REPOSITORY_URL_MESSAGES,
	validateRepositoryUrl
} from './repositoryUrl';
import fixture from './github-repository-urls.fixture.json';

const CANONICAL = 'https://github.com/owner/repo';

describe('normalizeGithubRepositoryUrl', () => {
	it.each([
		['the canonical address', CANONICAL],
		['a trailing slash', 'https://github.com/owner/repo/'],
		['no scheme', 'github.com/owner/repo'],
		['www and no scheme', 'www.github.com/owner/repo'],
		['http', 'http://github.com/owner/repo'],
		['a .git suffix from the Code button', 'https://github.com/owner/repo.git'],
		['a branch page', 'https://github.com/owner/repo/tree/main'],
		['a folder on a branch', 'https://github.com/owner/repo/tree/feat/login/src/app'],
		['a file page', 'https://github.com/owner/repo/blob/main/README.md'],
		['a query and a hash', 'https://github.com/owner/repo?tab=readme-ov-file#readme'],
		['the SSH form', 'git@github.com:owner/repo.git'],
		['the ssh:// form', 'ssh://git@github.com/owner/repo.git'],
		['owner/repo on its own', 'owner/repo'],
		['surrounding spaces', '  https://github.com/owner/repo  ']
	])('accepts %s and sends the canonical address', (_label, input) => {
		const result = normalizeGithubRepositoryUrl(input);
		expect(result).toMatchObject({ ok: true, url: CANONICAL, fullName: 'owner/repo' });
	});

	it('keeps the case GitHub shows, because the API compares names as typed', () => {
		expect(normalizeGithubRepositoryUrl('github.com/GMedia/Sakala-Console/')).toMatchObject({
			url: 'https://github.com/GMedia/Sakala-Console',
			owner: 'GMedia',
			name: 'Sakala-Console'
		});
	});

	it('says whether the input was changed, so the field can show what is used', () => {
		expect(normalizeGithubRepositoryUrl(CANONICAL)).toMatchObject({ changed: false });
		expect(normalizeGithubRepositoryUrl('github.com/owner/repo')).toMatchObject({ changed: true });
	});

	it.each([
		['empty', '', REPOSITORY_URL_MESSAGES.required],
		['only spaces', '   ', REPOSITORY_URL_MESSAGES.required],
		['GitLab', 'https://gitlab.com/owner/repo', REPOSITORY_URL_MESSAGES.notGithub],
		[
			'a Sakala Console address',
			'http://app.sakala.test:5173/projects/01a0cd45',
			REPOSITORY_URL_MESSAGES.notGithub
		],
		[
			'an owner without repository',
			'https://github.com/owner',
			REPOSITORY_URL_MESSAGES.missingRepository
		],
		['GitHub itself', 'github.com', REPOSITORY_URL_MESSAGES.missingRepository],
		['a name with spaces', 'https://github.com/owner/my repo', REPOSITORY_URL_MESSAGES.unreadable],
		['a dot for a name', 'https://github.com/owner/..', REPOSITORY_URL_MESSAGES.missingRepository]
	])('refuses %s with a message that shows an example', (_label, input, message) => {
		expect(normalizeGithubRepositoryUrl(input)).toMatchObject({ ok: false, message });
		expect(message).toContain('https://github.com/owner/repo');
	});
});

describe('validateRepositoryUrl', () => {
	it('returns null for any accepted form and the message otherwise', () => {
		expect(validateRepositoryUrl('github.com/owner/repo/')).toBeNull();
		expect(validateRepositoryUrl('https://gitlab.com/owner/repo')).toBe(
			REPOSITORY_URL_MESSAGES.notGithub
		);
	});
});

/*
 * The fixture sakala-api runs too (tests/Fixtures/contracts/github-repository-urls.json there): the
 * API accepts exactly what this field accepts, and stores the same canonical address.
 */
const snakeCase = (reason: string) =>
	reason.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

describe('the shared repository URL fixture', () => {
	it.each(fixture.accepted.map((c) => [c.input, c] as const))('accepts %j', (input, expected) => {
		expect(normalizeGithubRepositoryUrl(input)).toMatchObject({
			ok: true,
			url: expected.url,
			fullName: expected.full_name,
			branch: expected.branch
		});
	});

	it.each(fixture.rejected.map((c) => [c.input, c.reason] as const))(
		'refuses %j as %s',
		(input, reason) => {
			const result = normalizeGithubRepositoryUrl(input);
			expect(result.ok).toBe(false);
			if (!result.ok) {
				expect(snakeCase(result.reason)).toBe(reason);
				expect(result.message).toBe(REPOSITORY_URL_MESSAGES[result.reason]);
			}
		}
	);

	it('names every reason the field can give', () => {
		const reasons = new Set(fixture.rejected.map((c) => c.reason));
		expect(Object.keys(REPOSITORY_URL_MESSAGES).map(snakeCase).sort()).toEqual([...reasons].sort());
	});
});

describe('matchBranchHint', () => {
	const branches = ['main', 'feat', 'feat/login', 'release/1.0'];

	it.each([
		['main', 'main'],
		['feat/login', 'feat/login'],
		['feat/login/src/app', 'feat/login'],
		['feat/other', 'feat'],
		['release/1.0/docs', 'release/1.0'],
		['gone', null],
		['mainline', null]
	])('reads %s as %s', (hint, branch) => {
		expect(matchBranchHint(hint, branches)).toBe(branch);
	});
});
