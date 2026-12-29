import { z } from 'zod';
import { apiRequest } from '../client';
import type { components } from '../generated/schema';

/*
 * The buttons of the pages an emailed link leads to (docs/AUTHENTICATION.md, "Tombol Konfirmasi
 * Tautan Email", in sakala-api). `search` is the page's query string exactly as received, `?`
 * included: the API signed its order and encoding, so nothing here parses or rebuilds it. It works
 * as a credential, so the requests go out without cookies, CSRF token, body, or Referer. Sending
 * one again answers the same while the link is valid. Checked against tests/fixtures/email-links.
 */

type EmailVerification = components['schemas']['ConfirmedEmailVerificationResource'];
type EmailChange = components['schemas']['ConfirmedEmailChangeResource'];

const emailVerificationSchema = z.object({
	data: z.object({
		email_verified: z.literal(true),
		campus_verification: z.enum(['verified', 'refused']).nullable()
	})
}) satisfies z.ZodType<{ data: EmailVerification }>;

const emailChangeSchema = z.object({
	data: z.object({ email_changed: z.literal(true) })
}) satisfies z.ZodType<{ data: EmailChange }>;

function confirmEmailLink(path: 'verify' | 'change', search: string): Promise<unknown> {
	return apiRequest<unknown>(`api/v1/public/email/${path}${search}`, {
		method: 'POST',
		anonymous: true,
		referrerPolicy: 'no-referrer'
	});
}

/** What became of the campus verification, or null for a link that does not start one. */
export async function confirmEmailVerification(
	search: string
): Promise<EmailVerification['campus_verification']> {
	return emailVerificationSchema.parse(await confirmEmailLink('verify', search)).data
		.campus_verification;
}

export async function confirmEmailChange(search: string): Promise<void> {
	emailChangeSchema.parse(await confirmEmailLink('change', search));
}
