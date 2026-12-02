import { formatDuration } from '$lib/utils/date';
import type { DeploymentProgress, DeploymentStage, StatusDeployment } from './type';

export type BannerStatus = Exclude<StatusDeployment, 'pending'>;

const SUPPORTED_BANNER_STATUSES = ['running', 'success', 'failed', 'cancelled'] as const;

export function isBannerStatus(value: string | null): value is BannerStatus {
	return (SUPPORTED_BANNER_STATUSES as readonly string[]).includes(value ?? '');
}

export function parseBannerStatus(
	value: string | null,
	fallback: BannerStatus = 'running'
): BannerStatus {
	return isBannerStatus(value) ? value : fallback;
}

const bannerStatusMap: Record<DeploymentStage, BannerStatus> = {
	Queued: 'running',
	Cloning: 'running',
	Analyzing: 'running',
	Building: 'running',
	Deploying: 'running',
	HealthChecking: 'running',
	Routing: 'running',
	Succeeded: 'success',
	Failed: 'failed',
	Cancelled: 'cancelled'
};

export function getBannerStatus(stage: DeploymentStage): BannerStatus {
	return bannerStatusMap[stage];
}

const deploymentStageLabel: Record<DeploymentStage, string> = {
	Queued: 'Menunggu antrean',
	Cloning: 'Menyalin repository',
	Analyzing: 'Menganalisis proyek',
	Building: 'Build proyek',
	Deploying: 'Deploy proyek',
	HealthChecking: 'Mengecek aplikasi',
	Routing: 'Menyiapkan routing',
	Succeeded: 'Berhasil',
	Failed: 'Gagal',
	Cancelled: 'Dibatalkan'
};

export function getDeploymentStageLabel(stage: DeploymentStage): string {
	return deploymentStageLabel[stage];
}

/** Whether a succeeded deployment is what the public URL serves right now. */
export type ServingState =
	'live' | 'unconfirmed' | 'superseded' | 'not_serving' | 'crash_looping' | 'sleeping';

export type QueueState = 'assigned' | 'waiting_for_node' | 'waiting_for_inspection';

export interface StatusDisplayInput {
	status: BannerStatus;
	currentStepLabel?: string;
	durationLabel?: string;
	failedStepLabel?: string;
	failureCategory?: string;
	failureCode?: string;
	failureSummary?: string;
	failureDetail?: string;
	userFixable?: boolean;
	recoveryHint?: string;
	servingState?: ServingState;
	queueState?: QueueState | null;
	/** The estimated place in the node's build queue while `assigned` (sakala-api #237). */
	queuePosition?: number | null;
	cancelRequested?: boolean;
}

export interface TimelineItemDisplayInput {
	status: StatusDeployment;
	title: string;
	timestamp?: string;
	/** How long the stage took. Only a stage that ended has one. */
	duration?: string;
	showSubtitle?: boolean;
}

export interface TimelineItemDisplay {
	title: string;
	subtitle?: string;
}

export function getTimelineItemDisplay({
	status,
	title,
	timestamp,
	duration,
	showSubtitle = true
}: TimelineItemDisplayInput): TimelineItemDisplay {
	const displayTitle = titleForStatus(status, title);

	if (!showSubtitle) {
		return { title: displayTitle };
	}

	switch (status) {
		case 'pending':
			return { title: displayTitle };
		case 'running':
			return { title: displayTitle, subtitle: 'Sedang berjalan...' };
		case 'success':
		case 'failed':
		case 'cancelled':
			return {
				title: displayTitle,
				subtitle: [duration, timestamp].filter(Boolean).join(', ') || undefined
			};
	}
}

const TIMELINE_STATUS_SUFFIX: Partial<Record<StatusDeployment, string>> = {
	failed: ' - gagal',
	cancelled: ' - dibatalkan'
};

/** What a step title gets after it, for a step that stopped. Empty for every other step. */
export function getTimelineStatusSuffix(status: StatusDeployment): string {
	return TIMELINE_STATUS_SUFFIX[status] ?? '';
}

function titleForStatus(status: StatusDeployment, title: string): string {
	return `${title}${getTimelineStatusSuffix(status)}`;
}

