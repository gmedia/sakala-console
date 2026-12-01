import { ApiError, LEARN_ERROR_CODES, NetworkError, getErrorMessage } from '$lib/api/errors';
import type { Classroom } from '$lib/api/resources/classrooms';
import { parseClassroomRefusal } from '$lib/api/resources/classroom-refusals';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { Workspace } from '$lib/api/resources/workspaces';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import type { PanelStep } from '$lib/components/panel/panel';

/*
 * Sakala Learn, first slice (ADR-026). Names follow maintainer decision 15 of the design review:
 * the menu is "Kelas", "ruang peserta" only appears in help text, and a finished class is
 * "Kelas selesai".
 */

/** Limits of the API (StoreClassroomRequest, JoinClassroomRequest in sakala-api). */
export const CLASSROOM_NAME_MAX_LENGTH = 120;
export const ARCHIVE_DAYS_MIN = 7;
export const ARCHIVE_DAYS_MAX = 90;
export const ARCHIVE_DAYS_DEFAULT = 30;
/** `ends_at` must come before this many days from now. */
export const ENDS_AT_MAX_DAYS = 366;
export const STUDENT_NUMBER_MAX_LENGTH = 32;
/** Letters, digits, dots, and hyphens, as the API accepts them. */
const STUDENT_NUMBER_PATTERN = /^[A-Za-z0-9.-]+$/;
/** A link this close to its expiry is worth replacing before it is shared again. */
export const JOIN_LINK_RENEW_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export const LEARN_COPY = {
	nav: 'Kelas',
	seatBadge: 'Kelas',
	seatType: 'Ruang kelas',
	create: 'Buat kelas',
	disabledTitle: 'Kelas belum tersedia',
	disabledBody: 'Server ini belum menyalakan fitur Kelas.',
	closedTitle: 'Workspace ini belum dibuka untuk kelas',
	closedBody:
		'Kelas dibuka per workspace tim oleh admin Sakala. Minta admin memasang batas kelas di workspace ini.',
	emptyTitle: 'Belum ada kelas',
	emptyBody:
		'Buat kelas, lalu bagikan tautannya. Setiap peserta yang bergabung mendapat ruang sendiri untuk men-deploy proyeknya, dan pengajar bisa melihat proyek, deployment, dan log-nya.',
	notStaff: 'Hanya pengajar dan mentor yang membuka isi kelas.',
	seatsTitle: 'Ruang peserta',
	seatsIntro: 'Kamu melihatnya sebagai pengamat: proyek, deployment, dan log, tanpa nilai secret.',
	openSeat: 'Buka',
	/** What staff can see in a class seat, said once where it matters (feature-education §10). */
	staffSeesTopic: 'data yang dilihat pengajar',
	staffSees:
		'Pengajar dan mentor kelas melihat namamu, NIM (kalau diisi), proyek dan alamatnya di ruang kelas ini, deployment, dan log. Mereka tidak melihat nilai secret, credential database, atau workspace pribadimu.',
	seatManaged:
		'Ruang ini milik kelas: anggotanya diatur kelas, jadi tidak bisa diganti nama, dihapus, atau ditinggalkan.'
} as const;

/** Whether the server offers Learn at all; off, every class endpoint answers 404. */
export function learnEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.learn?.enabled === true;
}

/**
 * The Kelas menu: only for a team opened for classes, or one that still holds one, and never while
 * the server's flag is off (progressive disclosure, like Bucket and Valkey).
 */
export function classroomsInUse(
	limits: PilotLimits | undefined,
	workspace: Pick<Workspace, 'type'> | null | undefined
): boolean {
	if (!learnEnabled(limits) || workspace?.type !== 'team') return false;
	const learn = limits?.learn;
	return Boolean(learn && (learn.max_classrooms > 0 || learn.current_classrooms_count > 0));
}

export type ClassroomQuota = { max: number; current: number; reached: boolean };

