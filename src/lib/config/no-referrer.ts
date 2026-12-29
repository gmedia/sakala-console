/**
 * Pages whose own address works as a credential, so they send no Referer: not to the API, whose
 * access log records it, and not to any other site. A class link holds its token in the path
 * (`/kelas/gabung/{token}`, ADR-026); the pages behind the links in emails hold a signed query.
 *
 * Caddy sets the header in the image (docker/Caddyfile), `vite preview` sets the same one for the
 * end-to-end tests (vite.config.ts), and each page adds a `<meta name="referrer">` for client-side
 * navigation.
 */
export const NO_REFERRER_PATHS = ['/kelas/gabung', '/verify-email', '/confirm-email-change'];
export const NO_REFERRER_POLICY = 'no-referrer';

export function sendsNoReferrer(pathname: string): boolean {
	return NO_REFERRER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
