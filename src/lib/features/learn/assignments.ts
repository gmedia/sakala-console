import { ApiError, LEARN_ERROR_CODES, NetworkError, getErrorMessage } from '$lib/api/errors';
import type {
	Assignment,
	AssignmentCheck,
	AssignmentCheckRequest,
	AssignmentProgress,
	AssignmentSummary
} from '$lib/api/resources/assignments';
import { parseClassroomRefusal } from '$lib/api/resources/classroom-refusals';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { failureCategoryLabel } from '$lib/features/admin/format';
import { getFailureHeadline } from '$lib/features/deployments/status-config';
import { normalizeGithubRepositoryUrl } from '$lib/features/projects/validation/repositoryUrl';

/*
 * Assignments of Sakala Learn (ADR-026, slices C3 and C4): labels, steps, and messages, as pure
 * functions so their rules are tested without a browser. Everything here describes technical
 * states ("menjawab 500"), never a grade (design §4, decisions 8 and 9).
 */

/** Limits of the API (AssignmentRules, AssignmentCheckPath in sakala-api). */
export const ASSIGNMENT_TITLE_MAX_LENGTH = 120;
export const ASSIGNMENT_DESCRIPTION_MAX_LENGTH = 2000;
export const CHECK_PATH_MAX_LENGTH = 200;
export const CHECK_PATH_DEFAULT = '/';
export const MAX_ASSIGNMENTS_PER_CLASSROOM = 50;
/** One page of the summary table; the API's own default. */
export const ASSIGNMENT_PARTICIPANTS_PER_PAGE = 25;
/**
 * A check gives up after 10 seconds (docs/LEARN.md), so results asked for with "Periksa ulang" are
 * read again a little after that.
 */
