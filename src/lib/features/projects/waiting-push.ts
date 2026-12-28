import { shortSha } from './skipped-pushes';
import type { WaitingPush } from './type';

export const WAITING_PUSH_COPY = {
	title: 'Push terbaru menunggu giliran',
	by: (name: string) => `oleh ${name}`,
	cancel: 'Batalkan deploy',
	cancelling: 'Membatalkan...',
	cancelled: (sha: string) =>
		`Commit ${sha} tidak akan di-deploy. Tekan Redeploy kalau berubah pikiran.`,
	gone: 'Push itu sudah tidak menunggu, jadi tidak ada yang dibatalkan. Lihat statusnya di Riwayat.',
	cancelFailed: 'Push ini masih menunggu karena pembatalannya belum berhasil. Coba sekali lagi.'
} as const;

const UNKNOWN_REASON = 'Push ini di-deploy otomatis begitu gilirannya tiba.';

/** A Map, not a record: a reason the Console does not know yet must read as a plain wait. */
const REASONS = new Map<string, string>([
	[
		'active_deployment_limit',
		'Masih ada deployment lain yang berjalan. Push ini di-deploy otomatis setelah ada yang selesai.'
	],
	[
		'build_rate_limit',
		'Batas build per jam sudah tercapai. Push ini di-deploy otomatis begitu ada slot lagi, paling lama sekitar satu jam.'
	]
]);

/** What the push waits for, and that nobody has to do anything. */
export function waitingPushReason(waitingFor: string): string {
	return REASONS.get(waitingFor) ?? UNKNOWN_REASON;
}

export type WaitingPushSummary = { sha: string; message: string | null; by: string | null };

export function summarizeWaitingPush(
	push: Pick<WaitingPush, 'commit_sha' | 'commit_message' | 'pushed_by'>
): WaitingPushSummary {
	return {
		sha: shortSha(push.commit_sha),
		message: push.commit_message || null,
		by: push.pushed_by ? WAITING_PUSH_COPY.by(push.pushed_by) : null
	};
}
