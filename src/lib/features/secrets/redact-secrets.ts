/**
 * Masks what looks like a credential before text leaves the browser (the failure summary), and
 * tells the `.env` import whether a value has a credential's shape. It is a safety net, not a
 * guarantee, which is why the summary also asks people to read it before sharing.
 *
 * The same rules, in the same order, as sakala-api `SecretRedactionService`, so a line looks the
 * same in the log viewer and in a copied summary: shapes first (private keys, auth headers, URL
 * passwords, tokens with a published format), then `NAME=value` pairs whose name
 * `isSecretKeyName` calls secret. Token shapes follow gitleaks v8.30.1 (`config/gitleaks.toml`,
 * MIT, https://github.com/gitleaks/gitleaks); scanners such as gitleaks and secretlint are
 * repository CLIs and do not run in a browser.
 */
import { isSecretKeyName, secretKeyWords } from './secret-key-rules';

/** The API stores `[REDACTED]` in logs; the summary uses the same marker so both read alike. */
export const REDACTED = '[REDACTED]';

/** Header names whose value is `<scheme> <credential>`; the header rule keeps the scheme. */
const AUTH_HEADERS = ['AUTHORIZATION', 'PROXY_AUTHORIZATION'];

type Rule = [pattern: RegExp, replace: string | ((...groups: string[]) => string)];

const SHAPE_RULES: Rule[] = [
	// Private key blocks, cut at the end of the text when the END line is missing. gitleaks `private-key`.
	[
		/-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]*?-----END[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----|[\s\S]*)/g,
		REDACTED
	],
	// `Authorization: Bearer x`, `"authorization":"Basic x"`: the name and scheme stay.
	[
		/\b((?:Proxy-)?Authorization\\?["']?[ \t]*[:=][ \t]*\\?["']?)(?:([A-Za-z][A-Za-z0-9_-]*)[ \t]+)?([^\s"'\\,;]+)/gi,
		(_match, head: string, scheme?: string) => `${head}${scheme ? `${scheme} ` : ''}${REDACTED}`
	],
	// Cookie and Set-Cookie lines carry session tokens; the whole value goes.
	[/(?<![A-Za-z0-9_-])((?:Set-)?Cookie[ \t]*:[ \t]*)[^\r\n]+/gi, `$1${REDACTED}`],
	// A bearer or basic credential outside a header. It needs a digit, so "Bearer token" stays.
	[
		/\b([Bb]earer|[Bb]asic)[ \t]+(?=[A-Za-z0-9._~+/-]*\d)[A-Za-z0-9._~+/-]{8,}=*/g,
		`$1 ${REDACTED}`
	],
	// scheme://user:password@host for every scheme: the user and the host stay, the password goes.
	[/\b([a-z][a-z0-9+.-]{0,31}:\/\/[^\s/?#@:]*):[^\s/?#]*@/gi, `$1:${REDACTED}@`],
	// gitleaks `aws-access-token`.
	[/\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b/g, REDACTED],
	// gitleaks `github-*` fix the length (36 and 82); any length here, so a cut token is caught.
	[/\bgh[pousr]_[A-Za-z0-9_-]+/g, REDACTED],
	[/\bgithub_pat_[A-Za-z0-9_-]+/g, REDACTED],
	// gitleaks `gitlab-pat`, `npm-access-token`.
	[/\bglpat-[\w-]{20,}/g, REDACTED],
	[/\bnpm_[A-Za-z0-9]{36}\b/g, REDACTED],
	// gitleaks `stripe-access-token`: secret and restricted keys; `pk_` keys are public.
	[/\b(?:sk|rk)_(?:test|live|prod)_[A-Za-z0-9]{10,99}/g, REDACTED],
	// gitleaks `slack-*-token`, `slack-app-token`, `slack-webhook-url`.
	[/\bxox[abeoprs]-[0-9A-Za-z-]{10,}/g, REDACTED],
	[/\bxapp-\d-[A-Za-z0-9]+-\d+-[A-Za-z0-9]+/g, REDACTED],
	[/\bhooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9+/]{43,56}/g, REDACTED],
	// gitleaks `gcp-api-key`, and `jwt` with 10 characters per part instead of 17.
	[/\bAIza[\w-]{35}(?![\w-])/g, REDACTED],
	[/\bey[A-Za-z0-9_-]{10,}\.ey[A-Za-z0-9_/-]{10,}\.(?:[A-Za-z0-9_/-]{10,}={0,2})?/g, REDACTED],
	// Not in gitleaks: Laravel's APP_KEY format.
	[/\bbase64:[A-Za-z0-9+/]{32,}={0,2}/g, REDACTED]
];

/** The name and separator of `NAME=value`, `NAME: value`, `"name": "value"`, `--name=value`. */
const PAIR_KEY =
	/(?<![A-Za-z0-9_.])(\\?["']?)([A-Za-z_][A-Za-z0-9_.-]{0,127})\1[ \t]*(?:=>|:=|=|:)[ \t]*/g;

/** The value right after it: quoted to the closing quote on the line, or up to a space, quote, or `&`. */
const PAIR_VALUE = /"(?:[^"\\\r\n]|\\.)*"|\\"(?:[^"\\\r\n]|\\[^"\r\n])*\\"|'[^'\r\n]*'|[^\s"'&]+/y;

function redactShapes(text: string): string {
	return SHAPE_RULES.reduce(
		(current, [pattern, replace]) =>
			typeof replace === 'string'
				? current.replace(pattern, replace)
				: current.replace(pattern, replace as (...groups: string[]) => string),
		text
	);
}

/** Keeps the quotes around a masked value so JSON stays JSON. */
function quoted(value: string): string {
	for (const quote of ['\\"', '"', "'"]) {
		if (value.length >= 2 * quote.length && value.startsWith(quote) && value.endsWith(quote)) {
			return `${quote}${REDACTED}${quote}`;
		}
	}
	return REDACTED;
}

function keepsValue(name: string, value: string): boolean {
	// The header rule owns Authorization; in `https://user:[REDACTED]@host` the host stays.
	return AUTH_HEADERS.includes(secretKeyWords(name).join('_')) || value.startsWith(`${REDACTED}@`);
}

/**
 * Walks the pairs left to right. A pair whose name is not secret keeps its value, and the scan goes
 * on from the start of that value, so `env: DB_PASSWORD=x` is still found.
 */
function redactPairs(text: string): string {
	const pairKey = new RegExp(PAIR_KEY);
	const pairValue = new RegExp(PAIR_VALUE);
	let redacted = '';
	let offset = 0;

	for (;;) {
		pairKey.lastIndex = offset;
		const key = pairKey.exec(text);
		if (!key) return redacted + text.slice(offset);

		const valueStart = key.index + key[0].length;
		redacted += text.slice(offset, valueStart);
		offset = valueStart;
		if (!isSecretKeyName(key[2])) continue;

		pairValue.lastIndex = valueStart;
		const value = pairValue.exec(text);
		if (!value) continue;

		redacted += keepsValue(key[2], value[0]) ? value[0] : quoted(value[0]);
		offset = valueStart + value[0].length;
	}
}

export function redactSecrets(text: string): string {
	return redactPairs(redactShapes(text));
}

/** A value with a credential's shape: a token format, a private key, or a URL with a password. */
export function valueHasSecretShape(value: string): boolean {
	const trimmed = value.trim();
	return trimmed !== '' && redactShapes(trimmed) !== trimmed;
}
