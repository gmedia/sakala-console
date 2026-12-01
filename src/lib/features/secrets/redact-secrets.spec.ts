import { describe, expect, it } from 'vitest';
import {
	MAX_SHAPE_CHECK_LENGTH,
	REDACTED,
	redactSecrets,
	valueHasSecretShape
} from './redact-secrets';

/* Token-shaped values are assembled from pieces so this file does not look like a leak to a scanner. */
function fakeToken(
	prefix: string,
	length: number,
	alphabet = 'aB3dE5gH7jK9mN1pQ2sT4vW6yZ8'
): string {
	return prefix + alphabet.repeat(Math.ceil(length / alphabet.length)).slice(0, length);
}

const R = REDACTED;

/* The same table as sakala-api tests/Unit/Services/Security/SecretRedactionServiceTest.php. */
const MASKED: [name: string, input: string, output: string][] = [
	// Leaks found on 30 November 2026 in the API
	['compound password name', 'DB_PASSWORD=hunter2xyz', `DB_PASSWORD=${R}`],
	['bearer token', 'Authorization: Bearer abcDEF123456', `Authorization: Bearer ${R}`],
	['postgres url password', 'postgres://u:pw12345@db/x', `postgres://u:${R}@db/x`],
	['github token', `GITHUB_TOKEN=${fakeToken('gh' + 'p_', 36)}`, `GITHUB_TOKEN=${R}`],
	['stripe key', `API_KEY=${fakeToken('sk_' + 'live_', 24)}`, `API_KEY=${R}`],
	['short password name', 'DB_PASS=hunter2xyz', `DB_PASS=${R}`],
	// .env and shell
	['env quoted double', 'DB_PASSWORD="two words"', `DB_PASSWORD="${R}"`],
	['env quoted single', "JWT_SECRET='s3cr3t value'", `JWT_SECRET='${R}'`],
	['env with export', 'export DB_PWD=pa55word', `export DB_PWD=${R}`],
	['env dump line', '  - APP_KEY=abc123 APP_ENV=production', `  - APP_KEY=${R} APP_ENV=production`],
	['pair inside a value', 'env: DB_PASSWORD=x1y2 PORT=3000', `env: DB_PASSWORD=${R} PORT=3000`],
	['yaml colon', '  password: hunter2xyz', `  password: ${R}`],
	[
		'cli flag',
		'mysqldump -u root --password=topsecret appdb',
		`mysqldump -u root --password=${R} appdb`
	],
	[
		'npmrc auth token',
		'//registry.npmjs.org/:_authToken=abc-123-def',
		`//registry.npmjs.org/:_authToken=${R}`
	],
	[
		'url query token',
		'GET /callback?code=1&token=abc123&state=x',
		`GET /callback?code=1&token=${R}&state=x`
	],
	// JSON
	['json pair', '{"password":"p@ss w0rd","user":"bob"}', `{"password":"${R}","user":"bob"}`],
	[
		'escaped json',
		'{\\"password\\":\\"abc\\",\\"user\\":\\"bob\\"}',
		`{\\"password\\":\\"${R}\\",\\"user\\":\\"bob\\"}`
	],
	// Headers
	[
		'basic auth header',
		'curl -H "Authorization: Basic dXNlcjpwYXNz" https://x',
		`curl -H "Authorization: Basic ${R}" https://x`
	],
	['bare credential header', 'Authorization: abc123def', `Authorization: ${R}`],
	['api key header', 'X-Api-Key: abc123def', `X-Api-Key: ${R}`],
	['cookie header', 'Cookie: laravel_session=abc; other=def', `Cookie: ${R}`],
	['bare bearer', 'retrying with Bearer abcDEF123456', `retrying with Bearer ${R}`],
	// URLs
	['redis url without user', 'redis://:s3cretpw@valkey:6379/0', `redis://:${R}@valkey:6379/0`],
	['password with at sign', 'postgresql://u:p@ss@db:5432/x', `postgresql://u:${R}@db:5432/x`],
	[
		'git clone with token',
		'git clone https://x-access-token:abc123@github.com/a/b.git',
		`git clone https://x-access-token:${R}@github.com/a/b.git`
	],
	// Token formats
	[
		'aws access key id',
		`using ${fakeToken('AK' + 'IA', 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')} now`,
		`using ${R} now`
	],
	['github app token', `got ${fakeToken('gh' + 'u_', 36)}`, `got ${R}`],
	['github fine grained', `got ${fakeToken('github' + '_pat_', 82)}`, `got ${R}`],
	['slack bot', `slack ${'xo' + 'xb-1234567890-1234567890-'}${fakeToken('', 24)}`, `slack ${R}`],
	['google api key', `maps ${fakeToken('AI' + 'za', 35)} ok`, `maps ${R} ok`],
	[
		'jwt',
		`session ${fakeToken('ey', 20)}.${fakeToken('ey', 30)}.${fakeToken('', 43)}`,
		`session ${R}`
	],
	['laravel app key', `APP_KEY: ${fakeToken('base' + '64:', 44)}`, `APP_KEY: ${R}`],
	[
		'pem block',
		'key:\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----\ndone',
		`key:\n${R}\ndone`
	],
	// Whole lines from the runtimes
	[
		'laravel log context',
		'production.ERROR: Login failed {"email":"a@b.test","password":"hunter2xyz"}',
		`production.ERROR: Login failed {"email":"a@b.test","password":"${R}"}`
	],
	[
		'node error with url',
		'Error: connect ECONNREFUSED postgres://app:pw12345@db:5432/app',
		`Error: connect ECONNREFUSED postgres://app:${R}@db:5432/app`
	],
	[
		'psql connection string',
		'psql "host=db user=app password=hunter2xyz dbname=app"',
		`psql "host=db user=app password=${R} dbname=app"`
	]
];

