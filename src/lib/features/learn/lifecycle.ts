import { ApiError, LEARN_ERROR_CODES, getErrorMessage } from '$lib/api/errors';
import type { AssignmentSnapshot, ClassroomSurvey } from '$lib/api/resources/classroom-pilot';
import type { Classroom } from '$lib/api/resources/classrooms';
import { parseClassroomRefusal } from '$lib/api/resources/classroom-refusals';
import type { SeatClassroom, Workspace } from '$lib/api/resources/workspaces';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { formatDate } from '$lib/utils/date';
import { waitLabel } from './assignments';
import { ARCHIVE_DAYS_MAX, ARCHIVE_DAYS_MIN, FORM_COPY, endOfDayIso } from './presentation';

/*
 * The end of a class (ADR-026 §8, sakala-api docs/LEARN.md "Akhir kelas"), the move to a personal
 * workspace, the deadline snapshots, and the teacher survey (§13). Participants read "Kelas
 * selesai"; teachers read "Arsip sampai <tanggal>" (design §8, naming in the UI).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Participants hear that their class ends this many days before (`ClassroomRules`
 * END_REMINDER_DAYS in sakala-api); the banner says it from the same day.
 */
export const END_NOTICE_DAYS = 7;

/** Below this many active participants a snapshot keeps no counts (`AssignmentSnapshot::MIN_PARTICIPANTS`). */
export const SNAPSHOT_MIN_PARTICIPANTS = 5;

/** Most characters of a survey suggestion, as the API accepts it. */
export const SURVEY_SUGGESTION_MAX = 2000;

// ---------------------------------------------------------------------------------------------
// The participant's side: the banner of a class seat

export type SeatNoticeKind = 'removed' | 'ended' | 'ending';

export type SeatNotice = {
	kind: SeatNoticeKind;
	tone: 'warning' | 'info';
	title: string;
	/** One sentence: what happens to the seat and when. */
	body: string;
	/** When the seat and its projects go; null while it is not set yet. */
	deletesAt: string | null;
};

export const MOVE_COPY = {
	action: 'Pindahkan ke workspace pribadi',
	short: 'Pindahkan',
	busy: 'Memindahkan...',
	howTopic: 'cara memindahkan proyek',
	howLabel: 'Cara memindahkan proyek',
	how: 'Buka proyek yang ingin disimpan, lalu pilih "Pindahkan ke workspace pribadi". Proyek, deployment, variabel, domain, serta database, bucket, dan Valkey yang terpasang ikut pindah, dan alamatnya tetap sama.',
	/** On the project's danger page, while the class still runs. */
	settingsBody: 'Simpan proyek ini di workspace pribadimu. Alamat dan deployment-nya tetap.',
	done: (name: string) => `${name} sekarang ada di workspace pribadimu.`
} as const;

/**
 * What the seat's owner must know now, from `WorkspaceResource.classroom`: taken out of the class,
 * the class ended, or it ends within a week. Null while nothing is coming.
 */
export function deriveSeatNotice(
	classroom: Pick<SeatClassroom, 'status' | 'ends_at' | 'seat_status' | 'seat_deletes_at'> | null,
	now: number = Date.now()
): SeatNotice | null {
	if (!classroom) return null;
	const deletesAt = classroom.seat_deletes_at;
	const when = deletesAt
		? `Ruang ini dan proyeknya dihapus ${formatDate(deletesAt)}.`
		: 'Ruang ini dan proyeknya akan dihapus.';
	const keep = 'Pindahkan proyek yang ingin kamu simpan ke workspace pribadi sebelum itu.';
	if (classroom.seat_status === 'removed') {
		return {
			kind: 'removed',
			tone: 'warning',
			title: 'Kamu dikeluarkan dari kelas ini',
			body: `Deploy di ruang ini ditutup. ${when} ${keep}`,
			deletesAt
		};
	}
	const endsAt = Date.parse(classroom.ends_at);
	if (classroom.status !== 'active' || endsAt <= now) {
		return {
			kind: 'ended',
			tone: 'warning',
			title: 'Kelas selesai',
			body: `Deploy di ruang ini ditutup. ${when} ${keep}`,
			deletesAt
		};
	}
	if (endsAt - now <= END_NOTICE_DAYS * DAY_MS) {
		return {
			kind: 'ending',
			tone: 'info',
			title: `Kelas selesai ${formatDate(classroom.ends_at)}`,
			body: 'Setelah itu deploy di ruang ini ditutup, dan ruangnya dihapus beberapa minggu kemudian. Pindahkan proyek yang ingin kamu simpan ke workspace pribadi.',
			deletesAt: null
		};
	}
	return null;
}