const bannerIconColorMap: Partial<Record<BannerStatus, string>> = {
	running: 'bg-primary text-white'
};

const bannerBgMap: Record<BannerStatus, string> = {
	running: 'bg-primary-50',
	success: 'bg-success-soft',
	failed: 'bg-error/10',
	cancelled: 'bg-muted/10'
};

const timeLabelMap: Record<BannerStatus, string> = {
	running: 'Dimulai pada',
	success: 'Selesai pada',
	failed: 'Gagal pada',
	cancelled: 'Dibatalkan pada'
};

export interface LiveInfoTimestampInput {
	status: BannerStatus;
	startedAtLabel: string;
	finishedAtLabel?: string;
}
export function deriveLiveInfoTimestamp({
	status,
	startedAtLabel,
	finishedAtLabel
}: LiveInfoTimestampInput): string {
	if (status === 'running') return startedAtLabel;
	return finishedAtLabel ?? '-';
}

/** Keyed by `DeploymentFailureCategory` in sakala-api; anything else falls back to the plain title. */
const failureHeadlines: Record<string, string> = {
	checkout: 'Deployment gagal saat mengambil source code',
	build: 'Deployment gagal saat build',
	release: 'Deployment gagal saat menjalankan release command',
	start: 'Deployment gagal saat menjalankan aplikasi',
	health: 'Deployment gagal saat pengecekan aplikasi',
	route: 'Deployment gagal saat menyiapkan alamat publik',
	timeout: 'Deployment melewati batas waktu',
	resource: 'Deployment gagal karena batas resource',
	node: 'Deployment gagal karena server Sakala belum siap',
	scheduling: 'Deployment gagal karena belum ada server yang tersedia'
};

/** Failure codes of the release command, which runs after build and before the switch. */
export const RELEASE_COMMAND_FAILED = 'release_command_failed';
export const RELEASE_COMMAND_TIMEOUT = 'release_command_timeout';

type FailureCodeCopy = { headline: string; summary: string; recoveryHint: string };

const PREVIOUS_VERSION_SERVES = 'Kalau ada versi sebelumnya, versi itu tetap melayani.';

/**
 * Codes that need words of their own. The headline replaces the category's. The summary and hint
 * only stand in for an API that did not classify the code (no failure, or `unknown`); otherwise the
 * API's words win, as for every other failure.
 */
const failureCodeCopy: Record<string, FailureCodeCopy> = {
	[RELEASE_COMMAND_FAILED]: {
		headline: failureHeadlines.release,
		summary: `Release command selesai dengan error, jadi versi baru tidak dijalankan. ${PREVIOUS_VERSION_SERVES}`,
		recoveryHint:
			'Buka bagian release command di log deployment untuk melihat error-nya. Perbaiki perintahnya di tab Pengaturan, atau perbaiki migration di repository, lalu deploy ulang.'
	},
	[RELEASE_COMMAND_TIMEOUT]: {
		headline: 'Release command melewati batas waktu',
		summary: `Release command belum selesai saat batas waktunya habis, jadi versi baru tidak dijalankan. ${PREVIOUS_VERSION_SERVES}`,
		recoveryHint:
			'Buka bagian release command di log deployment untuk melihat langkah yang lama. Pastikan perintahnya selesai sendiri tanpa menunggu input, lalu deploy ulang. Batas waktunya hanya bisa diubah admin Sakala.'
	}
};

const UNKNOWN_CATEGORY = 'unknown';

export function getFailureHeadline(category?: string, code?: string): string {
	return (
		(code && failureCodeCopy[code]?.headline) ||
		(category && failureHeadlines[category]) ||
		'Deployment gagal'
	);
}

/** The Console's words for a known code, where the API sent none of its own. */
function getFallbackFailureCopy(code?: string, category?: string): FailureCodeCopy | undefined {
	if (!code || (category && category !== UNKNOWN_CATEGORY)) return undefined;
	return failureCodeCopy[code];
}

/**
 * `user_fixable: false` means the API does not put this on the user's code. An `unknown` failure
 * carries the same flag, but nobody knows the cause yet, so it does not claim the platform either.
 */
