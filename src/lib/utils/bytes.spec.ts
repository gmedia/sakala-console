import { describe, expect, it } from 'vitest';
import { BYTES_PER_MB, formatBytes, formatMegabytes } from './bytes';
import fixture from './byte-sizes.fixture.json';

/*
 * Characterization against the fixture sakala-api runs too (tests/Fixtures/contracts/byte-sizes.json
 * there), so the Console and the API's emails write the same string for the same bytes.
 */
describe('formatBytes', () => {
	it.each(fixture.cases.map((c) => [c.bytes, c.text] as const))(
		'%d bytes read %s',
		(bytes, text) => {
			expect(formatBytes(bytes)).toBe(text);
		}
	);
});

describe('formatMegabytes', () => {
	it.each(fixture.megabytes.map((c) => [c.megabytes, c.text] as const))(
		'%d MB reads %s',
		(megabytes, text) => {
			expect(formatMegabytes(megabytes)).toBe(text);
		}
	);

	it('uses the API megabyte', () => {
		expect(BYTES_PER_MB).toBe(1024 * 1024);
	});
});