const UNTOUCHED: string[] = [
	'Please enter your password',
	'FATAL:  password authentication failed for user "app"',
	'missing Bearer token in request',
	'HEAD is now at 3f786850e387550fdab836ed7e6dc881de23001b fix: build',
	'digest: sha256:9b2a4c6e8f0d1b3a5c7e9f1d3b5a7c9e1f3d5b7a9c1e3f5d7b9a1c3e5f7d9b1a size: 1570',
	'GET https://api.example.test:8443/v1/items?page=2 200',
	'Cloning into ssh://git@github.com/gmedia/app.git',
	'PWD=/app',
	'key=users.42 hit',
	'local.ERROR: SQLSTATE[08006] [7] connection to server at "db" (10.0.0.2), port 5432 failed',
	'DETAIL:  Key (email)=(a@b.test) already exists.',
	'#6 3.410 error during build:',
	'npm warn deprecated inflight@1.0.6',
	'Server listening on port 3000',
	'https://registry.npmjs.org/vite',
	'NODE_ENV=production',
	`pk ${fakeToken('pk_' + 'live_', 24)}`,
	`DB_PASSWORD=${REDACTED}`
];

describe('redactSecrets', () => {
	it.each(MASKED)('masks %s', (_name, input, output) => {
		expect(redactSecrets(input)).toBe(output);
	});

	it.each(UNTOUCHED)('leaves ordinary log text alone: %s', (input) => {
		expect(redactSecrets(input)).toBe(input);
	});

	it('stays fast on ten thousand lines and on hostile input', () => {
		const lines = [
			'#12 [build 4/9] RUN npm ci --omit=dev',
			'[2026-11-30 10:00:00] production.INFO: Request handled {"path":"/api/items","status":200}',
			'DB_PASSWORD=hunter2xyz connecting to postgres://app:pw12345@db:5432/app',
			'Authorization: Bearer abcDEF123456 sent to https://api.example.test/v1'
		];
		const hostile = [
			'a:"'.repeat(20_000),
			'password='.repeat(20_000),
			`https://${'a:'.repeat(30_000)}`,
			`${'A'.repeat(60_000)}=`,
			`-----BEGIN RSA PRIVATE KEY-----${'x'.repeat(60_000)}`,
			`Bearer ${'a'.repeat(60_000)}`,
			'ey'.repeat(30_000)
		];

		const start = performance.now();
		for (let i = 0; i < 10_000; i++) redactSecrets(lines[i % lines.length]);
		for (const input of hostile) redactSecrets(input);

		// A generous ceiling for a slow CI runner; locally this is far lower.
		expect(performance.now() - start).toBeLessThan(3_000);
	});
});

