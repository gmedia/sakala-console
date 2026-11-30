/**
 * Sizes for people, written one way across the Console and the API (`App\Support\Formatting\ByteSize`
 * in sakala-api): binary steps of 1024 labelled B, KB, MB, GB, TB, like the quotas, with at most one
 * decimal in Indonesian (`512 MB`, `1,5 GB`, `5 GB`). Both repositories run the same fixture,
 * `byte-sizes.fixture.json`, so the same bytes read the same in an email and on screen.
 *
 * `Intl.NumberFormat` only knows decimal byte units, so the 1024 steps are these few lines on top of
 * it. `pretty-bytes` labels binary steps `MiB`, and `filesize` rounds on its own terms; neither would
 * match the API string for string, which is the point of this helper.
 */

const BYTES_PER_UNIT = 1024;

/** The API's megabyte (`ByteSize::BYTES_PER_MEGABYTE`), the unit quotas and memory limits use. */
export const BYTES_PER_MB = BYTES_PER_UNIT * BYTES_PER_UNIT;

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
const MEGABYTE_UNIT = 2;

/** One decimal, rounded as `Math.round(value * 10) / 10`, which is what the API's `round()` does. */
const DECIMAL_FACTOR = 10;

const sizeFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

function rounded(value: number): number {
	return Math.round(value * DECIMAL_FACTOR) / DECIMAL_FACTOR;
}

/** `0 B`, `512 MB`, `1,5 GB`. Sizes are never negative. */
export function formatBytes(bytes: number): string {
	let value = bytes;
	let unit = 0;
	// Step up on the rounded value, so 1023,96 MB reads `1 GB`, not `1.024 MB`.
	while (rounded(value) >= BYTES_PER_UNIT && unit < UNITS.length - 1) {
		value /= BYTES_PER_UNIT;
		unit++;
	}
	return `${sizeFormat.format(rounded(value))} ${UNITS[unit]}`;
}

/**
 * A size the API gives in MB (a quota, a memory limit): `256 MB`, `5 GB`. Nothing reads `0 MB`, the
 * unit it was set in, not `0 B`.
 */
export function formatMegabytes(megabytes: number): string {
	return megabytes === 0
		? `${sizeFormat.format(0)} ${UNITS[MEGABYTE_UNIT]}`
		: formatBytes(megabytes * BYTES_PER_MB);
}
