import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import {
	ABUSE_ERROR_CODES,
	ApiError,
	getErrorMessage,
	getFieldError,
	wasUnanswered
} from '$lib/api/errors';
import { parseAbuseRefusal } from '$lib/api/resources/abuse-refusals';
import type {
	AbuseCategory,
	AbuseReport,
	AbuseReportDetail,
	AbuseReportEvent,
	AbuseReportOwner,
	AbuseSeverity,
	AbuseSource,
	AbuseStatus
} from '$lib/api/resources/admin/abuse-reports';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import { detectorRuleLabel } from './evidence';
import { CUSTOM_DOMAIN_STATUS_LABELS } from './format';

/**
 * Abuse reports and appeals for admins (docs/ABUSE.md in sakala-api). Hidden until the API says the
 * server has them on.
 */
export function abuseReportsEnabled(
	limits: Pick<PilotLimits, 'abuse_reports'> | null | undefined
): boolean {
	return limits?.abuse_reports?.enabled === true;
}

/** Longest a note may be (`AbuseNoteRequest`), and what goes into a recorded report. */
export const ABUSE_NOTE_MAX = 2000;
export const ABUSE_DESCRIPTION_MAX = 5000;
export const ABUSE_URL_MAX = 2048;

type Label = { label: string; tone: BadgeTone };

export const ABUSE_CATEGORY_LABELS: Record<AbuseCategory, string> = {
	phishing: 'Phishing',
	malware: 'Malware',
	spam: 'Spam',
	scanning: 'Pemindaian jaringan',
	proxy: 'Proxy',
	mining: 'Mining',
	illegal_content: 'Konten ilegal',
	copyright: 'Hak cipta',
	other: 'Lainnya'
};

export const ABUSE_SOURCE_LABELS: Record<AbuseSource, string> = {
	public_form: 'Formulir publik',
	email: 'Email',
	admin: 'Temuan admin',
	detector_egress: 'Detektor jaringan',
	detector_cpu: 'Detektor CPU',
	appeal: 'Banding'
};

const STATUS: Record<AbuseStatus, Label> = {
	new: { label: 'Baru', tone: 'info' },
	triaging: { label: 'Ditangani', tone: 'running' },
	actioned: { label: 'Selesai', tone: 'success' },
	dismissed: { label: 'Ditolak', tone: 'muted' },
	duplicate: { label: 'Duplikat', tone: 'muted' }
};

export const ABUSE_SEVERITY_LABELS: Record<AbuseSeverity, string> = {
	low: 'Rendah',
	medium: 'Sedang',
	high: 'Tinggi'
};

/** What a decided appeal is called; `status` alone reads "Selesai" for both answers. */
export const APPEAL_DECISION_LABELS: Record<string, Label> = {
	lifted: { label: 'Penangguhan dibuka', tone: 'success' },
	upheld: { label: 'Penangguhan dikuatkan', tone: 'warning' },
	withdrawn: { label: 'Tidak berlaku lagi', tone: 'muted' }
};

const options = <T extends string>(labels: Record<T, string>) =>
	(Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));

export const ABUSE_CATEGORY_OPTIONS = options(ABUSE_CATEGORY_LABELS);
export const ABUSE_SOURCE_OPTIONS = options(ABUSE_SOURCE_LABELS);
export const ABUSE_SEVERITY_OPTIONS = options(ABUSE_SEVERITY_LABELS);

/** An unknown value from a newer API shows as itself. */
export const abuseCategoryLabel = (value: string): string =>
	(ABUSE_CATEGORY_LABELS as Record<string, string>)[value] ?? value;
export const abuseSourceLabel = (value: string): string =>
	(ABUSE_SOURCE_LABELS as Record<string, string>)[value] ?? value;
export const abuseSeverityLabel = (value: string): string =>
	(ABUSE_SEVERITY_LABELS as Record<string, string>)[value] ?? value;
export const abuseStatus = (value: string): Label =>
	(STATUS as Record<string, Label>)[value] ?? { label: value, tone: 'neutral' };