function isPlatformFailure(category?: string, userFixable?: boolean): boolean {
	return userFixable === false && category !== UNKNOWN_CATEGORY;
}

/** One sentence on the cause. The API's summary says it best, when it sent one. */
function getFailureDescription(
	failedStepLabel?: string,
	category?: string,
	userFixable?: boolean,
	summary?: string
): string {
	if (isPlatformFailure(category, userFixable)) {
		const where = summary ?? (failedStepLabel ? `Berhenti di tahap ${failedStepLabel}.` : '');
		return `${where} Ini kendala di sisi platform Sakala, bukan dari kode kamu.`.trim();
	}
	if (summary) return summary;

	return failedStepLabel
		? `Berhenti di tahap ${failedStepLabel}. Lihat log untuk detail error.`
		: 'Penyebabnya belum bisa dipastikan. Lihat log untuk detailnya.';
}

function getSuccessDescription(
	durationLabel?: string,
	servingState: ServingState = 'live'
): string {
	const duration = `Selesai dalam ${durationLabel ?? '-'}`;

	switch (servingState) {
		case 'live':
			return `${duration}, perubahan sudah live`;
		case 'unconfirmed':
			return `${duration}. Sedang memastikan apakah aplikasinya sudah melayani.`;
		case 'superseded':
			return `${duration}. Deployment ini sudah digantikan oleh deployment yang lebih baru.`;
		case 'not_serving':
			return `${duration}. Aplikasinya sedang tidak melayani, jadi URL-nya belum tentu bisa dibuka.`;
		case 'sleeping':
			return `${duration}. Proyeknya sedang tidur karena sepi, dan menyala lagi saat URL-nya dibuka.`;
		case 'crash_looping':
			return `${duration}. Aplikasinya terus berhenti dan dimulai ulang, jadi URL-nya kadang bisa dibuka, kadang tidak. Log di sini bisa membantu mencari penyebabnya.`;
	}
}

/** A build that succeeded and an app that keeps falling over are two facts, and both get said. */
function getSuccessTitle(servingState: ServingState = 'live'): string {
	if (servingState === 'crash_looping') return 'Deployment berhasil, tapi aplikasinya terus crash';
	if (servingState === 'not_serving') return 'Deployment berhasil, tapi aplikasinya tidak melayani';
	return 'Deployment berhasil';
}

/** "Posisi antrean: 3", the API's estimate, for every deployment a node holds in its queue. */
export function queuePositionLabel(position: number | null | undefined): string | null {
	return position ? `Posisi antrean: ${position}` : null;
}

function getRunningMessage(
	currentStepLabel?: string,
	queueState?: QueueState | null,
	cancelRequested?: boolean,
	queuePosition?: number | null
): { title: string; desc: string } {
	if (cancelRequested) {
		return {
			title: 'Deployment sedang dibatalkan',
			desc: 'Permintaan batal sudah terkirim. Server perlu menghentikan prosesnya dulu, jadi statusnya berubah setelah itu selesai.'
		};
	}
	// The API holds the deployment until the project's analysis reports the port it runs on.
	if (queueState === 'waiting_for_inspection') {
		return {
			title: 'Menunggu analisis proyek',
			desc: 'Sakala sedang membaca repository untuk tahu port aplikasimu. Deployment mulai sendiri setelah analisis selesai, biasanya dalam satu menit. Kamu boleh meninggalkan halaman ini.'
		};
	}
	if (queueState === 'waiting_for_node') {
		return {
			title: 'Deployment mengantre',
			desc: 'Belum ada server Sakala yang siap menjalankannya. Deployment ini tetap mengantre sampai ada server yang siap, dan kamu bisa membatalkannya kalau tidak mau menunggu.'
		};
	}
	if (queueState === 'assigned') {
		const position = queuePositionLabel(queuePosition);
		if (position) {
			return {
				title: 'Deployment mengantre',
				desc:
					queuePosition === 1
						? `${position}. Deployment ini yang berikutnya diambil server.`
						: `${position}. Server mengambil deployment ini setelah build di depannya selesai, jadi urutannya bisa bergeser.`
			};
		}
		return {
			title: 'Deployment mengantre',
			desc: 'Server sudah siap. Prosesnya mulai begitu server mengambil deployment ini.'
		};
	}
	return {
		title: 'Deployment sedang berjalan',
		desc: `Tahap: ${currentStepLabel ?? '-'}. Kamu boleh meninggalkan halaman ini dan kembali lagi nanti.`
	};
}

