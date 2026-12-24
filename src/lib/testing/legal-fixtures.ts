import type { CapturedResponse } from './workspace-fixtures';

/**
 * `GET auth/legal-acceptance` as captured from gmedia/sakala-api#299 (35bcd0e), one per kind of
 * account. `states-long` is `states-changed` with the texts drafted in gmedia/sakala-api#297, for a
 * list as long as a real one.
 */
const fixtures = import.meta.glob<CapturedResponse>('../../../tests/fixtures/legal/*.json', {
	eager: true,
	import: 'default'
});

export function getLegalFixture(name: string): CapturedResponse {
	const fixture = fixtures[`../../../tests/fixtures/legal/${name}.json`];
	if (!fixture) throw new Error(`No captured response named ${name}`);
	return structuredClone(fixture);
}