export const appealDecision = (value: string): Label =>
	APPEAL_DECISION_LABELS[value] ?? { label: value, tone: 'neutral' };

const OPEN_STATUSES: readonly string[] = ['new', 'triaging'] satisfies AbuseStatus[];
const URGENT_CATEGORIES: readonly string[] = ['phishing', 'malware'] satisfies AbuseCategory[];

export const isOpenReport = (report: Pick<AbuseReport, 'status'>) =>
	OPEN_STATUSES.includes(report.status);
export const isAppealReport = (report: Pick<AbuseReport, 'source'>) => report.source === 'appeal';
export const isDetectorReport = (report: Pick<AbuseReport, 'source'>) =>
	report.source.startsWith('detector_');
export const isSuspended = (project: { status: string }) => project.status === 'suspended';

/**
 * What `platform:health` alerts maintainers about, by the same rule (`abuse_reports` in the API's
 * docs/PLATFORM_HEALTH.md): new phishing and malware, detector findings, and appeals.
 */
export const isUrgentReport = (report: Pick<AbuseReport, 'status' | 'category' | 'source'>) =>
	report.status === 'new' &&
	(URGENT_CATEGORIES.includes(report.category) ||
		isDetectorReport(report) ||
		isAppealReport(report));

/** The heading of a report everywhere, its page title included: never its address or reporter. */
export const reportTitle = (report: Pick<AbuseReport, 'reference' | 'source'>) =>
	`${isAppealReport(report) ? 'Banding' : 'Laporan'} ${report.reference}`;

/**
 * The queue's one status choice. The API splits it into `status` and `open`; the queue opens on
 * what still needs someone, so `''` is the open ones and `all` asks for everything.
 */
export const QUEUE_STATUS_OPTIONS = [
	...options({ new: STATUS.new.label, triaging: STATUS.triaging.label }),
	{ value: 'closed', label: 'Semua yang ditutup' },
	...options({
		actioned: STATUS.actioned.label,
		dismissed: STATUS.dismissed.label,
		duplicate: STATUS.duplicate.label
	}),
	{ value: 'all', label: 'Semua laporan' }
];

export function queueStatusParams(status: string): { open?: string; status?: string } {
	if (status === '') return { open: '1' };
	if (status === 'closed') return { open: '0' };
	if (status === 'all') return {};
	return { status };
}

/**
 * Whether the text can be a report's reference or host, the only things the API searches. Neither
 * holds a space or an `@`; a reporter's name or address does, and must not end up in the page's URL.
 */
export const isReportSearch = (text: string) => !/[@\s]/.test(text.trim());

/**
 * The address to open after the warning, or null when it is not a web address. Only http and https:
 * a reported `javascript:` or `data:` address must never reach the browser.
 */
export function openableUrl(raw: string | null | undefined): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw);
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
}