export function classroomQuota(limits: PilotLimits | undefined): ClassroomQuota | null {
	const learn = limits?.learn;
	if (!learn) return null;
	return {
		max: learn.max_classrooms,
		current: learn.current_classrooms_count,
		reached: learn.current_classrooms_count >= learn.max_classrooms
	};
}

export function quotaLabel(quota: ClassroomQuota): string {
	return `Kelas ${quota.current} dari ${quota.max}`;
}

/** Owners and members of the host create classes; the API refuses viewers. */
export function canCreateClassroom(role: Workspace['role'] | null | undefined): boolean {
	return role === 'owner' || role === 'member';
}

export type ClassroomPhase = 'active' | 'ended' | 'archived' | 'other';

/**
 * The status the API stores stays `active` until the end-of-class sweep exists, but joining and new
 * links are refused once `ends_at` passed, so the Console calls that class finished.
 */
export function classroomPhase(
	classroom: Pick<Classroom, 'status' | 'ends_at'>,
	now: number = Date.now()
): ClassroomPhase {
	if (classroom.status === 'archived') return 'archived';
	if (classroom.status !== 'active') return 'other';
	return new Date(classroom.ends_at).getTime() <= now ? 'ended' : 'active';
}

export const PHASE_BADGES: Record<ClassroomPhase, { label: string; tone: BadgeTone }> = {
	active: { label: 'Aktif', tone: 'success' },
	ended: { label: 'Kelas selesai', tone: 'neutral' },
	archived: { label: 'Arsip', tone: 'neutral' },
	other: { label: 'Tidak aktif', tone: 'muted' }
};

export function participantsLabel(
	classroom: Pick<Classroom, 'participants_count' | 'max_participants'>
): string {
	return `Peserta ${classroom.participants_count} dari ${classroom.max_participants}`;
}

/** Live invitations hold a place each, so they count too (docs/LEARN.md). */
export function isClassroomFull(
	classroom: Pick<Classroom, 'participants_count' | 'invitations_count' | 'max_participants'>
): boolean {
	return classroom.participants_count + classroom.invitations_count >= classroom.max_participants;
}

/** Only teachers manage a class: its link and deleting it. Mentors read. */
export function isTeacher(classroom: Pick<Classroom, 'role'> | null | undefined): boolean {
	return classroom?.role === 'teacher';
}

export function isStaff(classroom: Pick<Classroom, 'role'> | null | undefined): boolean {
	return classroom?.role === 'teacher' || classroom?.role === 'mentor';
}

export const ROLE_LABELS: Record<string, string> = { teacher: 'Pengajar', mentor: 'Mentor' };

/** The Console page a class link opens. The API documents this path (docs/LEARN.md). */
export function joinPath(token: string): string {
	return `/kelas/gabung/${encodeURIComponent(token)}`;
}

export function joinUrl(token: string, origin: string): string {
	return `${origin.replace(/\/+$/, '')}${joinPath(token)}`;
}

/** Days until a date, rounded up, never below zero. */
export function daysUntil(date: string, now: number = Date.now()): number {
	return Math.max(0, Math.ceil((new Date(date).getTime() - now) / DAY_MS));
}

/** Where the class page's steps lead: the class link card and the CSV import. */
export type ClassroomStepLinks = { joinLink: string; importRoster: string };

/**
 * "Berikutnya" on a class page: at most three steps that apply now, for its teachers only. They
 * vanish once done, so they carry no ×.
 */
export function deriveClassroomSteps(
	classroom: Pick<
		Classroom,
		| 'role'
		| 'status'
		| 'ends_at'
		| 'join_link_expires_at'
		| 'participants_count'
		| 'invitations_count'
	>,
	links: ClassroomStepLinks,
	now: number = Date.now()
): PanelStep[] {
	if (!isTeacher(classroom) || classroomPhase(classroom, now) !== 'active') return [];
	const empty = classroom.participants_count + classroom.invitations_count === 0;
	const invite: PanelStep[] = empty
		? [{ id: 'import-roster', label: 'Unggah CSV peserta', href: links.importRoster }]
		: [];
	if (!classroom.join_link_expires_at) {
		return [{ id: 'create-link', label: 'Buat tautan kelas', href: links.joinLink }, ...invite];
	}
	if (daysUntil(classroom.join_link_expires_at, now) <= JOIN_LINK_RENEW_DAYS) {
		return [{ id: 'renew-link', label: 'Ganti tautan kelas', href: links.joinLink }, ...invite];
	}
	if (empty) {
		return [{ id: 'share-link', label: 'Bagikan tautan kelas', href: links.joinLink }, ...invite];
	}
	return [];
}