/**
 * Why a deployment in this class seat would be refused, or null while the seat takes deploys. The
 * API refuses Redeploy and rollback with `CLASSROOM_ARCHIVED` once the class ended and with
 * `CLASSROOM_PARTICIPANT_REMOVED` once the participant was taken out (`ClassSeatGate`), the same
 * two states the seat's notice calls closed. Waking and restarting stay open.
 */
export function seatDeployClosedReason(
	classroom: Pick<SeatClassroom, 'status' | 'ends_at' | 'seat_status' | 'seat_deletes_at'> | null,
	now: number = Date.now()
): string | null {
	const kind = deriveSeatNotice(classroom, now)?.kind;
	if (kind === 'ended') return 'Kelas sudah selesai, jadi deploy di ruang ini ditutup.';
	if (kind === 'removed')
		return 'Kamu dikeluarkan dari kelas ini, jadi deploy di ruang ini ditutup.';
	return null;
}

/**
 * The same for a project, from the caller's own workspace list. Only the seat's owner gets a
 * reason: staff read the seat as viewers and see no deploy controls, and a site admin, who does not
 * hold it, meets the API's refusal instead.
 */
export function projectSeatDeployClosedReason(
	projectWorkspace: { id: string; type: string } | null | undefined,
	workspaces: readonly Pick<Workspace, 'id' | 'type' | 'role' | 'classroom'>[],
	now: number = Date.now()
): string | null {
	if (projectWorkspace?.type !== 'class_seat') return null;
	const seat = workspaces.find((item) => item.id === projectWorkspace.id);
	if (!seat || !canMoveToPersonal(seat)) return null;
	return seatDeployClosedReason(seat.classroom ?? null, now);
}

/** Only the participant who owns the seat moves its projects, and only out of a class seat. */
export function canMoveToPersonal(
	workspace: { type: string; role: string } | null | undefined
): boolean {
	return workspace?.type === 'class_seat' && workspace.role === 'owner';
}

/** The limits the move checks (docs/LEARN.md, "Pindah ke workspace pribadi"). */
export const MOVE_RESOURCE_LABELS: Record<string, string> = {
	projects: 'Proyek',
	active_containers: 'Aplikasi berjalan',
	worker_containers: 'Container worker',
	schedules: 'Jadwal',
	custom_domains: 'Custom domain',
	databases: 'Database',
	database_storage_mb: 'Penyimpanan database (MB)',
	buckets: 'Bucket',
	bucket_storage_mb: 'Penyimpanan bucket (MB)',
	valkeys: 'Valkey',
	valkey_memory_mb: 'Memori Valkey (MB)'
};

export type MoveRefusal = {
	message: string;
	/** For a quota refusal: one line per limit that does not fit. */
	items: { key: string; label: string; detail: string }[];
};

const RESOURCE_NAMES: Record<string, string> = {
	database: 'Database',
	bucket: 'Bucket',
	valkey: 'Valkey'
};

/** The same, inside a sentence. */
const RESOURCE_NOUNS: Record<string, string> = {
	database: 'database',
	bucket: 'bucket',
	valkey: 'Valkey'
};

