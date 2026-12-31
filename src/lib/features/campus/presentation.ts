import {
	ApiError,
	CAMPUS_ERROR_CODES,
	EMAIL_DELIVERY_UNAVAILABLE,
	getErrorMessage
} from '$lib/api/errors';
import { CAMPUS_NOT_ELIGIBLE_REASON, parseCampusRefusal } from '$lib/api/resources/campus-refusals';
import {
	CAMPUS_STATUS,
	PROFILE_SOURCE,
	type CampusVerificationStatus
} from '$lib/api/resources/institution-verification';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { formatDate, formatDuration } from '$lib/utils/date';

/**
 * The Kampus tab of account settings (ADR-025). Every sentence here is one state or one refusal
 * (docs/UI_GUIDELINES.md, text budget); the rules behind them sit in one "Pelajari".
 */

/** Whether this server offers campus verification; only then the tab exists and asks the API. */
export function campusVerificationEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.campus_verification?.enabled === true;
}

/** The design's renewal hint starts 60 days before the end; the API accepts a renewal any time. */
export const RENEWAL_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The code the API mails: six digits. Spaces are dropped, as the API does. */
export const CODE_LENGTH = 6;

export function normalizeCode(raw: string): string {
	return raw.replace(/\s+/g, '');
}

export function codeProblem(raw: string): string | null {
	const code = normalizeCode(raw);
	if (!code) return 'Isi kode dari email kampusmu.';
	return /^\d{6}$/.test(code) ? null : `Kode terdiri dari ${CODE_LENGTH} angka.`;
}

export const CAMPUS_COPY = {
	title: 'Verifikasi kampus',
	lead: 'Verifikasi email kampus untuk memakai batas Kampus terverifikasi.',
	emailLabel: 'Email kampus',
	emailHint: 'Contoh: nama@mhs.kampusmu.ac.id.',
	emailMissing: 'Isi email kampusmu.',
	send: 'Kirim kode',
	sending: 'Mengirim...',
	codeLabel: 'Kode verifikasi',
	confirm: 'Verifikasi',
	confirming: 'Memeriksa...',
	resend: 'Kirim ulang kode',
	changeEmail: 'Ganti email',
	cancel: 'Batal',
	renew: 'Verifikasi ulang',
	adminProfile: 'Batas dari admin yang berlaku untuk workspace pribadimu.',
	verified: 'Email kampus terverifikasi.',
	codeSent: (email: string) => `Kode dikirim ke ${email}.`,
	learnTopic: 'verifikasi kampus',
	releaseTitle: 'Lepas verifikasi kampus',
	releaseBody: 'Batas kampus tetap berlaku 30 hari, lalu dilepas.',
	release: 'Lepas verifikasi',
	releaseDialogTitle: 'Lepas verifikasi kampus?',
	releaseDialogText:
		'Batas Kampus terverifikasi tetap berlaku 30 hari, lalu dilepas. Selama itu email ini tidak bisa dipakai akun lain.',
	released: 'Verifikasi kampus dilepas. Batasnya berlaku 30 hari lagi.',
	releaseBodyAdmin:
		'Email ini tetap tercatat di akunmu 30 hari, dan batas dari admin tidak berubah.',
	releaseDialogTextAdmin:
		'Email ini tetap tercatat di akunmu 30 hari, lalu dilepas, dan selama itu tidak bisa dipakai akun lain. Batas dari admin untuk workspace pribadimu tidak berubah.',
	releasedAdmin: 'Verifikasi kampus dilepas. Emailnya tetap tercatat 30 hari lagi.',
	releaseFailed: 'Verifikasi belum dilepas. Coba lagi.',
	loadFailed: 'Status verifikasi kampus belum bisa dimuat.',
	retry: 'Coba lagi'
} as const;

/** The rules, behind "Pelajari". Numbers from sakala-api docs/CAMPUS_VERIFICATION.md. */
export const CAMPUS_LEARN = [
	'Kode dikirim ke email kampusmu dan berlaku 30 menit.',
	'Verifikasi berlaku 12 bulan, lalu ada masa tenggang 30 hari sebelum batas kampus dilepas.',
	'Satu email kampus hanya untuk satu akun.',
	'Setelah batas dilepas, database yang melebihi batas akun biasa dikunci. Datanya tidak dihapus, dan kuncinya terbuka lagi setelah kamu verifikasi.',
	'Kode tidak datang? Periksa folder spam, lalu kirim ulang.'
] as const;

const clockFormat = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

/** `10.30`, in the browser's time zone like every date on this page. */
export function formatClock(iso: string): string {
	return clockFormat.format(new Date(iso));
}

export function institutionLabel(institution: { domain: string; name: string | null } | null) {
	return institution ? (institution.name ?? institution.domain) : null;
}

export type CampusState = 'none' | 'verified' | 'grace' | 'expired' | 'revoked';

