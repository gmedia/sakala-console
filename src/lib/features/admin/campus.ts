import { resolve } from '$app/paths';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { CLAIM_STATUS, type AdminCampusClaim } from '$lib/api/resources/admin/institutions';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import { formatWibDate } from './format';

/**
 * The admin side of campus email verification (ADR-025): claims of every account and the
 * institution domains admins name or block. Pure, so the rules are tested without a browser.
 */

/** Same rule as the Kampus tab: the pages and the menu entry exist only with the flag on. */
export function adminCampusEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.campus_verification?.enabled === true;
}

/** The two pages share one menu entry and switch between each other with this navigation. */
export const ADMIN_CAMPUS_SECTIONS = [
	{ id: 'claims', label: 'Klaim' },
	{ id: 'domains', label: 'Domain institusi' }
] as const;

type Label = { label: string; tone: BadgeTone };

const CLAIM_STATUS_VIEW: Record<string, Label> = {
	[CLAIM_STATUS.pending]: { label: 'Menunggu kode', tone: 'queued' },
	[CLAIM_STATUS.verified]: { label: 'Terverifikasi', tone: 'success' },
	[CLAIM_STATUS.grace]: { label: 'Masa tenggang', tone: 'warning' },
	[CLAIM_STATUS.expired]: { label: 'Berakhir', tone: 'neutral' },
	[CLAIM_STATUS.released]: { label: 'Diganti', tone: 'muted' },
	[CLAIM_STATUS.revoked]: { label: 'Dicabut', tone: 'error' }
};

/** A status a newer API adds shows as itself. */
export function claimStatusView(status: string): Label {
	return CLAIM_STATUS_VIEW[status] ?? { label: status, tone: 'neutral' };
}

export const CLAIM_STATUS_OPTIONS = Object.entries(CLAIM_STATUS_VIEW).map(([value, { label }]) => ({
	value,
	label
}));

/** Only a claim still in force, or a code waiting, can be revoked; the API refuses the rest. */
export function canRevokeClaim(claim: Pick<AdminCampusClaim, 'status'>): boolean {
	return (
		claim.status === CLAIM_STATUS.pending ||
		claim.status === CLAIM_STATUS.verified ||
		claim.status === CLAIM_STATUS.grace
	);
}

/** One short line under the status: why it ended, and whether the address is held back. */
export function claimDetail(
	claim: Pick<
		AdminCampusClaim,
		'status' | 'revoked_reason' | 'blocks_reclaim' | 'reclaim_allowed_at'
	>
): string | null {
	if (claim.status !== CLAIM_STATUS.revoked) return null;
	// An admin's reason is free text; it ends with a stop so the next sentence reads apart.
	const reason = claim.revoked_reason?.trim();
	const parts = [reason ? (/[.!?]$/.test(reason) ? reason : `${reason}.`) : null];
	if (claim.blocks_reclaim) parts.push('Alamat ditahan untuk akun ini.');
	else if (claim.reclaim_allowed_at) {
		parts.push(`Klaim ulang diizinkan ${formatWibDate(claim.reclaim_allowed_at)}.`);
	}
	return parts.filter(Boolean).join(' ') || null;
}

/** The date that matters for the claim's status, said with what it is. */
export function claimDateText(
	claim: Pick<
		AdminCampusClaim,
		'status' | 'code_sent_at' | 'verified_until' | 'grace_ends_at' | 'ended_at' | 'created_at'
	>
): string {
	switch (claim.status) {
		case CLAIM_STATUS.pending:
			return claim.code_sent_at ? `Kode ${formatWibDate(claim.code_sent_at)}` : '-';
		case CLAIM_STATUS.verified:
			return claim.verified_until ? `Sampai ${formatWibDate(claim.verified_until)}` : '-';
		case CLAIM_STATUS.grace:
			return claim.grace_ends_at ? `Sampai ${formatWibDate(claim.grace_ends_at)}` : '-';
		default:
			return claim.ended_at ? `Berakhir ${formatWibDate(claim.ended_at)}` : '-';
	}
}

/** The claims list filtered to one account, from the user detail page. */
export function userClaimsHref(userId: number | string): string {
	const query = new URLSearchParams({ user_id: String(userId) });
	return `${resolve('/admin/institution-verifications')}?${query}`;
}

export const ADMIN_CAMPUS_COPY = {
	title: 'Verifikasi kampus',
	off: 'Verifikasi kampus tidak aktif di server ini',
	offText: 'Server ini berjalan dengan SAKALA_CAMPUS_VERIFICATION_ENABLED mati.',
	nav: 'Bagian verifikasi kampus',
	revoke: 'Cabut',
	revokeTitle: 'Cabut verifikasi kampus?',
	revokeConsequence:
		'Profil kampus dilepas sekarang tanpa masa tenggang, dan akun ini tidak bisa memakai alamat yang sama sampai diizinkan lagi. Pengguna menerima alasan ini lewat email dan notifikasi.',
	revokeHint: 'Alasan dikirim ke pengguna dan masuk audit log. Minimal 3 karakter.',
	revoked: (who: string) => `Verifikasi kampus ${who} dicabut.`,
	allowReclaim: 'Izinkan klaim ulang',
	allowReclaimTitle: 'Izinkan klaim ulang?',
	allowReclaimConsequence:
		'Akun ini boleh memverifikasi alamat yang dicabut itu lagi. Klaimnya tetap tercatat dicabut.',
	reclaimAllowed: (who: string) => `${who} boleh memakai alamat itu lagi.`,
	notActive: 'Klaim ini sudah berakhir, jadi tidak ada yang perlu dicabut. Daftarnya dimuat ulang.',
	notBlocking: 'Klaim ini sudah tidak menahan alamatnya. Daftarnya dimuat ulang.'
} as const;