/** What a refused move means, with every limit that does not fit. Nothing moved in any case. */
export function moveRefusal(error: unknown): MoveRefusal {
	if (error instanceof ApiError) {
		if (error.code === LEARN_ERROR_CODES.moveQuotaExceeded) {
			const details = parseClassroomRefusal('PROJECT_MOVE_QUOTA_EXCEEDED', error.details);
			if (details) {
				return {
					message:
						'Workspace pribadimu tidak muat untuk proyek ini, jadi belum ada yang dipindahkan. Kosongkan tempat di workspace pribadi, misalnya dengan menghapus proyek yang tidak dipakai, lalu coba lagi.',
					items: details.resources.map((item) => ({
						key: item.resource,
						label: MOVE_RESOURCE_LABELS[item.resource] ?? item.resource,
						detail: `terpakai ${item.in_use} dari ${item.limit}, butuh ${item.needed}`
					}))
				};
			}
		}
		if (error.code === LEARN_ERROR_CODES.moveBlocked) {
			const details = parseClassroomRefusal('PROJECT_MOVE_BLOCKED', error.details);
			const what = details?.resource_type
				? `${RESOURCE_NAMES[details.resource_type] ?? details.resource_type}${details.resource_name ? ` ${details.resource_name}` : ''}`
				: null;
			switch (details?.reason) {
				case 'deployment_in_progress':
					return {
						message: 'Proyek ini sedang di-deploy. Pindahkan setelah deployment-nya selesai.',
						items: []
					};
				case 'resource_shared':
					return {
						message: `${what ?? 'Resource yang terpasang'} juga dipakai proyek lain di ruang ini, jadi tidak bisa ikut pindah. Lepaskan dari proyek lain itu dulu.`,
						items: []
					};
				case 'name_taken':
					return {
						message: details.resource_name
							? `Workspace pribadimu sudah punya ${RESOURCE_NOUNS[details.resource_type ?? ''] ?? 'resource'} bernama ${details.resource_name}. Ganti salah satu namanya dulu.`
							: 'Workspace pribadimu sudah punya resource dengan nama yang sama. Ganti salah satu namanya dulu.',
						items: []
					};
			}
		}
		if (error.isForbidden) {
			return {
				message: 'Hanya pemilik ruang kelas yang bisa memindahkan proyeknya.',
				items: []
			};
		}
	}
	return {
		message: getErrorMessage(error, 'Proyek belum dipindahkan. Coba lagi.'),
		items: []
	};
}

// ---------------------------------------------------------------------------------------------
// Deploying, waking, and creating in a class seat

/**
 * The sentence for a deploy, wake, or new project refused by the class (slices A4 and A5), or null
 * for anything else. The API's own words name the class's numbers too; these say what to do.
 */
export function classSeatRefusalMessage(error: unknown): string | null {
	if (!(error instanceof ApiError)) return null;
	switch (error.code) {
		case LEARN_ERROR_CODES.containerLimit: {
			const details = parseClassroomRefusal('CLASSROOM_CONTAINER_LIMIT', error.details);
			const usage = details ? ` (${details.in_use} dari ${details.limit})` : '';
			return `Kelas ini sedang menjalankan aplikasi sebanyak batasnya${usage}. Aplikasi peserta yang tidak dibuka tidur sendiri, jadi coba lagi beberapa menit lagi.`;
		}
		case LEARN_ERROR_CODES.buildLimit: {
			const details = parseClassroomRefusal('CLASSROOM_BUILD_LIMIT', error.details);
			const usage = details ? ` (${details.limit} build per jam)` : '';
			const wait = error.retryAfterSeconds
				? `dalam ${waitLabel(error.retryAfterSeconds)}`
				: 'sebentar lagi';
			return `Kelas ini sudah memakai semua jatah build-nya${usage}. Coba deploy lagi ${wait}.`;
		}
		case LEARN_ERROR_CODES.archived:
			return 'Kelas ini sudah selesai, jadi ruang kelasnya tidak menerima deploy atau proyek baru. Pindahkan proyek ke workspace pribadi untuk men-deploy lagi.';
		case LEARN_ERROR_CODES.participantRemoved:
			return 'Kamu sudah dikeluarkan dari kelas ini, jadi ruang kelasnya tidak menerima deploy atau proyek baru. Pindahkan proyek ke workspace pribadi untuk men-deploy lagi.';
		case LEARN_ERROR_CODES.projectMoved:
			return 'Proyek ini baru saja dipindahkan ke workspace lain. Coba lagi.';
	}
	return null;
}

