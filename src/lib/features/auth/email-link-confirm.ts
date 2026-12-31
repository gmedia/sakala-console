import { ApiError, NetworkError } from '$lib/api/errors';

/** The fields the API always signs. A link without one cannot be valid; no need to ask. */
export function isCompleteEmailLink(params: URLSearchParams): boolean {
	return ['user', 'hash', 'expires', 'signature'].every((name) => Boolean(params.get(name)));
}

/** The button also starts campus verification for the account, which the page has to say. */
export function startsCampusVerification(params: URLSearchParams): boolean {
	return params.getAll('campus').includes('1');
}

export type EmailLinkFailure =
	/** The link is of no use any more: a new one is needed. */
	{ kind: 'invalid' } | { kind: 'retry'; title: string; description: string };

/**
 * What a failed press means. Without an answer the change may have been applied, and an error after
 * that says nothing about the press before it, so no text claims that nothing happened. Pressing
 * again is harmless either way.
 */
export function emailLinkFailure(error: unknown): EmailLinkFailure {
	if (error instanceof NetworkError) {
		return {
			kind: 'retry',
			title: 'Sakala tidak bisa dihubungi',
			description: 'Periksa koneksi internetmu, lalu coba lagi.'
		};
	}
	if (error instanceof ApiError && error.status === 422) return { kind: 'invalid' };
	if (error instanceof ApiError && error.isRateLimited) {
		return {
			kind: 'retry',
			title: 'Terlalu banyak permintaan',
			description: error.retryAfterSeconds
				? `Tunggu ${error.retryAfterSeconds} detik, lalu coba lagi dari halaman ini.`
				: 'Tunggu sebentar, lalu coba lagi dari halaman ini.'
		};
	}
	return {
		kind: 'retry',
		title: 'Belum ada kepastian dari Sakala',
		description: 'Ada kendala di server Sakala; coba lagi sebentar lagi dari halaman ini.'
	};
}