export const CHECK_RESULT_DELAY_MS = 12_000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const ASSIGNMENT_STATUSES = [
	'healthy',
	'unhealthy',
	'failed',
	'in_progress',
	'unchecked',
	'not_started',
	'moved'
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

type StatusView = { label: string; count: string; tone: BadgeTone };

/**
 * The derived statuses (docs/LEARN.md, "Status turunan"). `moved`: the participant moved the linked
 * project to their personal workspace (sakala-api #238); what they submitted before stays. "Men-deploy" follows the Console's
 * glossary for a deployment queued or building, where the design draft said "Berjalan".
 */
export const ASSIGNMENT_STATUS_VIEWS: Record<AssignmentStatus, StatusView> = {
	healthy: { label: 'Sehat', count: 'sehat', tone: 'success' },
	unhealthy: { label: 'Tidak sehat', count: 'tidak sehat', tone: 'warning' },
	failed: { label: 'Gagal build', count: 'gagal build', tone: 'error' },
	in_progress: { label: 'Men-deploy', count: 'men-deploy', tone: 'running' },
	unchecked: { label: 'Belum dicek', count: 'belum dicek', tone: 'queued' },
	not_started: { label: 'Belum mulai', count: 'belum mulai', tone: 'muted' },
	moved: { label: 'Dipindahkan peserta', count: 'dipindahkan', tone: 'neutral' }
};

export function isAssignmentStatus(value: string | null | undefined): value is AssignmentStatus {
	return (ASSIGNMENT_STATUSES as readonly string[]).includes(value ?? '');
}

/** A status a later API adds still shows, as a general state. */
export function assignmentStatusView(status: string): StatusView {
	return isAssignmentStatus(status)
		? ASSIGNMENT_STATUS_VIEWS[status]
		: { label: 'Status lain', count: 'status lain', tone: 'muted' };
}

/** "Gagal build · Timeout" for a failed build with a category other than build itself. */
export function progressStatusLabel(
	progress: Pick<AssignmentProgress, 'status' | 'failure_category'>
): string {
	const view = assignmentStatusView(progress.status);
	if (progress.status !== 'failed' || !progress.failure_category) return view.label;
	if (progress.failure_category === 'build') return view.label;
	return `${view.label} · ${failureCategoryLabel(progress.failure_category)}`;
}

/** Deployment statuses in the Console's glossary. */
export function deploymentStatusLabel(status: string): string {
	switch (status) {
		case 'succeeded':
			return 'Berhasil';
		case 'failed':
			return 'Gagal';
		case 'cancelled':
			return 'Dibatalkan';
		case 'queued':
			return 'Mengantre';
		default:
			return 'Men-deploy';
	}
}

const REDIRECT = /^3\d\d$/;

/**
 * What a check saw, as a technical state: "Menjawab 200", "Menjawab 500", "Redirect 302 tidak
 * diikuti", "Tidak bisa dijangkau". With a path: "Menjawab 200 di /health".
 */
export function checkResultText(
	check: Pick<AssignmentCheck, 'result' | 'http_status'>,
	path?: string | null
): string {
	const where = path ? ` di ${path}` : '';
	if (check.result === 'unreachable' || check.http_status === null) {
		return `Tidak bisa dijangkau${where}`;
	}
	if (REDIRECT.test(String(check.http_status))) {
		return `Redirect ${check.http_status} tidak diikuti${where}`;
	}
	return `Menjawab ${check.http_status}${where}`;
}

export function checkResultTone(check: Pick<AssignmentCheck, 'result'>): BadgeTone {
	if (check.result === 'passed') return 'success';
	if (check.result === 'failed') return 'warning';
	return 'error';
}

export function checkTriggerLabel(trigger: string): string {
	return trigger === 'manual' ? 'Periksa ulang' : 'Setelah deploy';
}

/** `412 ms`, `1,2 detik`, `10 detik`. */
export function checkDurationLabel(ms: number): string {
	if (ms < 1000) return `${ms} ms`;
	const seconds = ms / 1000;
	return `${seconds.toLocaleString('id-ID', { maximumFractionDigits: 1 })} detik`;
}

/** The first seven characters, as git shows them. */
export function shortSha(sha: string | null | undefined): string | null {
	return sha ? sha.slice(0, 7) : null;
}

const SKIP_REASONS: Record<string, string> = {
	sleeping: 'proyeknya sedang tidur dan tidak dibangunkan',
	not_running: 'proyeknya tidak sedang berjalan',
	no_project: 'belum ada proyek yang ditautkan',
	rate_limited: 'proyeknya baru saja dicek'
};

export function skipReasonText(reason: string | null): string {
	return (reason && SKIP_REASONS[reason]) || 'dilewati';
}

/** The answer to "Periksa ulang" for one participant. */
export function checkRequestMessage(row: AssignmentCheckRequest, name: string): string {
	if (row.outcome === 'queued') {
		return `Cek untuk ${name} diantrekan. Hasilnya muncul dalam beberapa detik.`;
	}
	return `Cek untuk ${name} dilewati: ${skipReasonText(row.reason)}.`;
}

/**
 * The answer to a round, as one sentence: "Cek diantrekan untuk 6 peserta. Dilewati: 1 tidur,
 * 4 tidak berjalan, 1 belum menautkan proyek."
 */
export function checkRoundMessage(rows: AssignmentCheckRequest[]): string {
	const queued = rows.filter((row) => row.outcome === 'queued').length;
	const skipped = new Map<string, number>();
	for (const row of rows) {
		if (row.outcome === 'queued') continue;
		const reason = row.reason ?? 'other';
		skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
	}
	const words: Record<string, string> = {
		sleeping: 'tidur',
		not_running: 'tidak berjalan',
		no_project: 'belum menautkan proyek',
		rate_limited: 'baru saja dicek',
		other: 'lainnya'
	};
	const parts = [...skipped].map(([reason, count]) => `${count} ${words[reason] ?? words.other}`);
	const head =
		queued > 0 ? `Cek diantrekan untuk ${queued} peserta.` : 'Tidak ada cek yang diantrekan.';
	return parts.length > 0 ? `${head} Dilewati: ${parts.join(', ')}.` : head;
}

const dueFormat = new Intl.DateTimeFormat('id-ID', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** `9 Des 2026, 00.00` in the browser's time zone. */
export function formatDueAt(date: string): string {
	return dueFormat.format(new Date(date));
}

export type DueView = { label: string; tone: BadgeTone; past: boolean };

/** How far the due date is: "3 hari lagi", "5 jam lagi", "Tenggat lewat". */
export function dueView(dueAt: string, now: number = Date.now()): DueView {
	const left = new Date(dueAt).getTime() - now;
	if (left <= 0) return { label: 'Tenggat lewat', tone: 'warning', past: true };
	if (left < HOUR_MS) return { label: 'Kurang dari 1 jam lagi', tone: 'warning', past: false };
	if (left < DAY_MS) {
		return { label: `${Math.floor(left / HOUR_MS)} jam lagi`, tone: 'warning', past: false };
	}
	return { label: `${Math.ceil(left / DAY_MS)} hari lagi`, tone: 'neutral', past: false };
}

export function isPastDue(assignment: Pick<Assignment, 'due_at'>, now: number = Date.now()) {
	return new Date(assignment.due_at).getTime() <= now;
}

export type StepId = 'template' | 'project' | 'deploy' | 'submit';
export type StepState = 'done' | 'current' | 'upcoming';
export type ParticipantStep = { id: StepId; number: number; title: string; state: StepState };

const STEP_TITLES: Record<StepId, string> = {
	template: 'Buat repo dari template',
	project: 'Tautkan proyek',
	deploy: 'Deploy dan cek',
	submit: 'Kumpulkan'
};

/**
 * The participant's numbered steps (design §7). The template step only exists with a template,
 * and counts as done once a project is linked: Sakala cannot see the repository being made. The
 * first step not done is the current one; a submission may come before a healthy check, since
 * "Kumpulkan" stays open when the check failed.
 */
export function deriveParticipantSteps(
	assignment: Pick<Assignment, 'template_generate_url'>,
	progress: Pick<AssignmentProgress, 'project' | 'status' | 'submitted'>
): ParticipantStep[] {
	const linked = progress.project !== null;
	const ids: StepId[] = assignment.template_generate_url
		? ['template', 'project', 'deploy', 'submit']
		: ['project', 'deploy', 'submit'];
	const done: Record<StepId, boolean> = {
		template: linked,
		project: linked,
		deploy: linked && progress.status === 'healthy',
		submit: progress.submitted
	};
	const current = ids.find((id) => !done[id]);
	return ids.map((id, index) => ({
		id,
		number: index + 1,
		title: STEP_TITLES[id],
		state: done[id] ? 'done' : id === current ? 'current' : 'upcoming'
	}));
}

export type SubmitState = {
	/** The button works. */
	enabled: boolean;
	/** One sentence above the button, or null. */
	note: string | null;
	/** The note is a warning, not a fact. */
	warn: boolean;
	/** A submission now would be marked late. */
	late: boolean;
};

/**
 * "Kumpulkan" stays open while the check fails or is still running (design §6): the sentence says
 * what the teacher will see. It closes only without a project, or past a due date that takes no late
 * work, and the sentence says why.
 */
/** Why linking and submitting are closed in a class that ended (CLASSROOM_ARCHIVED). */
export const CLASS_ENDED_NOTE =
	'Kelas ini sudah selesai, jadi proyek tidak bisa ditautkan atau dikumpulkan lagi.';

export function submitState(
	assignment: Pick<Assignment, 'due_at' | 'allows_late'>,
	progress: Pick<AssignmentProgress, 'project' | 'status' | 'latest_deployment'>,
	now: number = Date.now(),
	/** The class ended (`classroom.status` not `active`, or `ends_at` passed). */
	ended = false
): SubmitState {
	if (ended) return { enabled: false, note: CLASS_ENDED_NOTE, warn: false, late: false };
	const past = isPastDue(assignment, now);
	if (past && !assignment.allows_late) {
		return {
			enabled: false,
			note: 'Tenggat sudah lewat, dan pengajar tidak menerima pengumpulan terlambat.',
			warn: true,
			late: false
		};
	}
	if (!progress.project) {
		return { enabled: false, note: 'Tautkan proyek dulu.', warn: false, late: false };
	}
	if (!progress.latest_deployment) {
		return {
			enabled: false,
			note: 'Deploy proyek ini dulu. Yang dikumpulkan adalah deployment-nya.',
			warn: false,
			late: false
		};
	}
	const lateNote = past ? ' Tenggat sudah lewat, jadi pengumpulan ini ditandai terlambat.' : '';
	const sentence = (text: string | null): string | null =>
		text ? `${text}${lateNote}` : lateNote.trim() || null;
	switch (progress.status) {
		case 'healthy':
			return { enabled: true, note: sentence(null), warn: past, late: past };
		case 'unhealthy':
			return {
				enabled: true,
				note: sentence(
					'Cek terakhir gagal. Kamu tetap bisa mengumpulkan, dan pengajar melihat hasil ceknya.'
				),
				warn: true,
				late: past
			};
		case 'failed':
			return {
				enabled: true,
				note: sentence(
					'Deploy terakhir gagal. Yang dikumpulkan tetap deployment terbaru, dan pengajar melihat statusnya.'
				),
				warn: true,
				late: past
			};
		case 'in_progress':
			return {
				enabled: true,
				note: sentence(
					'Deploy masih berjalan. Yang dicatat deployment ini dan waktu kamu menekan tombol.'
				),
				warn: false,
				late: past
			};
		case 'unchecked':
			return {
				enabled: true,
				note: sentence('Cek belum selesai. Hasilnya menyusul setelah dikumpulkan.'),
				warn: false,
				late: past
			};
		default:
			return { enabled: true, note: sentence(null), warn: past, late: past };
	}
}

// The check path rules of the API (App\Support\Learn\AssignmentCheckPath), so the field says what
// is wrong before sending. The API checks again; this only spares a round trip.
const CHECK_PATH_ALLOWED = /^[A-Za-z0-9\-._~!$&'()*+,;=:/%]+$/;
const CHECK_PATH_BAD_ESCAPE = /%(?![0-9A-Fa-f]{2})/;
// eslint-disable-next-line no-control-regex
const CHECK_PATH_FORBIDDEN_DECODED = /[\x00-\x20\x7F\\@?#%]/;

/** Decodes each `%XX` to one byte, as PHP's `rawurldecode` does, so the rules match byte for byte. */
function decodeBytes(path: string): string {
	return path.replace(/%([0-9A-Fa-f]{2})/g, (_match, hex: string) =>
		String.fromCharCode(parseInt(hex, 16))
	);
}

export function isValidCheckPath(path: string): boolean {
	if (path === '' || path.length > CHECK_PATH_MAX_LENGTH) return false;
	if (!path.startsWith('/') || path.includes('//')) return false;
	if (!CHECK_PATH_ALLOWED.test(path) || CHECK_PATH_BAD_ESCAPE.test(path)) return false;
	const decoded = decodeBytes(path);
	const slashes = (value: string) => value.split('/').length - 1;
	if (slashes(decoded) !== slashes(path) || CHECK_PATH_FORBIDDEN_DECODED.test(decoded))
		return false;
	return decoded.split('/').every((segment) => segment !== '.' && segment !== '..');
}

export const ASSIGNMENT_FORM_COPY = {
	titleMissing: 'Isi judul penugasan, misalnya Deploy halaman profil.',
	titleTooLong: `Judul paling panjang ${ASSIGNMENT_TITLE_MAX_LENGTH} karakter.`,
	titleInvalid: 'Judul tidak boleh berisi karakter kontrol atau tanda format tak terlihat.',
	descriptionTooLong: `Deskripsi paling panjang ${ASSIGNMENT_DESCRIPTION_MAX_LENGTH.toLocaleString('id-ID')} karakter.`,
	descriptionInvalid: 'Deskripsi tidak boleh berisi karakter kontrol selain tab dan baris baru.',
	checkPathHint: 'Contoh: /health. Tanpa domain dan tanpa ?.',
	/** The API's own sentence (AssignmentCheckPath), so both sides say the same. */
	checkPathInvalid:
		'Path cek harus diawali satu garis miring (/), paling panjang 200 karakter, tanpa domain, query string (?), fragmen (#), @, \\, spasi, atau segmen . dan .., juga dalam bentuk ter-encode.',
	dueMissing: 'Pilih tanggal dan jam tenggat.',
	duePast: 'Pilih tenggat setelah sekarang.',
	dueAfterEnd: 'Tenggat tidak boleh setelah kelas selesai.'
} as const;

export type AssignmentFormInput = {
	title: string;
	description: string;
	template: string;
	checkPath: string;
	/** `YYYY-MM-DDTHH:mm` from a datetime-local input, in the browser's time zone. */
	dueAt: string;
};

export type AssignmentFormErrors = Partial<
	Record<'title' | 'description' | 'template_repository' | 'check_path' | 'due_at', string>
>;

// Unicode Cc and Cf, plus the line and paragraph separators, as the API refuses them in a title.
const TITLE_FORBIDDEN = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
// The same in a description, except tab and line breaks.
const DESCRIPTION_FORBIDDEN = /(?![\t\n\r])[\p{Cc}\p{Cf}\u2028\u2029]/u;

/** `YYYY-MM-DDTHH:mm` in the browser's time zone, for a datetime-local input. */
export function dateTimeInputValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The datetime-local value as ISO 8601, read in the browser's time zone. */
export function localDateTimeToIso(value: string): string | null {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** The template field as `owner/repo`, or null when empty. Any form the project form takes works. */
export function templateRepository(value: string):
	| { ok: true; value: string | null }
	| {
			ok: false;
			message: string;
	  } {
	if (!value.trim()) return { ok: true, value: null };
	const parsed = normalizeGithubRepositoryUrl(value);
	return parsed.ok ? { ok: true, value: parsed.fullName } : { ok: false, message: parsed.message };
}

/** The API's rules for an assignment, checked before sending (docs/LEARN.md, "Body penugasan"). */
export function validateAssignmentForm(
	input: AssignmentFormInput,
	classroomEndsAt: string,
	now: Date = new Date()
): AssignmentFormErrors {
	const errors: AssignmentFormErrors = {};
	const title = input.title.trim();
	if (!title) errors.title = ASSIGNMENT_FORM_COPY.titleMissing;
	else if (title.length > ASSIGNMENT_TITLE_MAX_LENGTH)
		errors.title = ASSIGNMENT_FORM_COPY.titleTooLong;
	else if (TITLE_FORBIDDEN.test(title)) errors.title = ASSIGNMENT_FORM_COPY.titleInvalid;

	if (input.description.length > ASSIGNMENT_DESCRIPTION_MAX_LENGTH) {
		errors.description = ASSIGNMENT_FORM_COPY.descriptionTooLong;
	} else if (DESCRIPTION_FORBIDDEN.test(input.description)) {
		errors.description = ASSIGNMENT_FORM_COPY.descriptionInvalid;
	}

	const template = templateRepository(input.template);
	if (!template.ok) errors.template_repository = template.message;

	if (!isValidCheckPath(input.checkPath.trim() || CHECK_PATH_DEFAULT)) {
		errors.check_path = ASSIGNMENT_FORM_COPY.checkPathInvalid;
	}

	const due = localDateTimeToIso(input.dueAt);
	if (!due) errors.due_at = ASSIGNMENT_FORM_COPY.dueMissing;
	else if (new Date(due).getTime() <= now.getTime()) errors.due_at = ASSIGNMENT_FORM_COPY.duePast;
	else if (new Date(due).getTime() > new Date(classroomEndsAt).getTime()) {
		errors.due_at = ASSIGNMENT_FORM_COPY.dueAfterEnd;
	}
	return errors;
}

/** A field the API refused. Its own sentences are Indonesian except Laravel's generic ones. */
export function assignmentServerErrors(error: unknown): AssignmentFormErrors {
	if (!(error instanceof ApiError) || !error.isValidationError || error.code) return {};
	const errors: AssignmentFormErrors = {};
	const first = (field: string) => error.errors[field]?.[0];
	if (first('title')) errors.title = ASSIGNMENT_FORM_COPY.titleMissing;
	if (first('description')) errors.description = ASSIGNMENT_FORM_COPY.descriptionTooLong;
	if (first('template_repository')) errors.template_repository = first('template_repository');
	if (first('check_path')) errors.check_path = first('check_path');
	if (first('due_at')) errors.due_at = ASSIGNMENT_FORM_COPY.duePast;
	return errors;
}

export type AssignmentAction =
	'load' | 'save' | 'delete' | 'reorder' | 'check' | 'round' | 'link' | 'submit';

/** `47 detik`, `10 menit`. */
export function waitLabel(seconds: number): string {
	return seconds < 60 ? `${Math.max(1, seconds)} detik` : `${Math.ceil(seconds / 60)} menit`;
}

/**
 * One sentence for every refusal of an assignment request, read from `code` (docs/LEARN.md,
 * "Error"). `assignmentTitle` names the other assignment of ASSIGNMENT_PROJECT_TAKEN when known.
 */
export function assignmentErrorMessage(
	error: unknown,
	action: AssignmentAction,
	assignmentTitle: (id: string) => string | null = () => null
): string {
	if (error instanceof NetworkError)
		return 'Tidak dapat terhubung ke server. Periksa koneksimu, lalu coba lagi.';
	if (!(error instanceof ApiError)) return 'Terjadi kesalahan. Muat ulang halaman, lalu coba lagi.';
	switch (error.code) {
		case LEARN_ERROR_CODES.assignmentLimitReached: {
			const limit =
				parseClassroomRefusal('ASSIGNMENT_LIMIT_REACHED', error.details)?.limit ??
				MAX_ASSIGNMENTS_PER_CLASSROOM;
			return `Kelas ini sudah punya ${limit} penugasan, batas satu kelas. Hapus penugasan yang tidak dipakai dulu.`;
		}
		case LEARN_ERROR_CODES.assignmentProjectInvalid:
			return 'Proyek ini bukan di ruang kelasmu, atau sudah dihapus. Pilih proyek dari ruang kelas ini.';
		case LEARN_ERROR_CODES.assignmentProjectTaken: {
			const other = parseClassroomRefusal('ASSIGNMENT_PROJECT_TAKEN', error.details);
			const title = other ? assignmentTitle(other.assignment_id) : null;
			return `Proyek ini sudah ditautkan ke ${title ? `penugasan "${title}"` : 'penugasan lain'}. Satu proyek hanya untuk satu penugasan, jadi buat proyek baru untuk penugasan ini.`;
		}
		case LEARN_ERROR_CODES.assignmentProjectMissing:
			return 'Belum ada proyek yang tertaut, atau proyeknya sudah dihapus. Tautkan proyek dulu.';
		case LEARN_ERROR_CODES.assignmentNothingDeployed:
			return 'Proyek ini belum punya deployment. Deploy dulu, lalu kumpulkan.';
		case LEARN_ERROR_CODES.assignmentPastDue: {
			const details = parseClassroomRefusal('ASSIGNMENT_PAST_DUE', error.details);
			const when = details ? ` (${formatDueAt(details.due_at)})` : '';
			return `Tenggatnya${when} sudah lewat, dan pengajar tidak menerima pengumpulan terlambat. Pengumpulan sebelumnya tetap tersimpan.`;
		}
		case LEARN_ERROR_CODES.assignmentCheckRateLimited: {
			const wait = waitLabel(error.retryAfterSeconds ?? 60);
			return action === 'round'
				? `Cek semua peserta bisa dijalankan lagi dalam ${wait}. Satu putaran per 10 menit untuk satu kelas.`
				: `Proyek ini baru saja dicek. Coba lagi dalam ${wait}.`;
		}
		case LEARN_ERROR_CODES.archived:
			return action === 'link' || action === 'submit'
				? CLASS_ENDED_NOTE
				: 'Kelas ini sudah selesai, jadi penugasan tidak bisa ditambah, diubah, atau diurutkan lagi.';
	}
	if (error.isForbidden) {
		return action === 'check' || action === 'round' || action === 'load'
			? 'Hanya pengajar dan mentor kelas ini yang bisa melakukannya.'
			: 'Hanya pengajar kelas ini yang bisa melakukannya.';
	}
	if (error.status === 404) {
		return 'Penugasan ini sudah tidak ada. Mungkin baru saja dihapus, jadi muat ulang halaman.';
	}
	return getErrorMessage(error, 'Terjadi kesalahan. Muat ulang halaman, lalu coba lagi.');
}

export type StatusCountItem = {
	status: AssignmentStatus;
	label: string;
	count: number;
	tone: BadgeTone;
};

/**
 * The counts in the toolbar's order, all of them: a zero says something too. `moved` is the
 * exception: it only happens once a participant takes a project away, so it shows only then.
 */
export function statusCountItems(counts: AssignmentSummary['counts']): StatusCountItem[] {
	return ASSIGNMENT_STATUSES.filter((status) => status !== 'moved' || counts.moved > 0).map(
		(status) => ({
			status,
			label: ASSIGNMENT_STATUS_VIEWS[status].count,
			count: counts[status],
			tone: ASSIGNMENT_STATUS_VIEWS[status].tone
		})
	);
}

export type FailureFigure = { key: string; label: string; count: number; status: AssignmentStatus };

/** "Cek gagal" says what failed: the deploy worked, the check did not. */
export const CHECK_FAILED_FIGURE = 'Cek gagal, deploy berhasil';

/**
 * The failures as large numbers (feature-education §6): the most frequent build failure, named the
 * way the deployment page names it ("Deployment gagal saat build"), and next to it "Cek gagal" from
 * `counts.unhealthy`, which the API keeps out of `failure_categories`.
 */
export function failureFigures(summary: AssignmentSummary): FailureFigure[] {
	const figures: FailureFigure[] = [];
	const top = summary.failure_categories[0];
	if (top && top.count > 0) {
		figures.push({
			key: `category-${top.category}`,
			label: getFailureHeadline(top.category),
			count: top.count,
			status: 'failed'
		});
	}
	if (summary.counts.unhealthy > 0) {
		figures.push({
			key: 'unhealthy',
			label: CHECK_FAILED_FIGURE,
			count: summary.counts.unhealthy,
			status: 'unhealthy'
		});
	}
	return figures;
}

/** "4 dari 12 sehat · 5 dikumpulkan" for one row of the assignment list. */
export function summaryLine(summary: AssignmentSummary): string {
	const parts = [
		`${summary.counts.healthy} dari ${summary.participants_count} sehat`,
		`${summary.submitted_count} dikumpulkan`
	];
	if (summary.late_count > 0) parts.push(`${summary.late_count} terlambat`);
	return parts.join(' · ');
}

/** The other assignments in a new order, one place up or down; null at the edge. */
export function moveAssignment(ids: string[], id: string, offset: -1 | 1): string[] | null {
	const from = ids.indexOf(id);
	const to = from + offset;
	if (from < 0 || to < 0 || to >= ids.length) return null;
	const next = [...ids];
	[next[from], next[to]] = [next[to], next[from]];
	return next;
}

/** A participant's name for staff: the account's, or the NIM when the account is gone. */
export function participantDisplayName(row: {
	account: { name: string; username: string } | null;
	student_number: string | null;
}): string {
	return row.account?.name || row.account?.username || row.student_number || 'Peserta tanpa akun';
}
