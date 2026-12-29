import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { isCompleteEmailLink } from '$lib/features/auth/email-link-confirm';
import type { PageLoad } from './$types';

/** Reads the address only. Nothing is sent before the button on the page is pressed. */
export const load: PageLoad = ({ url }) => {
	if (!isCompleteEmailLink(url.searchParams)) {
		redirect(307, `${resolve('/email-verified')}?status=error`);
	}
};