/** `YYYY-MM-DD` in the browser's time zone, for a date input. */
export function dateInputValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The last second of the chosen day in the browser's time zone, as the API reads ISO 8601. */
export function endOfDayIso(value: string): string | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const date = new Date(`${value}T23:59:59`);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type ClassroomFormErrors = { name?: string; ends_at?: string; archive_days?: string };

export const FORM_COPY = {
	nameMissing: 'Isi nama kelas, misalnya Pemrograman Web A.',
	nameTooLong: `Nama kelas paling panjang ${CLASSROOM_NAME_MAX_LENGTH} karakter.`,
	endsMissing: 'Pilih tanggal kelas selesai.',
	endsPast: 'Pilih tanggal setelah hari ini.',
	endsTooFar: 'Tanggal selesai paling lambat satu tahun dari sekarang.',
	archiveRange: `Isi masa arsip antara ${ARCHIVE_DAYS_MIN} dan ${ARCHIVE_DAYS_MAX} hari.`
} as const;

/**
 * The rules the API applies to a new class, checked before sending so the message names the field
 * in Indonesian (the API's own messages say "ends at" and "archive days").
 */
export function validateClassroomForm(
	input: { name: string; endsOn: string; archiveDays: number | null },
	now: Date = new Date()
): ClassroomFormErrors {
	const errors: ClassroomFormErrors = {};
	const name = input.name.trim();
	if (!name) errors.name = FORM_COPY.nameMissing;
	else if (name.length > CLASSROOM_NAME_MAX_LENGTH) errors.name = FORM_COPY.nameTooLong;

	const endsAt = endOfDayIso(input.endsOn);
	if (!endsAt) errors.ends_at = FORM_COPY.endsMissing;
	else if (new Date(endsAt).getTime() <= now.getTime()) errors.ends_at = FORM_COPY.endsPast;
	else if (new Date(endsAt).getTime() >= now.getTime() + ENDS_AT_MAX_DAYS * DAY_MS) {
		errors.ends_at = FORM_COPY.endsTooFar;
	}

	const days = input.archiveDays;
	if (
		days === null ||
		!Number.isInteger(days) ||
		days < ARCHIVE_DAYS_MIN ||
		days > ARCHIVE_DAYS_MAX
	) {
		errors.archive_days = FORM_COPY.archiveRange;
	}
	return errors;
}

/** A field the API refused, in the Console's words where the API's are not readable. */
export function serverFieldErrors(error: unknown): ClassroomFormErrors {
	if (!(error instanceof ApiError) || !error.isValidationError) return {};
	const errors: ClassroomFormErrors = {};
	if (error.errors.name?.length) errors.name = error.errors.name[0];
	if (error.errors.ends_at?.length) errors.ends_at = FORM_COPY.endsPast;
	if (error.errors.archive_days?.length) errors.archive_days = FORM_COPY.archiveRange;
	return errors;
}

export const STUDENT_NUMBER_COPY = {
	missing: 'Isi NIM kamu. Kelas ini memintanya.',
	invalid: `NIM hanya berisi huruf, angka, titik, dan tanda hubung, paling banyak ${STUDENT_NUMBER_MAX_LENGTH} karakter.`
} as const;

/**
 * A class link, or the token of one invitation email (docs/LEARN.md, "Undangan"). Both open this
 * page and join the same way; an invitation is used once and may be accepted from another address.
 */
