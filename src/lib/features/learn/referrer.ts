/**
 * The class link page holds its token in the path (`/kelas/gabung/{token}`, ADR-026), so it sends
 * no Referer: not to the API, whose access log records it, and not to any other site. Caddy sets
 * the header in the image (docker/Caddyfile), `vite preview` sets the same one for the end-to-end
 * tests (vite.config.ts), and the page adds a `<meta name="referrer">` for client-side navigation.
 */
export const CLASS_LINK_PATH = '/kelas/gabung';
export const CLASS_LINK_REFERRER_POLICY = 'no-referrer';

export function isClassLinkPath(pathname: string): boolean {
	return pathname === CLASS_LINK_PATH || pathname.startsWith(`${CLASS_LINK_PATH}/`);
}
