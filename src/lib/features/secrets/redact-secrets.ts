/**
 * Masks what looks like a credential before text leaves the browser (the failure summary), and
 * tells the `.env` import whether a value has a credential's shape. It is a safety net, not a
 * guarantee, which is why the summary also asks people to read it before sharing.
 *
 * The same rules, in the same order, as sakala-api `SecretRedactionService`, so a line looks the
 * same in the log viewer and in a copied summary: shapes first (private keys, auth headers,
 * cookies, URL passwords, command-line passwords, tokens with a published format, XML values),
 * then `NAME=value` pairs whose name `isSecretKeyName` calls secret. Token shapes follow gitleaks
 * v8.30.1 (`config/gitleaks.toml`, MIT, https://github.com/gitleaks/gitleaks); scanners such as
 * gitleaks and secretlint are repository CLIs and do not run in a browser.
 *
 * JavaScript has no possessive quantifiers, so every pattern is written so that a failed match
 * cannot rescan the same run of characters from many starting points: token starts sit after a
 * boundary the token itself cannot contain, and look-ahead windows are bounded.
 */
import { isSecretKeyName, secretKeyWords } from './secret-key-rules';

/** The API stores `[REDACTED]` in logs; the summary uses the same marker so both read alike. */
export const REDACTED = '[REDACTED]';

/** Values longer than this are treated as a credential without running the patterns. */
export const MAX_SHAPE_CHECK_LENGTH = 16_384;

/** Normalized names the auth header rule owns. */
const AUTH_HEADERS = ['AUTHORIZATION', 'PROXY_AUTHORIZATION', 'X_AUTHORIZATION'];

type Replacer = (substring: string, ...groups: string[]) => string;
type Rule = [pattern: RegExp, replace: string | Replacer];