// ---------------------------------------------------------------------------------------------
// The teacher's side: the state of a class

export type ClassroomStage = 'active' | 'ending' | 'archived' | 'purged';

/**
 * Where the class is: running, past its end but not archived yet (the sweep runs hourly),
 * archived until `purge_at`, or purged.
 */
export function classroomStage(
	classroom: Pick<Classroom, 'status' | 'ends_at'>,
	now: number = Date.now()
): ClassroomStage {
	if (classroom.status === 'purged') return 'purged';
	if (classroom.status === 'archived') return 'archived';
	return Date.parse(classroom.ends_at) <= now ? 'ending' : 'active';
}

export type StageBadge = { key: string; label: string; tone: BadgeTone };

/**
 * The class's badges for staff: "Aktif", "Arsip sampai <tanggal>", "Data dihapus", and "Diakhiri
 * admin" next to it (design §8 and the A6 review).
 */
export function classroomStageBadges(
	classroom: Pick<Classroom, 'status' | 'ends_at' | 'purge_at' | 'ended_by_admin_at'>,
	now: number = Date.now()
): StageBadge[] {
	const badges: StageBadge[] = [];
	switch (classroomStage(classroom, now)) {
		case 'active':
			badges.push({ key: 'stage', label: 'Aktif', tone: 'success' });
			break;
		case 'ending':
			badges.push({ key: 'stage', label: 'Kelas selesai', tone: 'neutral' });
			break;
		case 'archived':
			badges.push({
				key: 'stage',
				label: classroom.purge_at ? `Arsip sampai ${formatDate(classroom.purge_at)}` : 'Arsip',
				tone: 'neutral'
			});
			break;
		case 'purged':
			badges.push({ key: 'stage', label: 'Data peserta dihapus', tone: 'muted' });
			break;
	}
	if (classroom.ended_by_admin_at) {
		badges.push({ key: 'admin', label: 'Diakhiri admin', tone: 'warning' });
	}
	return badges;
}

export type ScheduleState = {
	/** The end date may change: extend, or open an ended class again. */
	endDate: { editable: boolean; reason: string | null };
	archiveDays: { editable: boolean; reason: string | null };
	/** "Akhiri kelas sekarang" is offered. */
	canEnd: boolean;
	/** Nothing about the class changes any more. */
	readOnly: boolean;
};

export const SCHEDULE_COPY = {
	title: 'Jadwal kelas',
	ends: 'Selesai',
	archive: 'Masa arsip',
	purge: 'Data peserta dihapus',
	purged: 'Data peserta sudah dihapus',
	reopenHint: 'Tanggal baru membuka kelas lagi sampai tanggal itu.',
	endedByAdmin:
		'Kelas ini diakhiri admin Sakala, jadi tanggal selesainya tidak bisa diubah. Hubungi admin bila kelas perlu dibuka lagi.',
	purgeStarted:
		'Data peserta kelas ini sedang dihapus sesuai masa arsipnya, jadi tanggal selesai dan masa arsip tidak bisa diubah lagi.',
	purgedNote: 'Data peserta kelas ini sudah dihapus. Kelasnya hanya bisa dibaca atau dihapus.',
	mentor: 'Hanya pengajar yang mengubah jadwal kelas.'
} as const;

