import { isValidInternalPath } from '$lib/features/auth/utils/oauth';
import { settingsHref } from '$lib/features/settings/tabs';

/** On the account tab: the page that sent someone there to turn two-factor authentication on. */
export const ENROLMENT_RETURN_PARAM = 'returnTo';

const ADMIN_PATH = /^\/admin(\/|$)/;
/** The pages a team that requires it closes (`closure.svelte.ts` in features/workspaces). */
const WORKSPACE_PATH = /^\/(projects|databases|buckets|valkeys|kelas|workspaces)(\/|$)/;

/** Where to turn it on, remembering the page that asked for it. */
export function enrolmentHref(path: string): string {
	return `${settingsHref('account')}&${ENROLMENT_RETURN_PARAM}=${encodeURIComponent(path)}`;
}

/**
 * That page, read back from the address. Only a page that waits for two-factor authentication is
 * taken from it: a workspace page, or an admin page for an admin.
 */
export function enrolmentReturnPath(value: string | null, admin: boolean): string | null {
	if (!value || !isValidInternalPath(value)) return null;
	const { pathname, search, hash } = new URL(value, 'http://sakala-internal.local');
	if (!WORKSPACE_PATH.test(pathname) && !(admin && ADMIN_PATH.test(pathname))) return null;
	// `resolve()` reads `[name]` as a route parameter, and throws without a value for it.
	return (pathname + search + hash).replaceAll('[', '%5B').replaceAll(']', '%5D');
}

export function isAdminPath(path: string): boolean {
	return ADMIN_PATH.test(path);
}