export type CampusView = {
	state: CampusState;
	badge: { label: string; tone: BadgeTone } | null;
	/** One sentence about the claim in force or last in force, or null. */
	sentence: string | null;
	/** The claim still grants the profile (verified or grace), so the address is held. */
	active: boolean;
	/** Renewing is the next thing to do: in grace, or within the window before the end. */
	renewalDue: boolean;
	/** "Batas dari admin yang berlaku": an admin's profile wins over the campus one. */
	adminProfile: boolean;
};

function stateOf(status: string): CampusState {
	switch (status) {
		case CAMPUS_STATUS.verified:
		case CAMPUS_STATUS.grace:
		case CAMPUS_STATUS.expired:
		case CAMPUS_STATUS.revoked:
			return status;
		default:
			// `none`, and any status a newer API adds: offer the form, claim nothing.
			return 'none';
	}
}

const date = (iso: string | null) => (iso ? formatDate(iso) : null);

export function campusView(status: CampusVerificationStatus, now: number = Date.now()): CampusView {
	const state = stateOf(status.status);
	const active = state === 'verified' || state === 'grace';
	const adminProfile = active && status.profile_source === PROFILE_SOURCE.admin;
	const until = status.verified_until ? new Date(status.verified_until).getTime() : null;

	switch (state) {
		case 'verified': {
			const renewalDue = until !== null && until - now <= RENEWAL_WINDOW_DAYS * DAY_MS;
			const end = date(status.verified_until);
			return {
				state,
				badge: { label: 'Terverifikasi', tone: 'success' },
				sentence: end
					? renewalDue
						? adminProfile
							? `Berakhir ${end}.`
							: `Berakhir ${end}. Verifikasi ulang supaya batasnya tetap berlaku.`
						: `Berlaku sampai ${end}.`
					: null,
				active,
				renewalDue,
				adminProfile
			};
		}
		case 'grace': {
			const end = date(status.grace_ends_at);
			return {
				state,
				badge: { label: 'Masa tenggang', tone: 'warning' },
				// Under an admin's profile the campus limits never applied: only the address is held.
				sentence: adminProfile
					? end
						? `Email ini tetap tercatat di akunmu sampai ${end}.`
						: 'Verifikasi ulang supaya email ini tetap tercatat.'
					: end
						? `Batas kampus berlaku sampai ${end}. Verifikasi ulang supaya tidak dilepas.`
						: 'Verifikasi ulang supaya batas kampus tidak dilepas.',
				active,
				renewalDue: true,
				adminProfile
			};
		}
		case 'expired': {
			const end = date(status.ended_at ?? status.grace_ends_at);
			return {
				state,
				badge: { label: 'Berakhir', tone: 'neutral' },
				sentence: end
					? `Verifikasi berakhir ${end}. Verifikasi lagi untuk memakai batas kampus.`
					: 'Verifikasi lagi untuk memakai batas kampus.',
				active,
				renewalDue: false,
				adminProfile
			};
		}
		case 'revoked': {
			const end = date(status.ended_at);
			const when = end ? ` ${end}` : '';
			const reason = status.revoked_reason?.trim();
			return {
				state,
				badge: { label: 'Dicabut', tone: 'error' },
				sentence: reason
					? `Dicabut admin${when}: ${/[.!?]$/.test(reason) ? reason : `${reason}.`}`
					: `Dicabut admin${when}.`,
				active,
				renewalDue: false,
				adminProfile
			};
		}
		default:
			return {
				state,
				badge: null,
				sentence: null,
				active: false,
				renewalDue: false,
				adminProfile: false
			};
	}
}

export type ReleaseCopy = { body: string; dialogText: string; released: string };

/**
 * What releasing says. The campus limits carry on for the 30-day grace; under an admin's profile
 * they never applied, so only the address is held, and the admin's limits stay.
 */
export function releaseCopy(status: CampusVerificationStatus | undefined): ReleaseCopy {
	return status?.profile_source === PROFILE_SOURCE.admin
		? {
				body: CAMPUS_COPY.releaseBodyAdmin,
				dialogText: CAMPUS_COPY.releaseDialogTextAdmin,
				released: CAMPUS_COPY.releasedAdmin
			}
		: {
				body: CAMPUS_COPY.releaseBody,
				dialogText: CAMPUS_COPY.releaseDialogText,
				released: CAMPUS_COPY.released
			};
}

/** The waiting code, said in one sentence; a code past its time asks for a new one. */
export function pendingSentence(
	pending: NonNullable<CampusVerificationStatus['pending']>,
	now: number = Date.now()
): { text: string; expired: boolean } {
	const expiresAt = pending.code_expires_at ? new Date(pending.code_expires_at).getTime() : null;
	if (expiresAt !== null && expiresAt <= now) {
		return {
			text: `Kode untuk ${pending.email} sudah tidak berlaku. Kirim kode baru.`,
			expired: true
		};
	}
	return {
		text: pending.code_expires_at
			? `Kode dikirim ke ${pending.email}, berlaku sampai pukul ${formatClock(pending.code_expires_at)}.`
			: `Kode dikirim ke ${pending.email}.`,
		expired: false
	};
}

