/** Characters after which an address may wrap: the end of a label, a word, or the local part. */
const ADDRESS_PARTS = /[^.@-]+[.@-]*|[.@-]+/g;

/**
 * Splits a URL, domain, or email address into parts that each end in a dot, hyphen, or `@`, so a
 * line can break between them (`<wbr>`) and never inside a word.
 */
export function addressParts(text: string): string[] {
	return text.match(ADDRESS_PARTS) ?? [text];
}
