import { describe, expect, it } from 'vitest';
import { addressParts } from './break-points';

describe('addressParts', () => {
	it('breaks an email address only after its @ or a dot', () => {
		expect(addressParts('rani.putri@mhs.uinsaizu.ac.id')).toEqual([
			'rani.',
			'putri@',
			'mhs.',
			'uinsaizu.',
			'ac.',
			'id'
		]);
	});

	it('breaks a host after its dots and hyphens', () => {
		expect(addressParts('toko-kopi.sakala.app')).toEqual(['toko-', 'kopi.', 'sakala.', 'app']);
	});

	it('keeps every character, so the parts read back as the address', () => {
		for (const text of ['dina@student.ump.ac.id', 'https://a--b.example.com/', '.@-', 'x']) {
			expect(addressParts(text).join('')).toBe(text);
		}
	});

	it('leaves an empty text as one empty part', () => {
		expect(addressParts('')).toEqual(['']);
	});
});
