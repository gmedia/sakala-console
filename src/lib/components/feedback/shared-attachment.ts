const listFormat = new Intl.ListFormat('id', { type: 'conjunction' });

/** Names written out before the rest is counted, so a busy resource keeps the notice short. */
export const SHARED_ATTACHMENT_MAX_NAMES = 3;

/** The projects a database, bucket, or Valkey is attached to, in words: "a, b, c, dan 2 proyek lain". */
export function attachedProjectNames(projects: readonly { name: string }[]): string {
	const names = projects.slice(0, SHARED_ATTACHMENT_MAX_NAMES).map((project) => project.name);
	const rest = projects.length - names.length;
	return listFormat.format(rest > 0 ? [...names, `${rest} proyek lain`] : names);
}