export function inviteKindCopy(kind: string): {
	eyebrow: string;
	expiresLabel: string;
	note: string | null;
} {
	return kind === 'invitation'
		? {
				eyebrow: 'Undangan lewat email',
				expiresLabel: 'Undangan berlaku sampai',
				note: 'Undangan ini sekali pakai, dan boleh diterima dengan akun beremail lain.'
			}
		: { eyebrow: 'Tautan kelas', expiresLabel: 'Tautan berlaku sampai', note: null };
}

/**
 * Whether joining asks for a NIM: the class wants one and the invitation's CSV row did not bring it
 * (`student_number_provided`, always null for a class link). A NIM from the CSV wins over a typed
 * one, so asking for it again would only be ignored (docs/LEARN.md, "Undangan").
 */
export function asksForStudentNumber(invite: {
	asks_student_number: boolean;
	student_number_provided: boolean | null;
}): boolean {
	return invite.asks_student_number && invite.student_number_provided !== true;
}

export function validateStudentNumber(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return STUDENT_NUMBER_COPY.missing;
	if (trimmed.length > STUDENT_NUMBER_MAX_LENGTH || !STUDENT_NUMBER_PATTERN.test(trimmed)) {
		return STUDENT_NUMBER_COPY.invalid;
	}
	return null;
}

/** The API's own message for a missing NIM reads well; a format error is said the Console's way. */
export function studentNumberServerError(error: unknown, value: string): string | null {
	if (!(error instanceof ApiError) || !error.errors.student_number?.length) return null;
	return value.trim() ? STUDENT_NUMBER_COPY.invalid : error.errors.student_number[0];
}

export type LearnAction = 'load' | 'create' | 'link' | 'delete';

/** Copy for a refused teacher action. Codes the UI can explain better get their own text. */
export function learnErrorMessage(error: unknown, action: LearnAction, fallback: string): string {
	if (error instanceof ApiError) {
		switch (error.code) {
			case LEARN_ERROR_CODES.limitReached: {
				const details = parseClassroomRefusal('CLASSROOM_LIMIT_REACHED', error.details);
				return details
					? `Workspace ini sudah punya ${details.current} dari ${details.limit} kelas yang diizinkan. Hapus kelas yang tidak dipakai, atau minta admin Sakala menaikkan batasnya.`
					: error.message;
			}
			case LEARN_ERROR_CODES.archived:
				return 'Kelas ini sudah selesai, jadi tautan baru tidak bisa dibuat.';
			case LEARN_ERROR_CODES.joinLinkMissing:
				return 'Kelas ini belum punya tautan yang berlaku. Buat tautan baru.';
			case LEARN_ERROR_CODES.notEmpty: {
				const details = parseClassroomRefusal('CLASSROOM_NOT_EMPTY', error.details);
				return details ? notEmptyReason(details.participants) : error.message;
			}
		}
		if (error.isForbidden) {
			return action === 'create'
				? 'Hanya pemilik dan anggota workspace yang bisa membuat kelas.'
				: 'Hanya pengajar kelas ini yang bisa melakukannya.';
		}
		if (error.status === 404 && action !== 'create') {
			return 'Kelas ini sudah tidak ada. Mungkin baru saja dihapus, jadi muat ulang halaman.';
		}
	}
	return getErrorMessage(error, fallback);
}

/** Why a class cannot be deleted yet. There is no way to remove a participant in this slice. */
export function notEmptyReason(participants: number): string {
	return `Kelas ini masih punya ${participants} peserta aktif, jadi belum bisa dihapus. Hanya kelas tanpa peserta yang bisa dihapus.`;
}

export type JoinProblem =
	| 'invalid'
	| 'archived'
	| 'full'
	| 'already_joined'
	| 'unverified'
	| 'rate_limited'
	| 'connection'
	| 'other';

const PROBLEM_BY_CODE: Record<string, JoinProblem> = {
	[LEARN_ERROR_CODES.inviteInvalid]: 'invalid',
	[LEARN_ERROR_CODES.archived]: 'archived',
	[LEARN_ERROR_CODES.full]: 'full',
	[LEARN_ERROR_CODES.alreadyJoined]: 'already_joined',
	[LEARN_ERROR_CODES.emailVerificationRequired]: 'unverified'
};

