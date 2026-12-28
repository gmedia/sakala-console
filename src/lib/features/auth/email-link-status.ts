export type EmailLinkStatus = 'success' | 'error' | 'unknown';

/** The API only sends `success` or `error`. Anything else must not read as either. */
export function parseEmailLinkStatus(value: string | null): EmailLinkStatus {
	return value === 'success' || value === 'error' ? value : 'unknown';
}

export type AuthStatusContent = {
	tone: EmailLinkStatus;
	title: string;
	description: string;
};

export const EMAIL_VERIFIED_CONTENT: Record<EmailLinkStatus, AuthStatusContent> = {
	success: {
		tone: 'success',
		title: 'Verifikasi email berhasil',
		description: 'Masuk untuk mulai menyiapkan proyek pertamamu.'
	},
	error: {
		tone: 'error',
		title: 'Tautan verifikasi tidak berlaku',
		description: 'Tautan ini salah atau sudah kedaluwarsa; minta tautan baru di bawah.'
	},
	unknown: {
		tone: 'unknown',
		title: 'Status verifikasi tidak diketahui',
		description: 'Coba masuk; kalau emailmu belum terverifikasi, minta tautan baru di sana.'
	}
};

/** What became of the campus verification that a `campus=1` link starts with the email's. */
export type CampusSignupResult = 'verified' | 'refused';

/** Anything else, a missing value included, says nothing about the campus. */
export function parseCampusSignupResult(value: string | null): CampusSignupResult | null {
	return value === 'verified' || value === 'refused' ? value : null;
}

const CAMPUS_SIGNUP_CONTENT: Record<CampusSignupResult, AuthStatusContent> = {
	verified: {
		tone: 'success',
		title: 'Email dan kampus terverifikasi',
		description:
			'Masuk untuk mulai; verifikasi kampusnya bisa kamu lepas kapan saja di Pengaturan, tab Kampus.'
	},
	refused: {
		tone: 'success',
		title: 'Email terverifikasi, kampus belum',
		description:
			'Kamu sudah bisa masuk; untuk kampusnya, minta kode verifikasi di Pengaturan, tab Kampus.'
	}
};

export function emailVerifiedContent(
	status: EmailLinkStatus,
	campus: CampusSignupResult | null
): AuthStatusContent {
	return status === 'success' && campus
		? CAMPUS_SIGNUP_CONTENT[campus]
		: EMAIL_VERIFIED_CONTENT[status];
}

export const EMAIL_CHANGED_CONTENT: Record<EmailLinkStatus, AuthStatusContent> = {
	success: {
		tone: 'success',
		title: 'Email berhasil diganti',
		description: 'Mulai sekarang, masuk ke Sakala memakai alamat email yang baru.'
	},
	error: {
		tone: 'error',
		title: 'Tautan ganti email tidak berlaku',
		description: 'Tautan ini salah, sudah dipakai, atau kedaluwarsa; minta lagi dari Pengaturan.'
	},
	unknown: {
		tone: 'unknown',
		title: 'Status ganti email tidak diketahui',
		description: 'Cek email akunmu di Pengaturan.'
	}
};
