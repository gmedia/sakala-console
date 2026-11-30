import { describe, expect, it } from 'vitest';
import { REDACTED, redactSecrets, valueHasSecretShape } from './redact-secrets';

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

describe('valueHasSecretShape', () => {
	it.each([
		'postgres://kopi:rahasia@db.local:5432/kopi',
		fakeToken('gh' + 'p_', 36),
		fakeToken('sk_' + 'live_', 16),
		'AKIAIOSFODNN7EXAMPLE',
		'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0xxxxxx.c2lnbmF0dXJlc2ln',
		'base64:2fl+Ktvkfl+Fuz4Qp/A75G2RTiWVA/ZoKZvp6fiiM10=',
		'-----BEGIN RSA PRIVATE KEY-----\nabc'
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
