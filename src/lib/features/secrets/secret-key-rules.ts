/**
 * Whether a variable, header, field, or cookie name holds a credential (`DB_PASS`, `apiKey`,
 * `X-Auth-Token`, `laravel_session`). The rules are data in `secret-key-rules.json`, copied byte
 * for byte from sakala-api `resources/data/secret-key-rules.json`, so the `.env` import, the
 * failure summary, and the API's log redaction judge a name the same way. The file explains the
 * algorithm; this module and the API's `SecretKeyRules` implement it, and both test its `examples`.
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
	const count = words.length;
	if (count === 0) return false;
	const joined = words.join(WORD_SEPARATOR);
	if (rules.keys.includes(joined)) return true;
	if (
		rules.secret_suffixes.some(
			(suffix) => joined === suffix || joined.endsWith(`${WORD_SEPARATOR}${suffix}`)
		)
	)
		return true;
	if (rules.not_secret_last_words.includes(words[count - 1])) {
		return words.some((word) => rules.secret_despite_last_word.includes(word));
	}

	const found = words.some(
		(word, index) =>
			rules.word_endings.some((ending) => word.endsWith(ending)) ||
			rules.words.includes(word) ||
			(count >= 2 &&
				rules.compound_words.includes(word) &&
				(index === 0 || !rules.not_secret_key_qualifiers.includes(words[index - 1])))
	);

	return found || (count >= 2 && rules.suffix_words.includes(words[count - 1]));
}

export const SECRET_KEY_EXAMPLES = rules.examples;