/** What a teacher may still change, from the class alone (the API checks the same rules). */
export function scheduleState(
	classroom: Pick<Classroom, 'status' | 'ends_at' | 'purge_at' | 'ended_by_admin_at' | 'role'>,
	now: number = Date.now()
): ScheduleState {
	const stage = classroomStage(classroom, now);
	const teacher = classroom.role === 'teacher';
	if (stage === 'purged') {
		return {
			endDate: { editable: false, reason: SCHEDULE_COPY.purgedNote },
			archiveDays: { editable: false, reason: SCHEDULE_COPY.purgedNote },
			canEnd: false,
			readOnly: true
		};
	}
	const purgeStarted =
		stage === 'archived' && classroom.purge_at !== null && Date.parse(classroom.purge_at) <= now;
	const endReason = !teacher
		? SCHEDULE_COPY.mentor
		: classroom.ended_by_admin_at
			? SCHEDULE_COPY.endedByAdmin
			: purgeStarted
				? SCHEDULE_COPY.purgeStarted
				: null;
	const archiveReason = !teacher
		? SCHEDULE_COPY.mentor
		: purgeStarted
			? SCHEDULE_COPY.purgeStarted
			: null;
	return {
		endDate: { editable: endReason === null, reason: teacher ? endReason : null },
		archiveDays: { editable: archiveReason === null, reason: teacher ? archiveReason : null },
		canEnd: teacher && stage === 'active',
		readOnly: !teacher
	};
}

/** When the participants' data would go if the class ended now. */
export function purgeDateIfEndedNow(
	classroom: Pick<Classroom, 'archive_days'>,
	now: number = Date.now()
): string {
	return new Date(now + classroom.archive_days * DAY_MS).toISOString();
}

export const END_COPY = {
	title: 'Akhiri kelas sekarang',
	body: 'Proyek peserta ditidurkan dan deploy ditutup.',
	action: 'Akhiri kelas',
	busy: 'Mengakhiri...',
	done: (name: string) => `${name} sudah selesai.`,
	consequences: (purgeAt: string) => [
		'Peserta diberi tahu lewat email dan notifikasi.',
		'Proyek peserta ditidurkan, dan deploy serta proyek baru di ruang kelas ditolak.',
		'Tautan kelas dan undangan berhenti berlaku.',
		`Data peserta dihapus ${formatDate(purgeAt)}. Sampai itu, peserta bisa memindahkan proyeknya ke workspace pribadi.`
	],
	reopen: 'Kelas bisa dibuka lagi dengan mengubah tanggal selesai sebelum datanya dihapus.'
} as const;

/** A new end date picked in the schedule editor; the same rules as creating a class. */
export function validateNewEndDate(value: string, now: Date = new Date()): string | null {
	const endsAt = endOfDayIso(value);
	if (!endsAt) return FORM_COPY.endsMissing;
	const time = new Date(endsAt).getTime();
	if (time <= now.getTime()) return FORM_COPY.endsPast;
	if (time >= now.getTime() + 366 * DAY_MS) return FORM_COPY.endsTooFar;
	return null;
}

export function validateArchiveDays(value: number | null): string | null {
	if (
		value === null ||
		!Number.isInteger(value) ||
		value < ARCHIVE_DAYS_MIN ||
		value > ARCHIVE_DAYS_MAX
	) {
		return FORM_COPY.archiveRange;
	}
	return null;
}

/**
 * On an archived class, a new `archive_days` must keep `purge_at` (`ends_at` + days) in the
 * future, or the purge would run without a reminder (422 `errors.archive_days`).
 */
export function archiveDaysTooShort(
	classroom: Pick<Classroom, 'status' | 'ends_at'>,
	days: number,
	now: number = Date.now()
): boolean {
	if (classroomStage(classroom, now) === 'active') return false;
	return Date.parse(classroom.ends_at) + days * DAY_MS <= now;
}

export const ARCHIVE_TOO_SHORT =
	'Masa arsip sependek itu sudah lewat untuk kelas ini. Pilih masa arsip yang lebih panjang.';

