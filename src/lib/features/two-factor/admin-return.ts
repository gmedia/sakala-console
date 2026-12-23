import { isValidInternalPath } from '$lib/features/auth/utils/oauth';
import { settingsHref } from '$lib/features/settings/tabs';

/** On the account tab: the admin page that sent an admin there to turn two-factor on. */
export const ADMIN_RETURN_PARAM = 'returnTo';

const ADMIN_PATH = /^\/admin(\/|$)/;

/** Where an admin turns it on, remembering the admin page they wanted. */
export function adminEnrolmentHref(path: string): string {
	return `${settingsHref('account')}&${ADMIN_RETURN_PARAM}=${encodeURIComponent(path)}`;
}

/** That page, read back from the address. Nothing but an admin page is taken from it. */
export function adminReturnPath(value: string | null): string | null {
	if (!value || !isValidInternalPath(value)) return null;
	const { pathname, search } = new URL(value, 'http://sakala-internal.local');
	if (!ADMIN_PATH.test(pathname)) return null;
	// `resolve()` reads `[name]` as a route parameter, and throws without a value for it.
	return (pathname + search).replaceAll('[', '%5B').replaceAll(']', '%5D');
}
