import { ApiError } from '$lib/api/errors';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { ProjectUptime, UptimeIncident } from '$lib/api/resources/uptime';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { STATIC_FILES_COPY } from '$lib/features/projects/serving';
import { formatDuration } from '$lib/utils/date';

/**
 * Whether the installation checks uptime (`pilot-limits.uptime.enabled`). Off until the limits
 * arrive, and from an API before the feature: no uptime card and no setting then.
 */
export function uptimeEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.uptime?.enabled === true;
}

/** Re-read while the card is on screen; the agent checks about once a minute. */
export const UPTIME_POLL_MS = 60_000;

/** Incidents shown before "Lihat semua"; the API sends at most 20. */
export const UPTIME_VISIBLE_INCIDENTS = 3;

export const UPTIME_COPY = {
	title: 'Uptime',
	loading: 'Memuat status uptime...',
	error: 'Status uptime belum bisa dimuat.',
	retry: 'Coba lagi',
	since: 'Sejak',
	lastChecked: 'Diperiksa',
	downtime: 'Total gangguan',
	noDowntime: 'Tidak pernah',
	incidentsTitle: 'Gangguan 7 hari terakhir',
	noIncidents: 'Tidak ada gangguan dalam 7 hari terakhir.',
	showAll: (count: number) => `Lihat semua (${count})`,
	showFewer: 'Lebih sedikit',
	ongoing: 'Masih berlangsung',
	emailed: 'Email terkirim',
	viewLog: 'Lihat log',
	learnTopic: 'cara Sakala memeriksa uptime',
	learn: (policy: ProjectUptime['policy']) =>
		`Sakala membuka halaman utama aplikasimu (GET /) dari dalam server secara berkala. Jawaban dengan status di bawah 500 dihitung menjawab. Setelah ${policy.failures_before_alert} pemeriksaan gagal berturut-turut, aplikasimu dianggap tidak menjawab dan Sakala memberi tahu lewat lonceng dan email. Setelah ${policy.successes_before_recovery} pemeriksaan berhasil, aplikasimu dianggap menjawab lagi.`,
	learnNotify: 'Kabarnya diatur di Pengaturan, bagian Notifikasi, baris "Aplikasi tidak menjawab".'
} as const;

export type UptimeStatusView = {
	label: string;
	tone: BadgeTone;
	/** One sentence under the badge: why, or what happens next. */
	sentence: string;
};

/** The failure in a few words, for an incident row: `Error 503`. */
export function failureLabel(reason: string, statusCode: number | null): string {
	switch (reason) {
		case 'http_5xx':
			return statusCode === null ? 'Menjawab dengan error' : `Error ${statusCode}`;
		case 'no_connection':
			return 'Tidak menerima koneksi';
		case 'timeout':
			return 'Tidak menjawab dalam 5 detik';
		case 'unresolved':
			return 'Container tidak ditemukan';
		default:
			return 'Pemeriksaan gagal';
	}
}

/** The failure as the rest of a sentence, as the email says it: `aplikasi menjawab dengan error 503`. */
function failureSentence(reason: string, statusCode: number | null): string {
	switch (reason) {
		case 'http_5xx':
			return statusCode === null
				? 'aplikasi menjawab dengan error'
				: `aplikasi menjawab dengan error ${statusCode}`;
		case 'no_connection':
			return 'aplikasi tidak menerima koneksi';
		case 'timeout':
			return 'aplikasi tidak menjawab dalam 5 detik';
		case 'unresolved':
			return 'container aplikasi tidak ditemukan';
		default:
			return 'pemeriksaannya gagal';
	}
}

const NOT_MONITORED_SENTENCES: Record<string, string> = {
	sleeping: 'Aplikasi sedang tidur, jadi tidak diperiksa. Pemeriksaan tidak membangunkannya.',
	stopped: 'Aplikasi tidak berjalan, jadi tidak ada yang diperiksa.',
	deploying: 'Deployment sedang berjalan. Pemeriksaan lanjut setelah selesai.',
	suspended: 'Proyek ini ditangguhkan, jadi tidak diperiksa.',
	static_files: STATIC_FILES_COPY.uptimeNotMonitored,
	node_unsupported: 'Server yang menjalankan aplikasi ini belum bisa memeriksa uptime.',
	no_recent_checks: 'Hasil pemeriksaan terbaru belum masuk dari server.'
};

export function uptimeStatusView(uptime: ProjectUptime): UptimeStatusView {
	switch (uptime.status) {
		case 'up':
			return {
				label: 'Menjawab',
				tone: 'success',
				sentence: 'Aplikasimu menjawab pemeriksaan Sakala.'
			};
		case 'down': {
			// Recovering: a check answered, which resets the failures, but the app counts as down
			// until `successes_before_recovery` answer in a row.
			if (uptime.consecutive_failures === 0) {
				return {
					label: 'Tidak menjawab',
					tone: 'error',
					sentence: `Pemeriksaan terakhir berhasil. Dianggap menjawab lagi setelah ${uptime.policy.successes_before_recovery} kali berhasil berturut-turut.`
				};
			}
			const failure = uptime.last_failure;
			const why = failure ? `: ${failureSentence(failure.reason, failure.status_code)}` : '';
			return {
				label: 'Tidak menjawab',
				tone: 'error',
				sentence: `${uptime.consecutive_failures} pemeriksaan terakhir gagal${why}.`
			};
		}
		case 'unknown':
			return {
				label: 'Menunggu pemeriksaan',
				tone: 'neutral',
				sentence: 'Status muncul setelah beberapa pemeriksaan pertama.'
			};
		case 'not_monitored':
			return {
				label: 'Tidak dipantau',
				tone: 'muted',
				sentence:
					NOT_MONITORED_SENTENCES[uptime.not_monitored_reason ?? ''] ??
					'Aplikasi ini sedang tidak diperiksa.'
			};
		default:
			return { label: 'Status tidak dikenal', tone: 'muted', sentence: '' };
	}
}

/**
 * When the current state began, for "Sejak": for a down app the outage's start, the first failed
 * check (the open incident's `started_at`), not the moment it was declared down (`status_since`,
 * a few checks later), so the card names one start for one outage. For an app that answers,
 * `status_since`. Nothing for the other states: a stored time from before a sleep means nothing.
 */
export function uptimeSince(uptime: ProjectUptime): string | null {
	if (uptime.status === 'down') {
		const open = uptime.incidents.find((incident) => incident.ended_at === null);
		return open?.started_at ?? uptime.status_since;
	}
	return uptime.status === 'up' ? uptime.status_since : null;
}

/** `12 menit`, or "Tidak pernah" for a clean week. */
export function downtimeLabel(seconds: number): string {
	return seconds > 0 ? formatDuration(seconds) : UPTIME_COPY.noDowntime;
}

/** How an incident ended, or that it has not. */
export function incidentOutcome(incident: UptimeIncident): string {
	if (incident.ended_at === null) return UPTIME_COPY.ongoing;
	switch (incident.ended_reason) {
		case 'recovered':
			return 'Pulih';
		case 'not_monitored':
			return 'Pemeriksaan berhenti';
		default:
			return 'Selesai';
	}
}

/** How long it lasted, up to now for one still open. */
export function incidentDurationSeconds(incident: UptimeIncident, nowMs: number): number {
	const end = incident.ended_at ? Date.parse(incident.ended_at) : nowMs;
	return Math.max(0, (end - Date.parse(incident.started_at)) / 1_000);
}

/** A 404: the installation turned uptime off since the limits were read. The card goes away. */
export function isUptimeOff(error: unknown): boolean {
	return error instanceof ApiError && error.status === 404;
}