/** One sentence for a refused change of the class's dates or ending it. */
export function scheduleErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError) {
		switch (error.code) {
			case LEARN_ERROR_CODES.endedByAdmin:
				return SCHEDULE_COPY.endedByAdmin;
			case LEARN_ERROR_CODES.purgeStarted:
				return SCHEDULE_COPY.purgeStarted;
			case LEARN_ERROR_CODES.purged:
				return SCHEDULE_COPY.purgedNote;
			case LEARN_ERROR_CODES.archived:
				return 'Kelas ini sudah selesai.';
		}
		if (error.isValidationError) {
			if (error.errors.archive_days?.length) return ARCHIVE_TOO_SHORT;
			if (error.errors.ends_at?.length) return FORM_COPY.endsPast;
		}
		if (error.isForbidden) return 'Hanya pengajar kelas ini yang bisa melakukannya.';
	}
	return getErrorMessage(error, fallback);
}

// ---------------------------------------------------------------------------------------------
// Removing a participant

export const REMOVE_COPY = {
	action: 'Keluarkan',
	busy: 'Mengeluarkan...',
	title: (name: string) => `Keluarkan ${name}?`,
	consequences: [
		'Proyeknya ditidurkan, dan deploy serta proyek baru di ruangnya ditolak.',
		'Ia diberi tahu, dan bisa memindahkan proyeknya ke workspace pribadi selama 14 hari sebelum ruangnya dihapus.',
		'Ia tidak bisa bergabung lagi lewat tautan kelas. Untuk memasukkannya lagi, kirim undangan baru lewat CSV.'
	],
	done: (name: string) => `${name} dikeluarkan dari kelas.`,
	failed: 'Peserta belum dikeluarkan. Coba lagi.',
	gone: 'Peserta ini sudah tidak aktif di kelas. Muat ulang daftar.'
} as const;

export function removeErrorMessage(error: unknown): string {
	if (error instanceof ApiError) {
		if (error.status === 404) return REMOVE_COPY.gone;
		if (error.isRateLimited) {
			return getErrorMessage(error, 'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.');
		}
		if (error.isForbidden) return 'Hanya pengajar kelas ini yang bisa mengeluarkan peserta.';
	}
	return getErrorMessage(error, REMOVE_COPY.failed);
}

// ---------------------------------------------------------------------------------------------
// Deadline snapshots

/** The snapshot of this assignment at its current deadline, if the sweep took one. */
export function snapshotFor(
	snapshots: readonly AssignmentSnapshot[],
	assignment: { id: string; due_at: string }
): AssignmentSnapshot | null {
	const due = Date.parse(assignment.due_at);
	return (
		snapshots.find(
			(snapshot) => snapshot.assignment_id === assignment.id && Date.parse(snapshot.due_at) === due
		) ?? null
	);
}

export const SNAPSHOT_COPY = {
	suppressed: `Saat tenggat kelas ini kurang dari ${SNAPSHOT_MIN_PARTICIPANTS} peserta, jadi rinciannya disembunyikan supaya tidak menunjuk orang.`,
	suppressedShort: 'Kelas terlalu kecil untuk ringkasan'
} as const;

/** "Saat tenggat: 18 dari 24 sehat", or why there are no counts. */
export function snapshotSentence(snapshot: AssignmentSnapshot): string {
	if (snapshot.suppressed || !snapshot.counts) return SNAPSHOT_COPY.suppressed;
	return `Saat tenggat: ${snapshot.counts.healthy} dari ${snapshot.participants_count} sehat`;
}

/** The pilot metric: healthy apps at the deadline, as a whole percentage; null without counts. */
export function healthyPercent(snapshot: {
	counts: { healthy: number } | null;
	participants_count: number;
}): number | null {
	if (!snapshot.counts || snapshot.participants_count === 0) return null;
	return Math.round((snapshot.counts.healthy / snapshot.participants_count) * 100);
}