/* Findings of the independent security review of 1 December 2026, mirrored from the API tests. */
const REVIEW_MASKED: [name: string, input: string, output: string][] = [
	// Authorization in every shape, scheme kept, any case
	[
		'php array',
		"'Authorization' => 'Token 4f9a8b7c6d5e4f3a2b1c'",
		`'Authorization' => 'Token ${R}'`
	],
	[
		'php array, bare credential',
		'"Authorization" => "c2VjcmV0LWFwaS1rZXktdmFsdWU="',
		`"Authorization" => "${R}"`
	],
	[
		'vardumper',
		'"authorization" => array:1 [ 0 => "Bearer abcDEFghiJKLmnoPQR" ]',
		`"authorization" => array:1 [ 0 => "Bearer ${R}" ]`
	],
	[
		'go map',
		'map[Authorization:[Bearer abcdefghijklmnopqrst] Content-Type:[application/json]]',
		`map[Authorization:[Bearer ${R}] Content-Type:[application/json]]`
	],
	[
		'python tuple',
		"[('Authorization', 'Bearer abcdefghijklmnopqrst')]",
		`[('Authorization', 'Bearer ${R}')]`
	],
	[
		'go short assignment',
		'Authorization := "Bearer abcdefghijklmnopqrst"',
		`Authorization := "Bearer ${R}"`
	],
	['x-authorization', 'X-Authorization: abc123def456ghi789', `X-Authorization: ${R}`],
	[
		'digest parameters',
		'Authorization: Digest username="app", response="6629fae49393a05397450978507c4ef1"',
		`Authorization: Digest ${R}`
	],
	[
		'header keeps its scheme',
		'Authorization: Bearer abc123def456ghi789',
		`Authorization: Bearer ${R}`
	],
	['upper-case bearer', 'BEARER abc123def456ghi789', `BEARER ${R}`],
	[
		'escaped json',
		'{\\"Authorization\\":\\"Bearer abc123def456\\"}',
		'{\\"Authorization\\":\\"Bearer [REDACTED]\\"}'
	],
	['upper-case basic', 'sent BASIC YXBwOlMzY3IzdA== upstream', `sent BASIC ${R} upstream`],
	// Provider tokens
	['openai project', `key ${fakeToken('sk-' + 'proj-', 40)} used`, `key ${R} used`],
	['anthropic', `key ${fakeToken('sk-' + 'ant-api03-', 95)} used`, `key ${R} used`],
	['groq', `key ${fakeToken('gs' + 'k_', 52)} used`, `key ${R} used`],
	['huggingface', `key ${fakeToken('h' + 'f_', 34, 'abcdefghijKLMNOP')} used`, `key ${R} used`],
	['sendgrid', `key ${fakeToken('S' + 'G.', 22)}.${fakeToken('', 43)} used`, `key ${R} used`],
	[
		'digitalocean',
		`key ${fakeToken('do' + 'p_v1_', 64, 'abcdef0123456789')} used`,
		`key ${R} used`
	],
	['gitlab deploy token', `key ${fakeToken('gl' + 'dt-', 20)} used`, `key ${R} used`],
	['shopify', `key ${fakeToken('shp' + 'at_', 32, 'abcdef0123456789')} used`, `key ${R} used`],
	['twilio', `key ${fakeToken('S' + 'K', 32, 'abcdef0123456789')} used`, `key ${R} used`],
	['telegram bot', `key 1234567890:${fakeToken('A' + 'A', 33)} used`, `key ${R} used`],
	[
		'discord webhook',
		`post https://discord.com/api/webhooks/123456789012345678/${fakeToken('', 40)} done`,
		`post https://${R} done`
	],
	// Cut, multi-line, and structured values
	['unclosed double quote', 'password="S3cr3t Passw0rd', `password="${R}`],
	['cut json value', '{"password":"S3cr3tPassw0rd', `{"password":"${R}`],
	['quoted across lines', 'password="first line\nsecond line" next=1', `password="${R}" next=1`],
	['json number keeps braces', '{"db":{"password":12345678}}', `{"db":{"password":${R}}}`],
	[
		'object under a secret name',
		'{"credentials":{"user":"app","value":"S3cr3tPassw0rd"}}',
		`{"credentials":{${R}}}`
	],
	// Cookies, XML, command lines
	[
		'session cookie by name',
		'laravel_session=eyJpdiI6IjEyMyIsInZhbHVlIjoiYWJjIn0%3D',
		`laravel_session=${R}`
	],
	['php session id', 'PHPSESSID=abcdef1234567890 path=/', `PHPSESSID=${R} path=/`],
	['xml element', '<password>S3cr3tPassw0rd</password>', `<password>${R}</password>`],
	[
		'app settings attribute',
		'<add key="ApiKey" value="abcdef1234567890" />',
		`<add key="ApiKey" value="${R}" />`
	],
	[
		'curl user',
		'curl -u admin:S3cr3tPassw0rd https://api.example.com',
		`curl -u admin:${R} https://api.example.com`
	],
	[
		'docker login',
		'docker login -u user -p S3cr3tPassw0rd registry.example.com',
		`docker login -u user -p ${R} registry.example.com`
	],
	[
		'mysql glued password',
		'mysql -uroot -pS3cr3tPassw0rd -h db app',
		`mysql -uroot -p${R} -h db app`
	],
	['S3-compatible access key id', 'AWS_ACCESS_KEY_ID=rustfsAccessKey123', `AWS_ACCESS_KEY_ID=${R}`],
	[
		'url password under a secret name',
		'dsn=postgresql://app:S3cr3tPassw0rd@db/app',
		`dsn=postgresql://app:${R}@db/app`
	]
];

