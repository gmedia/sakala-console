/**
 * Whether a variable, header, or field name holds a credential (`DB_PASS`, `apiKey`,
 * `X-Auth-Token`). The rules are data in `secret-key-rules.json`, copied byte for byte from
 * sakala-api `resources/data/secret-key-rules.json`, so the `.env` import, the failure summary, and
 * the API's log redaction judge a name the same way. The file explains the algorithm; this module
 * and the API's `SecretKeyRules` implement it, and both test its `examples`.
 */
import rules from './secret-key-rules.json';

const WORD_SEPARATOR = '_';

/** `dbPassword`, `db-password`, and `DB.PASSWORD` all become `['DB', 'PASSWORD']`. */
export function secretKeyWords(name: string): string[] {
	// apiKey -> api_Key, APIKey -> API_Key, so camelCase splits into words.
	const split = name
		.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2');
	return split
		.toUpperCase()
		.split(/[^A-Z0-9]+/)
		.filter((word) => word !== '');
}

export function isSecretKeyName(name: string): boolean {
	const words = secretKeyWords(name);
	if (words.length === 0) return false;
	if (rules.keys.includes(words.join(WORD_SEPARATOR))) return true;

	const compact = words.join('');
	if (rules.contains.some((fragment) => compact.includes(fragment))) return true;
	if (words.some((word) => rules.words.includes(word))) return true;

	const last = words.at(-1) ?? '';
	if (words.length < 2 || !rules.suffix_words.includes(last)) return false;

	return !rules.not_secret_suffixes.includes(`${words.at(-2)}${WORD_SEPARATOR}${last}`);
}

export const SECRET_KEY_EXAMPLES = rules.examples;