export function getStatusDisplay({
	status,
	currentStepLabel,
	durationLabel,
	failedStepLabel,
	failureCategory,
	failureCode,
	failureSummary,
	userFixable,
	recoveryHint,
	servingState,
	queueState,
	queuePosition,
	cancelRequested
}: StatusDisplayInput) {
	const fallback = getFallbackFailureCopy(failureCode, failureCategory);
	const failureDescription = fallback
		? fallback.summary
		: getFailureDescription(failedStepLabel, failureCategory, userFixable, failureSummary);
	const isQueued = status === 'running' && Boolean(queueState) && !cancelRequested;
	const isUnhealthy =
		status === 'success' && (servingState === 'crash_looping' || servingState === 'not_serving');
	const messages = {
		running: getRunningMessage(currentStepLabel, queueState, cancelRequested, queuePosition),
		success: {
			title: getSuccessTitle(servingState),
			desc: getSuccessDescription(durationLabel, servingState)
		},
		failed: {
			title: getFailureHeadline(failureCategory, failureCode),
			desc: failureDescription
		},
		cancelled: {
			title: 'Deployment dibatalkan',
			desc: 'Deployment ini dihentikan sebelum selesai.'
		}
	} as const;

	return {
		...messages[status],
		recoveryHint: status === 'failed' ? (fallback?.recoveryHint ?? recoveryHint) : undefined,
		// Running is healthy, so teal. Waiting in a queue is the one state that may need a look.
		bannerBgClass: isQueued
			? 'bg-queued-soft'
			: isUnhealthy
				? 'bg-accent-soft'
				: bannerBgMap[status],
		iconColorClass: isQueued
			? 'bg-queued text-white'
			: isUnhealthy
				? 'bg-warning text-white'
				: bannerIconColorMap[status]
	};
}

/** Stage names as the API sends them in `status` and `failure.stage`. */
const statusStages: Record<string, DeploymentStage> = {
	queued: 'Queued',
	cloning: 'Cloning',
	analyzing: 'Analyzing',
	building: 'Building',
	deploying: 'Deploying',
	health_checking: 'HealthChecking',
	routing: 'Routing',
	succeeded: 'Succeeded',
	failed: 'Failed',
	cancelled: 'Cancelled'
};

export function getStageFromStatus(status: string | null | undefined): DeploymentStage | undefined {
	return status ? statusStages[status] : undefined;
}

export function getDeploymentStatusLabel(status: string): string {
	const stage = getStageFromStatus(status);
	return stage ? getDeploymentStageLabel(stage) : status.replaceAll('_', ' ');
}

/** The hint is the API's text; only its label depends on whether the user can repair this. */
export function getRecoveryHintLabel(userFixable?: boolean): string {
	return userFixable === false ? 'Yang bisa kamu lakukan:' : 'Cara memperbaiki:';
}

export function getTimeLabel(status: BannerStatus): string {
	return timeLabelMap[status];
}

export function deriveBannerState(
	progress: DeploymentProgress,
	elapsedSeconds: number
): StatusDisplayInput {
	const status = getBannerStatus(progress.stage);

	switch (status) {
		case 'failed':
			return {
				status,
				failedStepLabel: progress.steps.find((step) => step.status === 'failed')?.title
			};

		case 'success':
			return {
				status,
				durationLabel: formatDuration(elapsedSeconds)
			};

		case 'running':
			return {
				status,
				currentStepLabel: getDeploymentStageLabel(progress.stage)
			};

		case 'cancelled':
			return { status };
	}
}

export function getBannerStatusFromDeploymentStatus(status: string): BannerStatus {
	switch (status) {
		case 'succeeded':
			return 'success';

		case 'failed':
			return 'failed';

		case 'cancelled':
			return 'cancelled';

		default:
			return 'running';
	}
}