const REVIEW_UNTOUCHED: string[] = [
	'{"usage":{"prompt_tokens":123,"completion_tokens":456,"total_tokens":579}}',
	'max_tokens=4096 model=gpt-4o',
	'huggingface/tokenizers: The current process just got forked, after parallelism has already been used.',
	'api_key_id=key_01HXYZ status=revoked',
	'PASSWORD_TIMEOUT=10800',
	'token_type=Bearer expires_in=3600',
	"Access denied for user 'app'@'10.0.0.5' (using password: YES)",
	'secret_name: app-env mounted',
	'password_reset_url=https://app.example.com/reset',
	'docker run -u 1000:1000 app',
	'mysql -u root -p -h db',
	'<username>app</username>'
];

describe('review findings of 1 December 2026', () => {
	it.each(REVIEW_MASKED)('masks %s', (_name, input, output) => {
		expect(redactSecrets(input)).toBe(output);
	});

	it.each(REVIEW_UNTOUCHED)('leaves alone: %s', (input) => {
		expect(redactSecrets(input)).toBe(input);
	});

	it('stays linear on runs that used to rescan', () => {
		const hostile = [
			'ey-'.repeat(22_000),
			'eyAAAAAAAAAA.'.repeat(5_000),
			'{'.repeat(60_000),
			`password=${'{'.repeat(60_000)}`,
			'password="'.repeat(6_000),
			'<password>'.repeat(6_000),
			'Authorization: '.repeat(4_000),
			'curl '.repeat(12_000),
			'mysql '.repeat(10_000),
			'a-'.repeat(30_000)
		];
		for (const input of hostile) {
			const start = performance.now();
			redactSecrets(input);
			// The quadratic JWT pattern took about 3.3 s on 64 KB of "ey-".
			expect(performance.now() - start).toBeLessThan(500);
		}
	});
});

/*
 * What sakala-agent sends: it redacts a line before reporting it (crates/sakala-agent-core/src/logs/
 * redactor.rs, agent main 307984a). The same table as the API test.
 */
