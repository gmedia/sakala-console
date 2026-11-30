import { describe, expect, it } from 'vitest';
import { looksLikeSecret } from './looks-like-secret';

describe('looksLikeSecret', () => {
	it.each([
		['DB_PASSWORD', 'kopi'],
		['DB_PASS', 'kopi'],
		['SMTP_PWD', 'kopi'],
		['apiKey', 'abc'],
		['JWT_SECRET', 'abc'],
		['GITHUB_TOKEN', 'abc'],
		['STRIPE_API_KEY', 'abc'],
		['APP_KEY', 'abc'],
		['AWS_ACCESS_KEY_ID', 'rustfsAccessKey123'],
		['R2_ACCESS_KEY_ID', '0123456789abcdef0123456789abcdef'],
		['JWT_PRIVATE', 'abc'],
		['COOKIE_SIGNING', 'abc'],
		['ENCRYPTION_IV', 'abc'],
		['DSN', 'abc'],
		['STRIPE_KEY_LIVE', 'abc'],
		['MAPS_KEY_BROWSER', 'abc'],
		['SENTRY_DSN', 'https://x@o1.ingest.sentry.io/1'],
		['SESSION_KEY', 'abc']
	])('flags %s by its name', (key, value) => {
		expect(looksLikeSecret(key, value)).toBe(true);
	});

	it.each([
		['DATABASE_URL', 'postgres://kopi:rahasia@db.local:5432/kopi'],
		['GH', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'],
		['PAYMENT', 'sk_live_abcdefghijklmnop'],
		['CLOUD', 'AKIAIOSFODNN7EXAMPLE'],
		['AWS_ACCESS_KEY_ID', 'AKIAIOSFODNN7EXAMPLE'],
		['SQLSERVER', 'Server=db;Database=app;User Id=sa;Password=S3cret;'],
		[
			'AZURE',
			'DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=abc123abc123==;EndpointSuffix=core.windows.net'
		],
		['PDO', 'pgsql:host=db;dbname=app;password=S3cret'],
		['HUGE', 'x'.repeat(20_000)],
		['X', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'],
		['LARAVEL', 'base64:2fl+Ktvkfl+Fuz4Qp/A75G2RTiWVA/ZoKZvp6fiiM10='],
		['CERT', '-----BEGIN RSA PRIVATE KEY-----\nabc']
	])('flags %s by its value', (key, value) => {
		expect(looksLikeSecret(key, value)).toBe(true);
	});

	it.each([
		['APP_ENV', 'production'],
		['APP_DEBUG', 'false'],
		['NODE_ENV', 'production'],
		['APP_URL', 'https://toko-kopi.sakala.app'],
		['MONKEY_COUNT', '3'],
		['DATABASE_URL', 'postgres://db.local:5432/kopi'],
		['API_KEY_ID', 'key_01HXYZ'],
		['MAX_TOKENS', '4096'],
		['JWT_TTL', '60']
	])('leaves %s alone', (key, value) => {
		expect(looksLikeSecret(key, value)).toBe(false);
	});
});
