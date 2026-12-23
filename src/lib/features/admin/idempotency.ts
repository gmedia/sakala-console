/**
 * One Idempotency-Key per request a person means to make. Sending the same body again is a retry
 * and keeps its key, so a lost response never acts twice; a changed body is a new request and gets
 * a new key, because the API refuses a known key with another body (or answers with the first one).
 */
export function createRequestKey(newKey: () => string = () => crypto.randomUUID()) {
	let key = '';
	let sent: string | null = null;
	return (body: unknown): string => {
		const text = JSON.stringify(body);
		if (text !== sent) {
			key = newKey();
			sent = text;
		}
		return key;
	};
}