/** What a refused read or join of a class link means for the person holding it. */
export function joinProblem(error: unknown): JoinProblem {
	if (error instanceof NetworkError) return 'connection';
	if (!(error instanceof ApiError)) return 'other';
	const known = error.code ? PROBLEM_BY_CODE[error.code] : undefined;
	if (known) return known;
	if (error.isRateLimited) return 'rate_limited';
	// With the flag off the API answers a bare 404, which means the same to the reader.
	if (error.status === 404) return 'invalid';
	return 'other';
}

/** One title and one sentence per problem, with what to do next. */
export function joinProblemCopy(
	problem: JoinProblem,
	error: unknown
): { title: string; message: string } {
	switch (problem) {
		case 'invalid':
			return {
				title: 'Tautan kelas tidak berlaku',
				message:
					'Tautan atau undangan ini salah, sudah diganti, dicabut, atau kedaluwarsa. Minta yang terbaru ke pengajarmu.'
			};
		case 'archived':
			return {
				title: 'Kelas sudah selesai',
				message:
					'Kelas ini sudah selesai, jadi tidak bisa menerima peserta baru. Hubungi pengajarmu kalau ini keliru.'
			};
		case 'full': {
			const details =
				error instanceof ApiError ? parseClassroomRefusal('CLASSROOM_FULL', error.details) : null;
			return {
				title: 'Kelas sudah penuh',
				message: details
					? `Kelas ini sudah punya ${details.limit} peserta, batas yang diizinkan. Hubungi pengajarmu.`
					: 'Kelas ini sudah mencapai batas pesertanya. Hubungi pengajarmu.'
			};
		}
		case 'already_joined':
			return {
				title: 'Kamu sudah bergabung',
				message: 'Akunmu sudah menjadi peserta kelas ini. Ruang kelasmu ada di pemilih workspace.'
			};
		case 'unverified':
			return {
				title: 'Verifikasi email dulu',
				message:
					'Bergabung ke kelas butuh email akun yang sudah diverifikasi. Buka tautan verifikasi di emailmu, lalu buka tautan kelas ini lagi.'
			};
		case 'rate_limited':
			return {
				title: 'Terlalu banyak percobaan',
				message: getErrorMessage(error, 'Tunggu sebentar, lalu coba lagi.')
			};
		case 'connection':
			return {
				title: 'Tidak dapat terhubung ke server',
				message: 'Periksa koneksi internetmu, lalu coba lagi.'
			};
		case 'other':
			return {
				title: 'Belum bisa bergabung',
				message: getErrorMessage(error, 'Terjadi kesalahan. Muat ulang halaman, lalu coba lagi.')
			};
	}
}

/** The class an account already takes part in, from a CLASSROOM_ALREADY_JOINED refusal. */
export function joinedClassroomId(error: unknown): string | null {
	if (!(error instanceof ApiError) || error.code !== LEARN_ERROR_CODES.alreadyJoined) return null;
	return parseClassroomRefusal('CLASSROOM_ALREADY_JOINED', error.details)?.classroom_id ?? null;
}

/** The seat an account already holds, from a CLASSROOM_ALREADY_JOINED refusal. */
export function joinedSeatId(error: unknown): string | null {
	if (!(error instanceof ApiError) || error.code !== LEARN_ERROR_CODES.alreadyJoined) return null;
	return (
		parseClassroomRefusal('CLASSROOM_ALREADY_JOINED', error.details)?.seat_workspace_id ?? null
	);
}

/**
 * The class a seat belongs to, from the seat's name, only for an API before sakala-api #236, which
 * did not send `classroom` on the workspace. The API names every seat `<nama kelas> · Kursi <n>`
 * (docs/LEARN.md); anything else is shown whole.
 */
export function seatClassName(seatName: string): string {
	const match = /^(.*) · Kursi \d+$/u.exec(seatName);
	return match?.[1] || seatName;
}