/** The API assumes https when a scheme is missing; the form says the same before it is sent. */
export function reportedUrlProblem(raw: string): string | null {
	const text = raw.trim();
	if (text.length > ABUSE_URL_MAX) return `Alamat paling panjang ${ABUSE_URL_MAX} karakter.`;
	const url = openableUrl(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
	return url && new URL(url).hostname.includes('.')
		? null
		: 'Isi alamat web yang lengkap, misalnya https://nama.example/halaman.';
}

const EVENT_LABELS: Record<string, string> = {
	submitted: 'Laporan masuk',
	recorded: 'Laporan dicatat',
	detected: 'Ditemukan detektor',
	escalated: 'Temuannya memburuk',
	triaged: 'Laporan ditangani',
	note_added: 'Catatan',
	project_suspended: 'Proyek ditangguhkan',
	domain_disabled: 'Custom domain dinonaktifkan',
	bucket_lock_requested: 'Penguncian bucket diminta',
	valkey_lock_requested: 'Penguncian Valkey diminta',
	resolved: 'Laporan diselesaikan',
	dismissed: 'Laporan ditolak',
	marked_duplicate: 'Ditandai duplikat',
	appeal_lifted: 'Penangguhan dibuka',
	appeal_upheld: 'Penangguhan dikuatkan',
	appeal_withdrawn: 'Banding tidak berlaku lagi'
};

/** What happened, with the thing it happened to when the report knows its name. */
export function eventTitle(event: AbuseReportEvent, detail: AbuseReportDetail): string {
	const label =
		event.type === 'project_suspended' && event.metadata.automatic === true
			? 'Proyek ditangguhkan otomatis'
			: (EVENT_LABELS[event.type] ?? event.type);
	const text = (key: string) => {
		const value = event.metadata[key];
		return typeof value === 'string' && value ? value : null;
	};
	const named = (() => {
		switch (event.type) {
			case 'detected':
			case 'escalated': {
				const rule = text('rule');
				return rule ? detectorRuleLabel(rule) : null;
			}
			case 'project_suspended':
				return text('project_slug');
			case 'domain_disabled':
				return text('hostname');
			case 'bucket_lock_requested':
				return detail.buckets.find((item) => item.id === text('bucket_id'))?.name ?? null;
			case 'valkey_lock_requested':
				return detail.valkeys.find((item) => item.id === text('valkey_id'))?.name ?? null;
			case 'marked_duplicate':
				return detail.duplicate_of?.reference ?? null;
			default:
				return null;
		}
	})();
	return named ? `${label}: ${named}` : label;
}

/** Whether an admin already asked the node to lock it. Its status only changes once it reports. */
export function lockRequested(
	detail: Pick<AbuseReportDetail, 'events'>,
	kind: 'bucket' | 'valkey',
	id: string
): boolean {
	return detail.events.some(
		(event) => event.type === `${kind}_lock_requested` && event.metadata[`${kind}_id`] === id
	);
}

const RESOURCE_STATUS_LABELS: Record<string, string> = {
	provisioning: 'Disiapkan',
	ready: 'Siap',
	locked: 'Dikunci',
	deleting: 'Dihapus',
	deleted: 'Dihapus',
	failed: 'Gagal'
};
export const resourceStatusLabel = (value: string) => RESOURCE_STATUS_LABELS[value] ?? value;
export const domainStatusLabel = (value: string) => CUSTOM_DOMAIN_STATUS_LABELS[value] ?? value;

/** Only a `ready` bucket or Valkey can be locked, and a domain not already off or gone. */
export const canLock = (item: { status: string }) => item.status === 'ready';
export const canDisableDomain = (item: { status: string; admin_disabled: boolean }) =>
	!item.admin_disabled && item.status !== 'released';

/** A team is marked, because suspending there also touches people other than this owner. */
export const workspaceName = (workspace: { name: string; type: string }) =>
	workspace.type === 'team' ? `${workspace.name} (tim)` : workspace.name;

export const ownerProjectsToSuspend = (owner: Pick<AbuseReportOwner, 'projects'>) =>
	owner.projects.filter((project) => !isSuspended(project));

export type AbuseProblem = {
	/**
	 * `stale`: the report changed, nothing happened, and only a fresh page helps. `text`: the message
	 * itself must change. `unsure`: no answer came, so it may have happened. `other`: said as it is.
	 */
	kind: 'stale' | 'text' | 'unsure' | 'other';
	message: string;
};

const STALE_CODES: readonly string[] = [
	ABUSE_ERROR_CODES.closed,
	ABUSE_ERROR_CODES.notMatched,
	ABUSE_ERROR_CODES.matchChanged,
	ABUSE_ERROR_CODES.isAppeal,
	ABUSE_ERROR_CODES.notAppeal,
	ABUSE_ERROR_CODES.targetState
];

/** The page offered this target itself, so a refusal of it means that the match has changed. */
const TARGET_FIELDS = ['domain_id', 'bucket_id', 'valkey_id', 'user_id'];
export const isTargetRefusal = (error: unknown) =>
	TARGET_FIELDS.some((field) => Boolean(getFieldError(error, field)));

/** `safeToRepeat`: the request carried an Idempotency-Key, so sending it again cannot act twice. */
export function describeAbuseProblem(
	error: unknown,
	{ safeToRepeat }: { safeToRepeat: boolean }
): AbuseProblem {
	if (!(error instanceof ApiError) || wasUnanswered(error)) {
		return {
			kind: 'unsure',
			message: safeToRepeat
				? 'Jawaban server tidak sampai. Kirim lagi: permintaan yang sama tidak dijalankan dua kali.'
				: 'Jawaban server tidak sampai, jadi belum pasti apakah ini sudah dijalankan. Cek riwayat laporan sebelum mengirim lagi.'
		};
	}
	if (error.code === ABUSE_ERROR_CODES.namesReporter) {
		return {
			kind: 'text',
			message:
				'Teks ini memuat nama atau email pelapor, padahal pengelola proyek akan membacanya. Hapus dulu.'
		};
	}
	if (error.code && STALE_CODES.includes(error.code)) {
		return { kind: 'stale', message: staleMessage(error) };
	}
	if (isTargetRefusal(error)) {
		return {
			kind: 'stale',
			message:
				'Yang dituju bukan lagi bagian dari laporan ini. Mungkin laporannya baru dihubungkan ke proyek lain. Tidak ada yang dijalankan.'
		};
	}
	if (error.status === 404) {
		return {
			kind: 'stale',
			message:
				'Yang dituju tidak ada lagi, atau fitur ini baru dimatikan di server. Tidak ada yang dijalankan.'
		};
	}
	if (error.isForbidden) {
		return {
			kind: 'other',
			message: 'API menolak: akunmu tidak lagi punya akses admin. Muat ulang halaman.'
		};
	}
	return { kind: 'other', message: getErrorMessage(error, 'Permintaan gagal. Coba lagi.') };
}

function staleMessage(error: ApiError): string {
	const nothing = 'Tidak ada yang dijalankan.';
	switch (error.code) {
		case ABUSE_ERROR_CODES.closed: {
			const status = parseAbuseRefusal(ABUSE_ERROR_CODES.closed, error.details)?.status;
			return `Laporan ini sudah ditutup${status ? ` dengan status "${abuseStatus(status).label}"` : ''}. ${nothing}`;
		}
		case ABUSE_ERROR_CODES.notMatched:
			return `Laporan ini belum terhubung ke proyek mana pun. ${nothing}`;
		case ABUSE_ERROR_CODES.matchChanged:
			return `Laporan ini baru dihubungkan ke proyek lain. ${nothing}`;
		case ABUSE_ERROR_CODES.isAppeal:
			return `Ini banding, bukan laporan. Putuskan lewat Buka atau Kuatkan penangguhan. ${nothing}`;
		case ABUSE_ERROR_CODES.notAppeal:
			return `Ini laporan, bukan banding. ${nothing}`;
		default: {
			const status = parseAbuseRefusal(ABUSE_ERROR_CODES.targetState, error.details)?.target_status;
			// Still what it was when offered: another lock or unlock is on its way to the node.
			if (status === 'ready') {
				return `Penguncian atau pembukaannya masih berjalan di node. ${nothing}`;
			}
			const label = status
				? (CUSTOM_DOMAIN_STATUS_LABELS[status] ?? resourceStatusLabel(status))
				: null;
			return `Statusnya sudah berubah${label ? ` menjadi "${label}"` : ''}. ${nothing}`;
		}
	}
}

/**
 * Characters that change how text around them is drawn without being seen: zero-width ones and the
 * bidirectional controls, which can make `evil.example` read as another name.
 */
const HIDDEN_CHARACTERS = /[\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

/** Reported text with those characters written out, so it reads as what it is. */
export function showHiddenCharacters(text: string): string {
	return text.replace(
		HIDDEN_CHARACTERS,
		(character) => `[U+${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`
	);
}

export const ABUSE_COPY = {
	title: 'Laporan penyalahgunaan',
	off: 'Laporan penyalahgunaan tidak aktif',
	offText: 'Server ini berjalan dengan SAKALA_ABUSE_REPORTS_ENABLED mati.'
} as const;
