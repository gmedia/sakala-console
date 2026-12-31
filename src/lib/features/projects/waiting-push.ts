import { shortSha } from './skipped-pushes';
import type { WaitingPush } from './type';

export const WAITING_PUSH_COPY = {
	title: 'Push terbaru menunggu giliran',
	by: (name: string) => `Push oleh ${name}`,
	since: (time: string) => `Proyek mengantre sejak ${time}`,
	/** Not "Batalkan deploy": a deployment that runs is often right above this. */
	cancel: 'Jangan deploy push ini',
	cancelling: 'Membatalkan...',
	cancelled: (sha: string) =>
		`Commit ${sha} tidak akan di-deploy otomatis. Kamu tetap bisa men-deploy-nya manual.`,
	gone: 'Push itu sudah tidak menunggu, jadi tidak ada yang dibatalkan. Kalau sudah mulai, deployment-nya ada di Riwayat.',
	cancelFailed: 'Pembatalannya belum berhasil. Coba sekali lagi.'
} as const;

const UNKNOWN_REASON = 'Push ini di-deploy otomatis begitu gilirannya tiba.';

/**
 * Says which limit, not what runs at this moment: a push also waits a little longer when others were
 * first, or while GitHub does not answer. A Map, not a record: a reason the Console does not know
 * yet must read as a plain wait.
 */
const REASONS = new Map<string, string>([
	[
		'active_deployment_limit',
		'Push ini menunggu batas deployment bersamaan, lalu di-deploy otomatis begitu gilirannya tiba.'
	],
	[
		'build_rate_limit',
		'Push ini menunggu batas build per jam, lalu di-deploy otomatis begitu gilirannya tiba, biasanya dalam satu jam.'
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
