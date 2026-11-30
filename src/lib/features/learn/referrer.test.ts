import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLASS_LINK_PATH, CLASS_LINK_REFERRER_POLICY, isClassLinkPath } from './referrer';

const caddyfile = readFileSync(new URL('../../../../docker/Caddyfile', import.meta.url), 'utf8');

describe('class link referrer policy', () => {
	it('matches the join page and the sign-in return path only', () => {
		expect(isClassLinkPath('/kelas/gabung')).toBe(true);
		expect(isClassLinkPath('/kelas/gabung/V5cOWTUeB5DrIunN2iO4h1_xRsgxf6jRteJMcpny-eE')).toBe(true);
		expect(isClassLinkPath('/kelas')).toBe(false);
		expect(isClassLinkPath('/kelas/gabungan')).toBe(false);
		expect(isClassLinkPath('/kelas/01a22bcb-471c-7d5c-8bad-7a2426c67548')).toBe(false);
	});

	it('is the rule the image serves (docker/Caddyfile)', () => {
		const paths = `${CLASS_LINK_PATH} ${CLASS_LINK_PATH}/*`;
		expect(caddyfile).toContain(`@classLink path ${paths}`);
		expect(caddyfile).toContain(
			`header @classLink Referrer-Policy "${CLASS_LINK_REFERRER_POLICY}"`
		);
		// The default stays for every other path, and never applies to the class link as well.
		expect(caddyfile).toContain(`@notClassLink not path ${paths}`);
		expect(caddyfile).toContain(
			'header @notClassLink Referrer-Policy "strict-origin-when-cross-origin"'
		);
		expect(caddyfile.match(/Referrer-Policy/g)).toHaveLength(2);
	});
});