const AGENT_LINES: [name: string, input: string, output: string][] = [
	[
		'header masked whole',
		'[runtime] Authorization: [REDACTED]',
		'[runtime] Authorization: [REDACTED]'
	],
	['bearer masked', 'Authorization: Bearer [REDACTED]', 'Authorization: Bearer [REDACTED]'],
	[
		'lower-case bearer, two spaces',
		'authorization: bearer  [REDACTED]',
		'authorization: bearer  [REDACTED]'
	],
	['quoted bearer', 'Authorization: "Bearer [REDACTED]"', 'Authorization: "Bearer [REDACTED]"'],
	[
		'json header',
		'{"access_token":"[REDACTED]","Authorization":"[REDACTED]"} password: [REDACTED]',
		'{"access_token":"[REDACTED]","Authorization":"[REDACTED]"} password: [REDACTED]'
	],
	['json bearer', '{"Authorization":"Bearer [REDACTED]"}', '{"Authorization":"Bearer [REDACTED]"}'],
	['pair', 'TOKEN=[REDACTED]', 'TOKEN=[REDACTED]'],
	[
		'known value',
		'connecting with [REDACTED] now, MY_THING=[REDACTED]',
		'connecting with [REDACTED] now, MY_THING=[REDACTED]'
	],
	['prefixed token', 'remote rejected [REDACTED]', 'remote rejected [REDACTED]'],
	[
		'several pairs',
		'DB_PASSWORD=[REDACTED], token=[REDACTED], "password":"[REDACTED]", Cookie: [REDACTED]',
		'DB_PASSWORD=[REDACTED], token=[REDACTED], "password":"[REDACTED]", Cookie: [REDACTED]'
	],
	[
		'unprocessable line',
		'[REDACTED: this line could not be processed]',
		'[REDACTED: this line could not be processed]'
	],
	[
		'proxy and x- headers',
		'Proxy-Authorization: [REDACTED] X-Authorization: [REDACTED]',
		'Proxy-Authorization: [REDACTED] X-Authorization: [REDACTED]'
	],
	// From gmedia/sakala-agent#155 on, the agent keeps the scheme and
	// masks the whole credential, as the API does.
	['basic, scheme kept', 'Authorization: Basic [REDACTED]', 'Authorization: Basic [REDACTED]'],
	['token, scheme kept', 'Authorization: Token [REDACTED]', 'Authorization: Token [REDACTED]'],
	['digest, scheme kept', 'Authorization: Digest [REDACTED]', 'Authorization: Digest [REDACTED]'],
	['upper-case scheme kept', 'AUTHORIZATION: BASIC [REDACTED]', 'AUTHORIZATION: BASIC [REDACTED]'],
	[
		'json, scheme kept',
		'{"Authorization":"Token [REDACTED]"}',
		'{"Authorization":"Token [REDACTED]"}'
	],
	[
		'python dict, scheme kept',
		"headers: {'Authorization': 'Basic [REDACTED]'}",
		"headers: {'Authorization': 'Basic [REDACTED]'}"
	],
	[
		'proxy, scheme kept',
		'Proxy-Authorization: Basic [REDACTED]',
		'Proxy-Authorization: Basic [REDACTED]'
	],
	// Older agents (0.20.0 and before) mask only the first word after `Authorization:`; the credential
	// after it is masked here.
	[
		'basic credential the agent left',
		'Authorization: [REDACTED] dXNlcjpwYXNzd29yZA==',
		`Authorization: ${R} ${R}`
	],
	[
		'token credential the agent left',
		'Authorization: [REDACTED] 4f9a8b7c6d5e4f3a2b1c',
		`Authorization: ${R} ${R}`
	],
	[
		'a plain word after the marker stays',
		'Authorization: [REDACTED] missing',
		'Authorization: [REDACTED] missing'
	]
];

describe('lines sakala-agent already redacted', () => {
	it.each(AGENT_LINES)('stores %s right', (_name, input, output) => {
		expect(redactSecrets(input)).toBe(output);
	});
});

/*
 * Redacting a redacted line must change nothing, for every input of every table above, and brackets
 * that were balanced stay balanced.
 */
const EVERY_INPUT: string[] = [
	...MASKED.map(([, input]) => input),
	...UNTOUCHED,
	...REVIEW_MASKED.map(([, input]) => input),
	...REVIEW_UNTOUCHED,
	...AGENT_LINES.map(([, input]) => input)
];

function count(text: string, char: string): number {
	return text.split(char).length - 1;
}

describe('redacting twice changes nothing', () => {
	it.each(EVERY_INPUT)('%s', (input) => {
		const once = redactSecrets(input);
		expect(redactSecrets(once)).toBe(once);
		for (const [open, close] of [
			['[', ']'],
			['{', '}'],
			['(', ')']
		]) {
			if (count(input, open) === count(input, close)) {
				expect(count(once, open)).toBe(count(once, close));
			}
		}
	});
});

describe('valueHasSecretShape', () => {
	it.each([
		'postgres://kopi:rahasia@db.local:5432/kopi',
		fakeToken('gh' + 'p_', 36),
		fakeToken('sk_' + 'live_', 16),
		'AKIAIOSFODNN7EXAMPLE',
		'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0xxxxxx.c2lnbmF0dXJlc2ln',
		'base64:2fl+Ktvkfl+Fuz4Qp/A75G2RTiWVA/ZoKZvp6fiiM10=',
		'-----BEGIN RSA PRIVATE KEY-----\nabc',
		'Server=db;Database=app;User Id=sa;Password=S3cret;',
		'DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=abc123abc123==',
		'pgsql:host=db;dbname=app;password=S3cret',
		'x'.repeat(MAX_SHAPE_CHECK_LENGTH + 1)
	])('sees a credential in %s', (value) => {
		expect(valueHasSecretShape(value)).toBe(true);
	});

	it.each([
		'production',
		'https://toko-kopi.sakala.app',
		'postgres://db.local:5432/kopi',
		'',
		'3000'
	])('sees no credential in %s', (value) => {
		expect(valueHasSecretShape(value)).toBe(false);
	});
});
