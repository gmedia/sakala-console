import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NO_REFERRER_PATHS, NO_REFERRER_POLICY, sendsNoReferrer } from './no-referrer';

const caddyfile = readFileSync(new URL('../../../docker/Caddyfile', import.meta.url), 'utf8');

describe('pages that send no referrer', () => {
	it('matches the class link, its sign-in return path, and the pages of email links only', () => {
		expect(sendsNoReferrer('/kelas/gabung')).toBe(true);
		expect(sendsNoReferrer('/kelas/gabung/V5cOWTUeB5DrIunN2iO4h1_xRsgxf6jRteJMcpny-eE')).toBe(true);
		expect(sendsNoReferrer('/verify-email')).toBe(true);
		expect(sendsNoReferrer('/confirm-email-change')).toBe(true);
		expect(sendsNoReferrer('/email-verified')).toBe(false);
		expect(sendsNoReferrer('/kelas')).toBe(false);
		expect(sendsNoReferrer('/kelas/gabungan')).toBe(false);
		expect(sendsNoReferrer('/kelas/01a22bcb-471c-7d5c-8bad-7a2426c67548')).toBe(false);
	});

	it('is the rule the image serves (docker/Caddyfile)', () => {
		const paths = NO_REFERRER_PATHS.map((path) => `${path} ${path}/*`).join(' ');
		expect(caddyfile).toContain(`@noReferrer path ${paths}`);
		expect(caddyfile).toContain(`header @noReferrer Referrer-Policy "${NO_REFERRER_POLICY}"`);
		// The default stays for every other path, and never applies to these as well.
		expect(caddyfile).toContain(`@referrer not path ${paths}`);
		expect(caddyfile).toContain(
			'header @referrer Referrer-Policy "strict-origin-when-cross-origin"'
		);
		expect(caddyfile.match(/Referrer-Policy/g)).toHaveLength(2);
	});
});
