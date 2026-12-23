import type { TwoFactorProof } from '$lib/api/resources/two-factor';
import { TWO_FACTOR_METHOD } from '$lib/api/resources/two-factor';
import { TWO_FACTOR_COPY } from './copy';

/** How many recovery codes the API makes at once. */
export const RECOVERY_CODE_COUNT = 10;

/** With this few codes left, the account page suggests making new ones. */
export const LOW_RECOVERY_CODES = 3;

const TOTP_PATTERN = /^\d{6}$/;
const RECOVERY_CODE_GROUP = 5;
/** Crockford base32 without the hyphen, as sakala-api's RecoveryCodes normalizes it. */
const RECOVERY_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{10}$/;
const SECRET_GROUP = 4;

export type ProofMode = (typeof TWO_FACTOR_METHOD)[keyof typeof TWO_FACTOR_METHOD];

const strip = (value: string) => value.replace(/[\s-]+/g, '');

/** Authenticator apps show `123 456`, and that is how people copy it. */
export function normalizeTotp(value: string): string {
	return strip(value);
}

/** Case, spaces, and hyphens do not matter, and I, L, and O read as 1, 1, and 0, like in the API. */
export function normalizeRecoveryCode(value: string): string {
	const characters = strip(value).toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
	return characters.length > RECOVERY_CODE_GROUP
		? `${characters.slice(0, RECOVERY_CODE_GROUP)}-${characters.slice(RECOVERY_CODE_GROUP)}`
		: characters;
}

/** What is wrong with a typed code before it is sent, so a typo does not cost an attempt. */
export function proofProblem(mode: ProofMode, value: string): string | null {
	if (mode === TWO_FACTOR_METHOD.totp) {
		const code = normalizeTotp(value);
		if (!code) return TWO_FACTOR_COPY.codeMissing;
		return TOTP_PATTERN.test(code) ? null : TWO_FACTOR_COPY.codeMalformed;
	}
	const code = strip(normalizeRecoveryCode(value));
	if (!code) return TWO_FACTOR_COPY.recoveryCodeMissing;
	return RECOVERY_CODE_PATTERN.test(code) ? null : TWO_FACTOR_COPY.recoveryCodeMalformed;
}

export function toProof(mode: ProofMode, value: string): TwoFactorProof {
	return mode === TWO_FACTOR_METHOD.totp
		? { code: normalizeTotp(value) }
		: { recovery_code: normalizeRecoveryCode(value) };
}

/** `JBSW Y3DP ...`: easier to type into an app, which ignores the spaces. */
export function groupSecret(secret: string): string {
	return secret.match(new RegExp(`.{1,${SECRET_GROUP}}`, 'g'))?.join(' ') ?? secret;
}

export const RECOVERY_CODES_FILE_NAME = 'sakala-kode-cadangan.txt';

/** The downloaded file names the account, for someone who has more than one. */
export function recoveryCodesFile(codes: readonly string[], email: string | undefined): string {
	const account = email ? [`Akun: ${email}`] : [];
	return [TWO_FACTOR_COPY.fileTitle, ...account, TWO_FACTOR_COPY.fileUse, '', ...codes, ''].join(
		'\n'
	);
}
