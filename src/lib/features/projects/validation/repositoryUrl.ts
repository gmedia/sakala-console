/**
 * What people paste into "URL GitHub publik" is rarely the bare repository address: it comes from
 * the address bar of a file or a branch, from the Code button (`.git`, or the SSH form), or is
 * typed without `https://`. Each of those names one repository, so it is accepted and sent to the
 * API in one form, `https://github.com/owner/repo` (Postel's Law). Only GitHub is supported.
 *
 * Built on the platform `URL` parser. `hosted-git-info` was tried first: it refuses the forms
 * without a scheme and the `/blob/` links, and reads `#readme` as a branch, so it would need the
 * same rules around it.
 *
 * The API accepts exactly these forms (`App\Support\GitHub\RepositoryParser`): both run the shared
 * fixture `github-repository-urls.fixture.json`, so a form one side takes the other never refuses.
 */

export const GITHUB_HOST = 'github.com';
export const GITHUB_REPOSITORY_EXAMPLE = 'https://github.com/owner/repo';

/** GitHub's own rules: owner up to 39 characters, repository names without spaces or slashes. */
const OWNER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
/** A branch name from the URL is only a hint; one git would refuse is dropped (as the API does). */
const BRANCH_PATTERN =
	// eslint-disable-next-line no-control-regex
	/^(?!\/)(?!-)(?!.*(?:\.\.|\/\/|@\{|\.lock$|[/.]$))[^\x00-\x20\x7F~^:?*[\\]{1,255}$/;
/** `/owner/repo/tree/<branch>`: the page GitHub shows for a branch. */
const BRANCH_PAGE_SEGMENT = 'tree';
const WEB_PROTOCOLS = ['http:', 'https:'];
const SSH_PREFIX = /^(?:ssh:\/\/)?git@github\.com[:/]/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const GIT_SUFFIX = /\.git$/i;
/** `owner/repo` on its own, the way GitHub writes it in titles and READMEs. */
const SHORTHAND = /^([^/\s:.]+)\/([^/\s]+?)\/?$/;

export const REPOSITORY_URL_MESSAGES = {
	required: `Tempel alamat repository GitHub, contohnya ${GITHUB_REPOSITORY_EXAMPLE}.`,
	notGithub: `Sakala baru bisa membaca repository dari GitHub. Tempel alamat seperti ${GITHUB_REPOSITORY_EXAMPLE}.`,
	missingRepository: `Alamat ini belum menyebut nama repository-nya. Contoh lengkapnya: ${GITHUB_REPOSITORY_EXAMPLE}.`,
	unreadable: `Alamat ini tidak terbaca sebagai repository GitHub. Contoh yang bisa dipakai: ${GITHUB_REPOSITORY_EXAMPLE}.`,
	credentials: `Alamat ini berisi nama pengguna, kata sandi, atau token. Hapus bagian itu dan tempel alamat seperti ${GITHUB_REPOSITORY_EXAMPLE}.`
} as const;

/** Why an input names no repository; the API answers the same reasons with its own wording. */
export type RepositoryUrlReason = keyof typeof REPOSITORY_URL_MESSAGES;

export type NormalizedRepositoryUrl = {
	ok: true;
	/** Always `https://github.com/owner/repo`, the form the API stores. */
	url: string;
	owner: string;
	name: string;
	fullName: string;
	/** The input was not already the canonical address, so the field says which one is used. */
	changed: boolean;
	/**
	 * Everything after `tree/` on a branch page (`feat/login` from `.../tree/feat/login`), or null.
	 * A folder inside a branch reads as part of it, so match it against the branch list
	 * (`matchBranchHint`) before using it.
	 */
	branch: string | null;
};

export type RepositoryUrlError = { ok: false; reason: RepositoryUrlReason; message: string };

function refuse(reason: RepositoryUrlReason): RepositoryUrlError {
	return { ok: false, reason, message: REPOSITORY_URL_MESSAGES[reason] };
}

function branchFrom(rest: string[]): string | null {
	if (rest[0] !== BRANCH_PAGE_SEGMENT || rest.length < 2) return null;
	let branch: string;
	try {
		branch = rest.slice(1).map(decodeURIComponent).join('/');
	} catch {
		return null;
	}
	return BRANCH_PATTERN.test(branch) ? branch : null;
}

function parseLoosely(input: string): URL | null {
	let candidate = `https://${input}`;
	if (SSH_PREFIX.test(input)) candidate = input.replace(SSH_PREFIX, `https://${GITHUB_HOST}/`);
	else if (SCHEME.test(input)) candidate = input;
	try {
		return new URL(candidate);
	} catch {
		return null;
	}
}

export function normalizeGithubRepositoryUrl(
	raw: string
): NormalizedRepositoryUrl | RepositoryUrlError {
	const input = raw.trim();
	if (!input) return refuse('required');

	const shorthand = input.match(SHORTHAND);
	const parsed = parseLoosely(shorthand ? `${GITHUB_HOST}/${shorthand[1]}/${shorthand[2]}` : input);
	if (!parsed || !WEB_PROTOCOLS.includes(parsed.protocol)) return refuse('unreadable');

	const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
	if (host !== GITHUB_HOST) return refuse('notGithub');
	if (parsed.username || parsed.password) return refuse('credentials');
	if (parsed.port) return refuse('unreadable');

	// Anything after owner/repo (tree/<branch>, blob/<path>, issues, a hash) points inside the same
	// repository.
	const [owner, rawName, ...rest] = parsed.pathname.split('/').filter(Boolean);
	if (!owner || !rawName) return refuse('missingRepository');

	const name = rawName.replace(GIT_SUFFIX, '');
	if (!OWNER_PATTERN.test(owner) || !NAME_PATTERN.test(name) || /^\.+$/.test(name)) {
		return refuse('unreadable');
	}

	const url = `https://${GITHUB_HOST}/${owner}/${name}`;
	return {
		ok: true,
		url,
		owner,
		name,
		fullName: `${owner}/${name}`,
		changed: input !== url,
		branch: branchFrom(rest)
	};
}

/**
 * The branch a `tree/<branch>` hint names among the repository's branches: the hint itself, or the
 * longest branch it starts with (`feat/login/src/app` on a repository with `feat/login`). Null when
 * none fits, so the caller keeps the default branch.
 */
export function matchBranchHint(hint: string, branches: readonly string[]): string | null {
	if (branches.includes(hint)) return hint;
	const prefixes = branches.filter((branch) => hint.startsWith(`${branch}/`));
	return prefixes.length ? prefixes.reduce((a, b) => (b.length > a.length ? b : a)) : null;
}

/** The message to show under the field, or null when the input names a GitHub repository. */
export function validateRepositoryUrl(url: string): string | null {
	const result = normalizeGithubRepositoryUrl(url);
	return result.ok ? null : result.message;
}