// ---------------------------------------------------------------------------------------------
// The teacher survey (§13)

export const SURVEY_REUSE_OPTIONS = [
	{ value: 'yes', label: 'Ya' },
	{ value: 'maybe', label: 'Mungkin' },
	{ value: 'no', label: 'Tidak' }
] as const;

export const SURVEY_TREND_OPTIONS = [
	{ value: 'fewer', label: 'Lebih sedikit' },
	{ value: 'same', label: 'Sama' },
	{ value: 'more', label: 'Lebih banyak' }
] as const;

export const SURVEY_COPY = {
	title: 'Survei pengajar',
	description: 'Tiga pertanyaan singkat tentang kelas ini.',
	reuse: 'Mau memakai Sakala Learn lagi semester depan?',
	trend: 'Pertanyaan teknis dari peserta, dibanding kelas sebelumnya?',
	suggestion: 'Saran',
	suggestionHint: `Opsional, paling banyak ${SURVEY_SUGGESTION_MAX.toLocaleString('id-ID')} karakter.`,
	send: 'Kirim jawaban',
	update: 'Simpan jawaban',
	busy: 'Menyimpan...',
	sent: 'Terima kasih. Jawabanmu tersimpan.',
	answeredOn: (date: string) => `Dijawab ${formatDate(date)}. Kamu masih bisa mengubahnya.`,
	pickReuse: 'Pilih salah satu jawaban.',
	pickTrend: 'Pilih salah satu jawaban.',
	tooLong: `Saran paling banyak ${SURVEY_SUGGESTION_MAX.toLocaleString('id-ID')} karakter.`,
	notEligible: 'Survei ini untuk pengajar yang mengajar kelas sebelum kelas selesai.',
	notOpen: (date: string) => `Survei dibuka setelah kelas selesai, ${formatDate(date)}.`
} as const;

/** The survey is offered only once the class ended, and only to a teacher who taught it. */
export function surveyOffered(survey: Pick<ClassroomSurvey, 'is_open' | 'eligible'> | undefined) {
	return Boolean(survey?.is_open && survey.eligible);
}

export type SurveyErrors = { reuse?: string; technical_questions?: string; suggestion?: string };

export function validateSurvey(input: {
	reuse: string;
	technical_questions: string;
	suggestion: string;
}): SurveyErrors {
	const errors: SurveyErrors = {};
	if (!SURVEY_REUSE_OPTIONS.some((option) => option.value === input.reuse)) {
		errors.reuse = SURVEY_COPY.pickReuse;
	}
	if (!SURVEY_TREND_OPTIONS.some((option) => option.value === input.technical_questions)) {
		errors.technical_questions = SURVEY_COPY.pickTrend;
	}
	if (input.suggestion.trim().length > SURVEY_SUGGESTION_MAX)
		errors.suggestion = SURVEY_COPY.tooLong;
	return errors;
}

export function surveyErrorMessage(error: unknown): string {
	if (error instanceof ApiError) {
		if (error.code === LEARN_ERROR_CODES.surveyNotOpen) {
			const details = parseClassroomRefusal('CLASSROOM_SURVEY_NOT_OPEN', error.details);
			return details
				? SURVEY_COPY.notOpen(details.opens_at)
				: 'Survei dibuka setelah kelas selesai.';
		}
		if (error.code === LEARN_ERROR_CODES.surveyNotEligible) return SURVEY_COPY.notEligible;
		if (error.isForbidden) return 'Hanya pengajar kelas ini yang mengisi survei.';
	}
	return getErrorMessage(error, 'Jawaban belum tersimpan. Coba lagi.');
}

/** Labels of an answer, for the admin's list of answers. */
export function surveyAnswerLabel(kind: 'reuse' | 'trend', value: string): string {
	const options = kind === 'reuse' ? SURVEY_REUSE_OPTIONS : SURVEY_TREND_OPTIONS;
	return options.find((option) => option.value === value)?.label ?? value;
}