/** `40 menit`, `1 jam 5 menit`: rounded up to the minute once it is a minute or more. */
export function waitText(seconds: number): string {
	return seconds < 60
		? formatDuration(Math.max(seconds, 1))
		: formatDuration(Math.ceil(seconds / 60) * 60);
}

/** Where a refusal shows: under the email field, under the code field, or above the buttons. */
export type CampusErrorPlace = 'email' | 'code' | 'form';

export type CampusErrorView = { place: CampusErrorPlace; message: string };

/**
 * One sentence per refusal, keyed by `code` (docs/CAMPUS_VERIFICATION.md). Field validation from
 * Laravel (`errors.email`, `errors.code`) shows under its field as the API words it.
 */
export function campusErrorView(error: unknown, fallback: string): CampusErrorView {
	if (!(error instanceof ApiError)) {
		return { place: 'form', message: getErrorMessage(error, fallback) };
	}
	switch (error.code) {
		case CAMPUS_ERROR_CODES.notEligible: {
			// `address`: the domain is fine, the way the address is written is not (quotes, brackets,
			// accented letters). An API without `reason` means the domain, as before.
			const details = parseCampusRefusal(CAMPUS_ERROR_CODES.notEligible, error.details);
			return {
				place: 'email',
				message:
					details?.reason === CAMPUS_NOT_ELIGIBLE_REASON.address
						? 'Tulis email kampusmu tanpa tanda kutip, tanda kurung, atau huruf beraksen, misalnya nama@mhs.kampusmu.ac.id.'
						: 'Pakai email kampus yang berakhiran .ac.id, misalnya nama@mhs.kampusmu.ac.id.'
			};
		}
		case CAMPUS_ERROR_CODES.domainBlocked:
			return {
				place: 'email',
				message:
					'Email dari domain ini belum diterima untuk verifikasi kampus. Hubungi admin Sakala kalau ini keliru.'
			};
		case CAMPUS_ERROR_CODES.revoked:
			return {
				place: 'email',
				message:
					'Admin Sakala mencabut verifikasi email ini di akunmu. Pakai email lain, atau hubungi admin Sakala.'
			};
		case CAMPUS_ERROR_CODES.codeInvalid:
			return {
				place: 'code',
				message: 'Kode salah atau sudah tidak berlaku. Periksa lagi, atau kirim ulang kode.'
			};
		case CAMPUS_ERROR_CODES.taken:
			return {
				place: 'form',
				message:
					'Email kampus ini sudah dipakai akun lain. Kalau itu bukan kamu, hubungi admin Sakala.'
			};
		case CAMPUS_ERROR_CODES.full:
			return {
				place: 'form',
				message: 'Kuota verifikasi kampus di Sakala sedang penuh. Coba lagi nanti.'
			};
		case CAMPUS_ERROR_CODES.rateLimited: {
			const details = parseCampusRefusal(CAMPUS_ERROR_CODES.rateLimited, error.details);
			return {
				place: 'form',
				message: details
					? `Terlalu banyak permintaan kode. Coba lagi dalam ${waitText(details.retry_after_seconds)}.`
					: 'Terlalu banyak permintaan kode. Tunggu sebentar, lalu coba lagi.'
			};
		}
		case CAMPUS_ERROR_CODES.accountUnverified:
			return {
				place: 'form',
				message: 'Verifikasi email akunmu dulu di Akun dan keamanan, lalu kirim kode kampus lagi.'
			};
		case EMAIL_DELIVERY_UNAVAILABLE:
			return {
				place: 'form',
				message:
					'Sakala sedang tidak bisa mengirim email, jadi kode belum terkirim. Coba lagi nanti.'
			};
		case CAMPUS_ERROR_CODES.unavailable:
			return {
				place: 'form',
				message:
					'Verifikasi kampus sedang tidak tersedia. Coba lagi nanti, atau hubungi admin Sakala.'
			};
	}
	const field = error.errors.email?.[0] ?? null;
	if (field) return { place: 'email', message: field };
	const codeField = error.errors.code?.[0] ?? null;
	if (codeField) return { place: 'code', message: `Kode terdiri dari ${CODE_LENGTH} angka.` };
	return { place: 'form', message: getErrorMessage(error, fallback) };
}

/**
 * The account email as the first suggestion of the form: when the API offers verification for it, and
 * otherwise when it reads as a campus address. A null offer does not rule the address out (a claim
 * that is up for renewal has none), and the API still decides when the code is asked for.
 */
export function suggestedCampusEmail(
	accountEmail: string | undefined,
	offer?: CampusVerificationStatus['account_email_offer']
): string {
	if (accountEmail && offer) return accountEmail;
	return accountEmail && /\.ac\.id$/i.test(accountEmail) ? accountEmail : '';
}
