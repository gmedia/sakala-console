/**
 * Every pasted variable is stored as a secret unless the user turns that off. When they do, the
 * ones that look like credentials stay secret, and the panel names them. This only picks a safer
 * default the user can see; it never makes a value readable on its own.
 *
 * The name rules are the ones the API uses to mask logs (`secret-key-rules.json`, shared with
 * sakala-api), and the value shapes are the ones the failure summary masks, so a variable that
 * would be hidden in a log is also kept secret here.
 */
import { valueHasSecretShape } from '../../secrets/redact-secrets';
import { isSecretKeyName } from '../../secrets/secret-key-rules';

/** A name frameworks give to credentials: `DB_PASSWORD`, `DB_PASS`, `JWT_SECRET`, `APP_KEY`. */
export function keyLooksLikeSecret(key: string): boolean {
	return isSecretKeyName(key);
}

/** A value shaped like a published token format, a private key, or a URL that carries a password. */
export function valueLooksLikeSecret(value: string): boolean {
	return valueHasSecretShape(value);
}

export function looksLikeSecret(key: string, value: string): boolean {
	return keyLooksLikeSecret(key) || valueLooksLikeSecret(value);
}