const SHAPE_RULES: Rule[] = [
	// Private key blocks, cut at the end of the text when the END line is missing. gitleaks `private-key`.
	[
		/-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]*?-----END[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----|[\s\S]*)/g,
		REDACTED
	],
	// Authorization in every shape logs print it (header, JSON, `=>`, `:=`, a Python tuple, a Go map,
	// a VarDumper array): the name and scheme stay, the credential goes; Digest to the end of the line.
	// A value already `[REDACTED]` or `<scheme> [REDACTED]` (by sakala-agent or an earlier pass) is
	// left alone: the look-aheads refuse it, the prefix is taken atomically through a look-ahead and
	// back-reference (JavaScript has no possessive `?+`), and a credential never contains `[`.
	[
		/\b((?:proxy-|x-)?authorization(?:\\?["'][ \t]*,|\\?["']?[ \t]*(?::=|=>|:(?!=)|=(?!>)))[ \t]*(?!\\?["']?(?:[a-z][a-z0-9_-]*[ \t]+)?\[REDACTED\])(?=((?:array:\d+[ \t]*\[[ \t]*\d+[ \t]*=>[ \t]*|\[)?))\2\\?["']?)(?!(?:[a-z][a-z0-9_-]*[ \t]+)?\[REDACTED\])(?:(digest)[ \t]+[^\r\n]*|(?:([a-z][a-z0-9_-]*)[ \t]+)?([^\s"'\\;[\])]+))/gi,
		(_match, head: string, _prefix: string, digest?: string, scheme?: string) =>
			`${head}${digest || scheme ? `${digest || scheme} ` : ''}${REDACTED}`
	],
	// What sakala-agent leaves of a scheme header: it masks only the first word, so
	// `Authorization: Basic <credential>` arrives as `Authorization: [REDACTED] <credential>`.
	[
		/\b((?:proxy-|x-)?authorization\\?["']?[ \t]*(?::=|=>|:(?!=)|=(?!>))[ \t]*\\?["']?\[REDACTED\][ \t]+)(?=[A-Za-z0-9+/._~-]*[0-9=])[A-Za-z0-9+/._~-]{8,}=*/gi,
		`$1${REDACTED}`
	],
	// Cookie and Set-Cookie lines carry session tokens; the whole value goes.
	[/(?<![A-Za-z0-9_-])((?:Set-)?Cookie[ \t]*:[ \t]*)[^\r\n]+/gi, `$1${REDACTED}`],
	// A bearer or basic credential outside a header, any case. It needs a digit, so "Bearer token" stays.
	[
		/\b([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[ \t]+(?=[A-Za-z0-9._~+/-]*\d)[A-Za-z0-9._~+/-]{8,}=*/g,
		`$1 ${REDACTED}`
	],
	// scheme://user:password@host for every scheme: the user and the host stay, the password goes.
	[/\b([a-z][a-z0-9+.-]{0,31}:\/\/[^\s/?#@:]*):[^\s/?#]*@/gi, `$1:${REDACTED}@`],
	// `curl -u user:password`, `docker login -p password`, `mysql -ppassword`, within 256 characters.
	[
		/(\bcurl\b[^\r\n]{0,256}?[ \t](?:-u|--user)(?:[ \t]+|=)["']?[^\s:"']+:)[^\s"']+/g,
		`$1${REDACTED}`
	],
	[
		/(\bdocker[ \t]+login\b[^\r\n]{0,256}?[ \t](?:-p|--password)(?:[ \t]+|=))[^\s"']+/g,
		`$1${REDACTED}`
	],
	[
		/(\b(?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump)\b[^\r\n]{0,256}?[ \t]-p)[^\s-]\S*/g,
		`$1${REDACTED}`
	],
	// gitleaks `aws-access-token`.
	[/\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b/g, REDACTED],
	// gitleaks `github-*` fix the length (36 and 82); any length here, so a cut token is caught.
	[/\bgh[pousr]_[A-Za-z0-9_-]+/g, REDACTED],
	[/\bgithub_pat_[A-Za-z0-9_-]+/g, REDACTED],
	// gitleaks `gitlab-*` (pat, deploy, ptt, runner, CI job, feature flag, feed, mail, agent, OAuth, SCIM, rrt).
	[/\bgl(?:pat|dt|ptt|rt|cbt|ffct|ft|imt|agent|oas|soat)-[\w.-]{20,}/g, REDACTED],
	[/\bGR1348941[\w-]{20,}/g, REDACTED],
	// gitleaks `npm-access-token`, `pypi-upload-token`.
	[/\bnpm_[A-Za-z0-9]{36}\b/g, REDACTED],
	[/\bpypi-AgEIcHlwaS5vcmc[\w-]{50,}/g, REDACTED],
	// gitleaks `stripe-access-token`: secret and restricted keys; `pk_` keys are public. `whsec_` is not in gitleaks.
	[/\b(?:sk|rk)_(?:test|live|prod)_[A-Za-z0-9]{10,99}/g, REDACTED],
	[/\bwhsec_[A-Za-z0-9]{24,}/g, REDACTED],
	// gitleaks `anthropic-*` before `openai-api-key`, since both start with `sk-`; Groq is not in gitleaks.
	[/\bsk-ant-(?:api03|admin01)-[\w-]{20,}/g, REDACTED],
	[/\bsk-(?:proj|svcacct|admin)-[\w-]{20,}/g, REDACTED],
	[/\bsk-[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}\b/g, REDACTED],
	[/\bgsk_[A-Za-z0-9]{50,}/g, REDACTED],
	// gitleaks `perplexity-api-key`, `huggingface-*`, `sendgrid-api-token`, `sendinblue-api-token`.
	[/\bpplx-[A-Za-z0-9]{48}\b/g, REDACTED],
	[/\b(?:hf|api_org)_[A-Za-z]{34}\b/g, REDACTED],
	[/\bSG\.[\w=.-]{66}(?![\w=.-])/g, REDACTED],
	[/\bxkeysib-[a-f0-9]{64}-[A-Za-z0-9]{16}\b/g, REDACTED],
	// gitleaks `digitalocean-*`, `shopify-*`, `doppler-api-token`, `twilio-api-key`, `vault-*`.
	[/\bdo[opr]_v1_[a-f0-9]{64}\b/g, REDACTED],
	[/\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}\b/g, REDACTED],
	[/\bdp\.(?:pt|st|sa|ct|scim|audit)\.[A-Za-z0-9]{40,}/g, REDACTED],
	[/\bSK[0-9a-fA-F]{32}\b/g, REDACTED],
	[/\bhv[sb]\.[\w-]{90,}/g, REDACTED],
	// gitleaks `grafana-*`, `heroku-api-key-v2`, `linear-api-key`, `notion-api-token`, `planetscale-*`.
	[/\bglsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8}\b/g, REDACTED],
	[/\bglc_[A-Za-z0-9+/]{32,400}={0,3}/g, REDACTED],
	[/\bHRKU-AA[\w-]{58}\b/g, REDACTED],
	[/\blin_api_[A-Za-z0-9]{40}\b/g, REDACTED],
	[/\bntn_\d{11}[A-Za-z0-9]{35}\b/g, REDACTED],
	[/\bpscale_(?:tkn|oauth|pw)_[\w=.-]{32,64}/g, REDACTED],
	// gitleaks `postman-api-token`, `pulumi-api-token`, `rubygems-api-token`, `sentry-user-token`,
	// `databricks-api-token`, `age-secret-key`.
	[/\bPMAK-[a-fA-F0-9]{24}-[a-fA-F0-9]{34}\b/g, REDACTED],
	[/\bpul-[a-f0-9]{40}\b/g, REDACTED],
	[/\brubygems_[a-f0-9]{48}\b/g, REDACTED],
	[/\bsntryu_[a-f0-9]{64}\b/g, REDACTED],
	[/\bdapi[a-f0-9]{32}(?:-\d)?\b/g, REDACTED],
	[/\bAGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}/g, REDACTED],
	// gitleaks `telegram-bot-api-token`, without its "telegr" context: the shape is precise enough.
	[/\b\d{8,10}:AA[\w-]{33}\b/g, REDACTED],
	// gitleaks `slack-*-token`, `slack-app-token`, `slack-webhook-url`; Discord webhooks are not in gitleaks.
	[/\bxox[abeoprs]-[0-9A-Za-z-]{10,}/g, REDACTED],
	[/\bxapp-\d-[A-Za-z0-9]+-\d+-[A-Za-z0-9]+/g, REDACTED],
	[/\bhooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9+/]{43,56}/g, REDACTED],
	[/\bdiscord(?:app)?\.com\/api\/webhooks\/\d{5,30}\/[\w-]{20,}/g, REDACTED],
	// gitleaks `gcp-api-key`.
	[/\bAIza[\w-]{35}(?![\w-])/g, REDACTED],
	// gitleaks `jwt` with 10 characters per part instead of 17. The start may not follow a token
	// character, so a long run without a dot is tried once, not once per position.
	[
		/(?<![A-Za-z0-9_-])ey[A-Za-z0-9_-]{10,}\.ey[A-Za-z0-9_/-]{10,}\.(?:[A-Za-z0-9_/-]{10,}={0,2})?/g,
		REDACTED
	],
	// Not in gitleaks: Laravel's APP_KEY format.
	[/\bbase64:[A-Za-z0-9+/]{32,}={0,2}/g, REDACTED],
	// `<password>value</password>` and `<add key="ApiKey" value="..."/>` when the name is secret.
	[
		/<([A-Za-z_][\w.:-]{0,63})>([^<]*)<\/\1>/g,
		(match, name: string, inner: string) =>
			inner !== '' && isSecretXmlName(name) ? `<${name}>${REDACTED}</${name}>` : match
	],
	[
		/\b((?:key|name)=(["'])([^"'<>\r\n]{1,128})\2[ \t]+value=(["']))([^"'<>\r\n]*)\4/gi,
		(match, head: string, _quote: string, name: string, close: string, inner: string) =>
			inner !== '' && isSecretXmlName(name) ? `${head}${REDACTED}${close}` : match
	]
];

/** The name and separator of `NAME=value`, `NAME: value`, `"name": "value"`, `--name=value`. */
const PAIR_KEY =
	/(?<![A-Za-z0-9_.])(\\?["']?)([A-Za-z_][A-Za-z0-9_.-]{0,127})\1[ \t]*(?:=>|:=|=|:)[ \t]*/g;

/**
 * The value right after it: quoted to the closing quote (across lines), an unclosed quote to the
 * end of the text, or unquoted up to whitespace, a quote, `&`, or `;`.
 */
const PAIR_VALUE =
	/"(?:[^"\\]|\\[\s\S])*"|\\"(?:[^"\\]|\\[^"])*\\"|'[^']*'|(?:\\"|["'])[\s\S]*|[^\s"'&;]+/y;

/** A value after an auth header name that the header rule already masked. */
const AUTH_DONE = /[^\r\n]{0,64}?\[REDACTED\]/y;

/** A URL whose password the URL rule masked; user and host stay readable. */
const MASKED_URL = /^["']?[a-z][a-z0-9+.-]{0,31}:\/\/[^\s/?#@]*\[REDACTED\]@/i;

/** Values that answer a question rather than hold a secret: `(using password: YES)`. */
const NOT_A_SECRET_VALUE = /^(?:yes|no|true|false|null|nil|none|undefined|\*+)$/i;

/** Unquoted values in JSON end at these, so `{"password":1234}` keeps its braces. */
const JSON_VALUE_END = /[,}\]]/;

function isSecretXmlName(name: string): boolean {
	return isSecretKeyName(name.slice(name.lastIndexOf(':') + 1));
}

function redactShapes(text: string): string {
	return SHAPE_RULES.reduce(
		(current, [pattern, replace]) =>
			typeof replace === 'string'
				? current.replace(pattern, replace)
				: current.replace(pattern, replace),
		text
	);
}

/** Keeps the quotes around a masked value so JSON stays JSON; an unclosed quote keeps the opening one. */
function quoted(value: string): string {
	for (const quote of ['\\"', '"', "'"]) {
		if (!value.startsWith(quote)) continue;
		const closed = value.length >= 2 * quote.length && value.endsWith(quote);
		return `${quote}${REDACTED}${closed ? quote : ''}`;
	}
	return REDACTED;
}

function keepsValue(text: string): boolean {
	const bare = text.replace(/[),;]+$/, '').replace(/^["']+|["']+$/g, '');
	return text.startsWith(REDACTED) || MASKED_URL.test(text) || NOT_A_SECRET_VALUE.test(bare);
}

/** Length of the bracketed value at `start` up to its matching bracket, or to the end. One pass. */
function balancedLength(text: string, start: number): number {
	let depth = 0;
	let quote: string | null = null;
	for (let i = start; i < text.length; i++) {
		const char = text[i];
		if (quote !== null) {
			if (char === '\\') i++;
			else if (char === quote) quote = null;
			continue;
		}
		if (char === '"' || char === "'") quote = char;
		else if (char === '{' || char === '[') depth++;
		else if ((char === '}' || char === ']') && --depth === 0) return i - start + 1;
	}
	return text.length - start;
}

/** The value at `start` and what replaces it. */
function pairValue(text: string, start: number, quotedKey: boolean): [string, string] {
	if (text.startsWith(REDACTED, start)) return [REDACTED, REDACTED];

	const first = text[start];
	if (first === '{' || first === '[') {
		const value = text.slice(start, start + balancedLength(text, start));
		const close = first === '{' ? '}' : ']';
		const closed = value.length > 1 && value.endsWith(close);
		return [value, `${first}${REDACTED}${closed ? close : ''}`];
	}

	const pattern = new RegExp(PAIR_VALUE);
	pattern.lastIndex = start;
	const match = pattern.exec(text);
	if (!match) return ['', ''];

	let value = match[0];
	if (quotedKey && !['"', "'", '\\'].includes(value[0])) {
		// JSON: `{"password":12345678}` ends the value at `}`.
		const end = value.search(JSON_VALUE_END);
		if (end !== -1) value = value.slice(0, end);
	}
	if (value === '' || keepsValue(value)) return [value, value];
	return [value, quoted(value)];
}

/**
 * Walks the pairs left to right. A pair whose name is not secret keeps its value, and the scan goes
 * on from the start of that value, so `env: DB_PASSWORD=x` is still found.
 */
function redactPairs(text: string): string {
	const pairKey = new RegExp(PAIR_KEY);
	const authDone = new RegExp(AUTH_DONE);
	let redacted = '';
	let offset = 0;

	for (;;) {
		pairKey.lastIndex = offset;
		const key = pairKey.exec(text);
		if (!key) return redacted + text.slice(offset);

		const valueStart = key.index + key[0].length;
		redacted += text.slice(offset, valueStart);
		offset = valueStart;
		const name = key[2];
		if (valueStart >= text.length || !isSecretKeyName(name)) continue;

		if (AUTH_HEADERS.includes(secretKeyWords(name).join('_'))) {
			authDone.lastIndex = valueStart;
			if (authDone.test(text)) continue;
		}

		const [value, masked] = pairValue(text, valueStart, key[1] !== '');
		redacted += masked;
		offset = valueStart + value.length;
	}
}

export function redactSecrets(text: string): string {
	return redactPairs(redactShapes(text));
}

/**
 * A value with a credential's shape: a token format, a private key, a URL with a password, or a
 * connection string with a secret pair (`;Password=`, `;AccountKey=`). Very long values count as
 * credentials without running the patterns, which keeps a pasted file fast.
 */
export function valueHasSecretShape(value: string): boolean {
	const trimmed = value.trim();
	if (trimmed === '') return false;
	if (trimmed.length > MAX_SHAPE_CHECK_LENGTH) return true;
	return redactSecrets(trimmed) !== trimmed;
}
