import { getFieldError } from '$lib/api/errors';
import type { components } from '$lib/api/generated/schema';
import { getDeployErrorMessage } from '$lib/features/projects/presentation';
import { TERMINAL_STATUSES } from './deployment-presentation';

type GeneratedDeployment = components['schemas']['DeploymentResource'];

/** The request field the API checks the commit on (`StoreDeploymentRequest.commit_sha`). */
export const COMMIT_SHA_FIELD = 'commit_sha';

/** As short as GitHub and `git log --oneline` show a commit, up to a full SHA-1 (sakala-api `CommitReference`). */
export const COMMIT_SHA_MIN_LENGTH = 7;
export const COMMIT_SHA_MAX_LENGTH = 40;
const COMMIT_SHA_PATTERN = new RegExp(
	`^[0-9a-f]{${COMMIT_SHA_MIN_LENGTH},${COMMIT_SHA_MAX_LENGTH}}$`
);

/**
 * "Deploy commit tertentu": one action, two doors. From the Redeploy menu the member types a SHA;
 * from a history row the commit is that deployment's. Either way the project's current settings and
 * variables are used, which is what sets it apart from "Kembalikan ke versi ini".
 */
export const DEPLOY_COMMIT_COPY = {
	menuLabel: 'Pilih commit',
	menuDescription: 'Deploy commit lain dari riwayat branch ini.',
	rowAction: 'Deploy commit ini',
	rowDescription: 'Kode ini dengan pengaturan sekarang.',
	/** Beside "Deploy commit ini", so the two row actions read as different. */
	rollbackDescription: 'Kode dan pengaturan build saat itu.',
	enterTitle: 'Deploy commit tertentu',
	rowTitle: (shortSha: string) => `Deploy commit ${shortSha}?`,
	confirm: 'Deploy commit',
	cancel: 'Batal',
	commitLabel: 'Commit',
	fieldLabel: 'SHA commit',
	fieldPlaceholder: '3e91b22',
	fieldHint: (branch: string) =>
		`Dari branch ${branch}, minimal ${COMMIT_SHA_MIN_LENGTH} karakter.`,
	settings: 'Memakai pengaturan dan variabel proyek yang sekarang.',
	autoDeployOn: (branch: string) => `Push berikutnya ke ${branch} tetap di-deploy otomatis.`,
	learnTopic: 'deploy commit',
	learnRollback:
		'Beda dengan "Kembalikan ke versi ini": rollback memakai pengaturan build saat itu dan menjeda auto-deploy. Deploy commit tidak mengubah auto-deploy.',
	learnImage:
		'Kalau image commit ini masih tersimpan dan pengaturan build tidak berubah, Sakala memakainya tanpa build.',
	invalid: `SHA commit harus ${COMMIT_SHA_MIN_LENGTH} sampai ${COMMIT_SHA_MAX_LENGTH} karakter 0-9 dan a-f.`,
	failed: 'Deploy commit belum berhasil dijalankan. Coba lagi sebentar lagi.',
	/** Like Redeploy, a settings draft is saved first; when it cannot be, nothing is deployed. */
	draftNotSaved:
		'Perubahan pengaturan belum tersimpan, jadi deploy tidak dijalankan. Periksa isian di tab Pengaturan, lalu coba lagi.',
	started: (sequence: number, shortSha: string) =>
		`Deployment #${sequence} untuk commit ${shortSha} dimulai.`
} as const;

const SHORT_SHA = 7;

export function shortSha(sha: string): string {
	return sha.substring(0, SHORT_SHA);
}

/** What the member typed, as the API compares it: trimmed and lowercase. */
export function normalizeCommitSha(value: string): string {
	return value.trim().toLowerCase();
}

/** Null when `value` can be sent; otherwise the sentence to show on the field. */
export function validateCommitSha(value: string): string | null {
	return COMMIT_SHA_PATTERN.test(normalizeCommitSha(value)) ? null : DEPLOY_COMMIT_COPY.invalid;
}

/**
 * Whether a history row offers "Deploy commit ini": it finished, ran a known commit of the
 * project's branch (the API refuses others), and does not serve now (Redeploy covers that one).
 */
export function canDeployCommitOf(
	// Status is read as a string, like everywhere in the Console: a newer API may add values.
	deployment: Pick<GeneratedDeployment, 'commit_sha' | 'branch'> & {
		status: string;
		is_active?: boolean;
	},
	projectBranch: string | null | undefined
): boolean {
	return (
		TERMINAL_STATUSES.has(deployment.status) &&
		Boolean(deployment.commit_sha) &&
		deployment.branch === projectBranch &&
		deployment.is_active !== true
	);
}

/** The API's answer about the commit itself (unknown, not on the branch), shown on the field. */
export function getCommitFieldError(error: unknown): string | undefined {
	return getFieldError(error, COMMIT_SHA_FIELD);
}

/** Any other refusal (limits, suspension, GitHub), in the words deploys use everywhere. */
export function getDeployCommitErrorMessage(error: unknown): string {
	return getDeployErrorMessage(error, DEPLOY_COMMIT_COPY.failed);
}
