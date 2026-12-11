import { ApiError, EMAIL_DELIVERY_UNAVAILABLE, LEARN_ERROR_CODES } from '$lib/api/errors';
import { getErrorMessage } from '$lib/api/errors';
import type { Classroom } from '$lib/api/resources/classrooms';
import type {
	ClassroomParticipant,
	ClassroomStaff,
	ClassroomStaffRole,
	RosterPreview,
	RosterPreviewRow
} from '$lib/api/resources/classroom-roster';
import { parseClassroomRefusal } from '$lib/api/resources/classroom-refusals';
import type { WorkspaceMember } from '$lib/api/resources/workspaces';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { formatDate } from '$lib/utils/date';

/*
 * Sakala Learn slice A2 in the Console (ADR-026, design §7): the roster of a class, CSV imports,
 * invitations, and staff. Pure functions, so the rules are tested without a browser.
 */

/** The API's limits on a roster file (docs/LEARN.md, "Unggah CSV"). */
export const ROSTER_MAX_ROWS = 200;
export const ROSTER_MAX_KB = 256;
export const ROSTER_MAX_BYTES = ROSTER_MAX_KB * 1024;
/** Rows per page of the roster: the API's own default. */
export const PARTICIPANTS_PER_PAGE = 25;
/** Invitation emails stay valid this long (docs/LEARN.md, "Undangan"). */
export const INVITATION_DAYS = 14;

// ---------------------------------------------------------------------------------------------
// Places in a class

export type SeatUsage = {
	active: number;
	invited: number;
	/** Active participants plus live invitations: what counts against the limit. */
	used: number;
	max: number;
	left: number;
	full: boolean;
	/** Expired invitations: they hold no place, but a teacher may send them again. */
	expired: number;
};

/** Live invitations hold a place each, so they count with the active participants. */
export function seatUsage(
	classroom: Pick<
		Classroom,
		'participants_count' | 'invitations_count' | 'max_participants' | 'expired_invitations_count'
	>
): SeatUsage {
	const active = classroom.participants_count;
	const invited = classroom.invitations_count;
	const used = active + invited;
	const max = classroom.max_participants;
	return {
		active,
		invited,
		used,
		max,
		left: Math.max(0, max - used),
		full: used >= max,
		expired: classroom.expired_invitations_count
	};
}

export function seatUsageLabel(usage: Pick<SeatUsage, 'used' | 'max'>): string {
	return `Tempat ${usage.used} dari ${usage.max}`;
}

export function expiredInvitationsLabel(count: number): string {
	return `${count} undangan kedaluwarsa`;
}

// ---------------------------------------------------------------------------------------------
// Rows of the roster

export type ParticipantStatus = 'invited' | 'expired' | 'active' | 'removed' | 'ended';

export const PARTICIPANT_STATUS: Record<ParticipantStatus, { label: string; tone: BadgeTone }> = {
	invited: { label: 'Diundang', tone: 'info' },
	active: { label: 'Aktif', tone: 'success' },
	expired: { label: 'Kedaluwarsa', tone: 'warning' },
	removed: { label: 'Dikeluarkan', tone: 'warning' },
	ended: { label: 'Keluar', tone: 'muted' }
};

/** The filter's choices, in the order a row moves through them. */
export const PARTICIPANT_FILTERS: readonly { value: ParticipantStatus; label: string }[] = [
	{ value: 'invited', label: 'Diundang' },
	{ value: 'active', label: 'Aktif' },
	{ value: 'expired', label: 'Kedaluwarsa' },
	{ value: 'removed', label: 'Dikeluarkan' },
	{ value: 'ended', label: 'Keluar' }
];

export function isParticipantStatus(value: string | null | undefined): value is ParticipantStatus {
	return (
		value === 'invited' ||
		value === 'expired' ||
		value === 'active' ||
		value === 'removed' ||
		value === 'ended'
	);
}

/** A status a later API adds still shows, by its own name. */
export function participantStatusView(status: string): { label: string; tone: BadgeTone } {
	return isParticipantStatus(status)
		? PARTICIPANT_STATUS[status]
		: { label: status, tone: 'muted' };
}

export const ROSTER_COPY = {
	deletedAccount: 'Akun dihapus',
	viaLink: 'lewat tautan',
	viaInvitation: 'lewat undangan',
	noEmail: 'Lewat tautan',
	emptyTitle: 'Belum ada peserta',
	emptyBody:
		'Bagikan tautan kelas, atau unggah CSV berisi nama dan email peserta untuk mengirim undangan.',
	emptyFilterTitle: 'Tidak ada peserta dengan status ini',
	emptyFilterBody: 'Pilih status lain, atau tampilkan semua.',
	readOnly: 'Hanya pengajar yang mengundang dan mencabut undangan.'
} as const;

/** The name to show: the CSV row's, else the account's. Nothing is left once the account is gone. */
export function participantName(participant: ClassroomParticipant): string {
	return participant.invited_name ?? participant.account?.name ?? ROSTER_COPY.deletedAccount;
}

/** One short line under the name: when it joined, or until when the invitation runs. */
export function participantNote(participant: ClassroomParticipant): string | null {
	switch (participant.status) {
		case 'invited':
			return participant.invite_expires_at
				? `Berlaku sampai ${formatDate(participant.invite_expires_at)}`
				: null;
		case 'expired':
			return participant.invite_expires_at
				? `Kedaluwarsa ${formatDate(participant.invite_expires_at)}`
				: null;
		case 'active': {
			const how = participant.source === 'csv' ? ROSTER_COPY.viaInvitation : ROSTER_COPY.viaLink;
			return participant.joined_at
				? `Bergabung ${formatDate(participant.joined_at)} ${how}`
				: `Bergabung ${how}`;
		}
		case 'removed':
			return participant.seat_deletes_at
				? `Ruangnya dihapus ${formatDate(participant.seat_deletes_at)}`
				: 'Dikeluarkan dari kelas';
		case 'ended':
			return 'Data peserta sudah dihapus';
		default:
			return null;
	}
}

export type AccountView = {
	/** Shown only when it differs from the row's name: a forwarded invitation shows here. */
	name: string | null;
	username: string;
	github: string | null;
};

/** The account that took the place. Never its email address, which the API does not send. */
export function participantAccount(participant: ClassroomParticipant): AccountView | null {
	const account = participant.account;
	if (!account) return null;
	const shownName = participantName(participant);
	return {
		name: account.name !== shownName ? account.name : null,
		username: account.username,
		github: account.github_username
	};
}

/**
 * Only an active participant can be taken out (docs/LEARN.md, "Mengeluarkan peserta"), and not
 * once the class's participant data is gone.
 */
export function canRemoveParticipant(
	participant: Pick<ClassroomParticipant, 'status'>,
	classroom: { status: string }
): boolean {
	return participant.status === 'active' && classroom.status !== 'purged';
}

/** Invitations not accepted yet, live or expired, can be sent again or revoked. */
export function isOpenInvitation(participant: Pick<ClassroomParticipant, 'status'>): boolean {
	return participant.status === 'invited' || participant.status === 'expired';
}

// ---------------------------------------------------------------------------------------------
// CSV preview

export type RosterIssue =
	| 'malformed'
	| 'name_missing'
	| 'name_too_long'
	| 'name_invalid'
	| 'email_missing'
	| 'email_invalid'
	| 'student_number_invalid'
	| 'duplicate_email'
	| 'duplicate_student_number'
	| 'student_number_taken'
	| 'already_invited'
	| 'already_participant';

/** One sentence per issue, with what to change in the file (docs/LEARN.md, "Unggah CSV"). */
export const ROSTER_ISSUE_COPY: Record<RosterIssue, string> = {
	malformed:
		'Isi baris lebih banyak dari judul kolom. Biasanya koma di nama tanpa tanda kutip; beri tanda kutip pada nama itu.',
	name_missing: 'Nama kosong.',
	name_too_long: 'Nama lebih dari 120 karakter.',
	name_invalid:
		'Nama memuat karakter tak terlihat, tab, atau baris baru, biasanya dari salin-tempel. Ketik ulang namanya.',
	email_missing: 'Email kosong.',
	email_invalid: 'Alamat email tidak valid. Periksa @ dan nama domainnya.',
	student_number_invalid:
		'NIM hanya boleh huruf, angka, titik, dan tanda hubung, paling banyak 32 karakter.',
	duplicate_email: 'Email ini muncul lebih dari sekali di file.',
	duplicate_student_number: 'NIM ini muncul lebih dari sekali di file.',
	student_number_taken: 'NIM ini sudah dipakai peserta lain di kelas ini.',
	already_invited: 'Sudah diundang. Kirim ulang dari daftar peserta kalau perlu.',
	already_participant: 'Sudah bergabung lewat undangan ke alamat ini.'
};

export function isRosterIssue(value: string): value is RosterIssue {
	return Object.hasOwn(ROSTER_ISSUE_COPY, value);
}

/** The other lines of the file with the same value, for "also on line 9". */
function otherLines(
	row: RosterPreviewRow,
	rows: readonly RosterPreviewRow[],
	field: 'email' | 'student_number'
): number[] {
	const value = row[field];
	if (!value) return [];
	return rows
		.filter((other) => other.line !== row.line && other[field] === value)
		.map((other) => other.line);
}

/** The sentence for one issue of one row. Duplicates name the other line, as in a spreadsheet. */
export function rosterIssueMessage(
	issue: string,
	row: RosterPreviewRow,
	rows: readonly RosterPreviewRow[]
): string {
	if (!isRosterIssue(issue)) return `Baris ini tidak bisa diimpor (${issue}).`;
	if (issue === 'duplicate_email' || issue === 'duplicate_student_number') {
		const lines = otherLines(row, rows, issue === 'duplicate_email' ? 'email' : 'student_number');
		if (lines.length > 0) {
			const what = issue === 'duplicate_email' ? 'Email' : 'NIM';
			return `${what} sama dengan baris ${lines.join(', ')}. Kedua baris dilewati.`;
		}
	}
	return ROSTER_ISSUE_COPY[issue];
}

export type RosterGroups = {
	ready: RosterPreviewRow[];
	skipped: RosterPreviewRow[];
	invalid: RosterPreviewRow[];
};

/** The preview's rows by outcome, each in file order. An unknown status counts as a problem. */
export function groupRosterRows(preview: Pick<RosterPreview, 'rows'>): RosterGroups {
	const groups: RosterGroups = { ready: [], skipped: [], invalid: [] };
	for (const row of preview.rows) {
		if (row.status === 'ready') groups.ready.push(row);
		else if (row.status === 'skipped') groups.skipped.push(row);
		else groups.invalid.push(row);
	}
	return groups;
}

/**
 * Control and invisible formatting characters made visible, so `Joko\u202ESusilo` reads as
 * `Joko⟨U+202E⟩Susilo` instead of flipping the text after it (the API flags them as `name_invalid`).
 */
export function visibleText(value: string): string {
	return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (char) => {
		const code = char.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0') ?? '';
		return `⟨U+${code}⟩`;
	});
}

export type ImportReadiness =
	| { canImport: true }
	| { canImport: false; reason: 'nothing_ready' | 'does_not_fit'; message: string };

/** Whether "Undang" can go ahead, and why not. Importing is all or nothing. */
export function importReadiness(
	preview: Pick<RosterPreview, 'ready_count' | 'fits' | 'places_left'>
): ImportReadiness {
	if (preview.ready_count === 0) {
		return {
			canImport: false,
			reason: 'nothing_ready',
			message: 'Tidak ada baris yang siap diundang. Perbaiki file, lalu unggah lagi.'
		};
	}
	if (!preview.fits) {
		return {
			canImport: false,
			reason: 'does_not_fit',
			message: `Kelas hanya punya ${preview.places_left} tempat lagi untuk ${preview.ready_count} baris siap, jadi tidak ada yang bisa diundang. Kurangi barisnya, cabut undangan yang tidak dipakai, atau minta admin menaikkan batas.`
		};
	}
	return { canImport: true };
}

/** Checked before sending, so a file the API would refuse for its size never leaves the browser. */
export function rosterFileProblem(file: Pick<File, 'size'>): string | null {
	if (file.size === 0) return 'File ini kosong. Pilih file CSV yang berisi peserta.';
	if (file.size > ROSTER_MAX_BYTES) {
		return `File lebih dari ${ROSTER_MAX_KB} KB. Pecah menjadi beberapa file, paling banyak ${ROSTER_MAX_ROWS} baris masing-masing.`;
	}
	return null;
}

const ROSTER_INVALID_COPY: Record<string, string> = {
	encoding:
		'File harus berencoding UTF-8. Di Excel, pilih Simpan sebagai lalu "CSV UTF-8 (dipisahkan koma)".',
	header:
		'Baris pertama harus berisi judul kolom nama dan email (nim boleh), dipisah koma atau titik koma.',
	empty: 'File tidak berisi peserta di bawah baris judul.',
	too_many_rows: `File lebih dari ${ROSTER_MAX_ROWS} baris. Pecah menjadi beberapa file.`
};

const retryFormat = new Intl.DateTimeFormat('id-ID', {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** "1 Des, 10.00", in the browser's time zone. */
export function retryAtLabel(retryAfterSeconds: number, now: number = Date.now()): string {
	return retryFormat.format(new Date(now + retryAfterSeconds * 1000));
}

/**
 * A daily email limit refused the request and nothing was sent. `remaining` is how many of its
 * emails could go out now; `needed` how many it asked for (one for a resend).
 */
export function inviteRateLimitMessage(
	remaining: number | null,
	needed: number,
	retryAfterSeconds: number | undefined,
	now: number = Date.now()
): string {
	const when = retryAfterSeconds ? ` setelah ${retryAtLabel(retryAfterSeconds, now)}` : ' besok';
	if (needed <= 1 || !remaining) {
		return `Batas email undangan hari ini sudah tercapai, jadi tidak ada email yang dikirim. Coba lagi${when}, atau pakai tautan kelas.`;
	}
	return `Batas email undangan hari ini hanya cukup untuk ${remaining} dari ${needed} email, jadi tidak ada yang diundang. Kurangi barisnya menjadi ${remaining}, atau coba lagi${when}.`;
}

export type RosterAction = 'preview' | 'import' | 'resend' | 'revoke';

/** The sentence for a refused roster request; codes the Console can explain better get their own. */
export function rosterErrorMessage(
	error: unknown,
	action: RosterAction,
	context: { needed?: number; now?: number } = {}
): string {
	if (error instanceof ApiError) {
		switch (error.code) {
			case LEARN_ERROR_CODES.rosterInvalid: {
				const reason = parseClassroomRefusal('CLASSROOM_ROSTER_INVALID', error.details)?.reason;
				return (reason && ROSTER_INVALID_COPY[reason]) || error.message;
			}
			case LEARN_ERROR_CODES.inviteRateLimited: {
				const remaining =
					parseClassroomRefusal('CLASSROOM_INVITE_RATE_LIMITED', error.details)?.remaining ?? null;
				return inviteRateLimitMessage(
					remaining,
					action === 'import' ? (context.needed ?? 0) : 1,
					error.retryAfterSeconds,
					context.now
				);
			}
			case LEARN_ERROR_CODES.full: {
				const limit = parseClassroomRefusal('CLASSROOM_FULL', error.details)?.limit;
				const places = limit === undefined ? 'Tempat di kelas ini' : `Kelas ini (${limit} tempat)`;
				return action === 'import'
					? `${places} tidak cukup lagi untuk semua baris siap, jadi tidak ada yang diundang. Unggah ulang file untuk melihat sisa tempat.`
					: `${places} sudah penuh, jadi undangan yang kedaluwarsa belum bisa dikirim ulang. Cabut undangan lain dulu, atau minta admin menaikkan batas.`;
			}
			case LEARN_ERROR_CODES.archived:
				return 'Kelas ini sudah selesai, jadi tidak bisa mengundang peserta lagi.';
			case EMAIL_DELIVERY_UNAVAILABLE:
				return 'Sakala belum bisa mengirim email sekarang, jadi undangan belum bisa dikirim. Bagikan tautan kelas dulu.';
		}
		if (error.isValidationError && error.errors.file?.length) {
			return `File harus CSV, paling besar ${ROSTER_MAX_KB} KB.`;
		}
		if (error.isForbidden) return 'Hanya pengajar kelas ini yang bisa melakukannya.';
		if (error.status === 404) {
			return action === 'resend' || action === 'revoke'
				? 'Undangan ini sudah tidak ada. Mungkin baru saja diterima atau dicabut; muat ulang daftar.'
				: 'Kelas ini sudah tidak ada. Muat ulang halaman.';
		}
		if (error.isRateLimited) {
			return error.retryAfterSeconds
				? `Terlalu banyak permintaan. Tunggu ${error.retryAfterSeconds} detik, lalu coba lagi.`
				: 'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.';
		}
	}
	const fallback: Record<RosterAction, string> = {
		preview: 'File belum bisa diperiksa. Coba lagi.',
		import: 'Peserta belum diundang. Coba lagi.',
		resend: 'Undangan belum dikirim ulang. Coba lagi.',
		revoke: 'Undangan belum dicabut. Coba lagi.'
	};
	return getErrorMessage(error, fallback[action]);
}

/** A small file to start from, with the header the API reads and an example of each column. */
export function sampleRosterCsv(asksStudentNumber: boolean): string {
	const lines = asksStudentNumber
		? [
				'nama,email,nim',
				'Ani Lestari,ani.lestari@mhs.kampus.ac.id,2207411002',
				'"Budi Hartono, S.Kom",budi.hartono@mhs.kampus.ac.id,2207411003'
			]
		: [
				'nama,email',
				'Ani Lestari,ani.lestari@mhs.kampus.ac.id',
				'"Budi Hartono, S.Kom",budi.hartono@mhs.kampus.ac.id'
			];
	return `${lines.join('\r\n')}\r\n`;
}

export const SAMPLE_ROSTER_FILE_NAME = 'contoh-peserta-kelas.csv';

// ---------------------------------------------------------------------------------------------
// Staff

export const STAFF_ROLES: readonly {
	value: ClassroomStaffRole;
	label: string;
	description: string;
}[] = [
	{
		value: 'teacher',
		label: 'Pengajar',
		description: 'Mengelola peserta, undangan, staf, dan kelas.'
	},
	{
		value: 'mentor',
		label: 'Mentor',
		description: 'Melihat peserta, proyek, dan log-nya tanpa mengubah apa pun.'
	}
];

export const STAFF_COPY = {
	lastTeacher: 'Kelas harus punya setidaknya satu pengajar. Tambahkan pengajar lain dulu.',
	viewerCannotTeach: 'Viewer di tim hanya bisa menjadi mentor. Ubah perannya di tim dulu.',
	readOnly: 'Hanya pengajar yang mengubah staf.',
	noCandidates: 'Semua anggota tim sudah menjadi staf kelas ini. Undang orangnya ke tim dulu.'
} as const;

export function teacherCount(staff: readonly Pick<ClassroomStaff, 'role'>[]): number {
	return staff.filter((row) => row.role === 'teacher').length;
}

/** The only teacher cannot leave or become a mentor; the API refuses it too. */
export function isLastTeacher(
	row: Pick<ClassroomStaff, 'role'>,
	staff: readonly Pick<ClassroomStaff, 'role'>[]
): boolean {
	return row.role === 'teacher' && teacherCount(staff) <= 1;
}

export type StaffCandidate = {
	userId: number;
	name: string;
	username: string;
	/** Pengajar must be an owner or member of the host; a viewer can only be a mentor. */
	canTeach: boolean;
};

/** Host members who are not on the class's staff yet, by name. */
export function staffCandidates(
	members: readonly Pick<WorkspaceMember, 'role' | 'user'>[],
	staff: readonly Pick<ClassroomStaff, 'user'>[]
): StaffCandidate[] {
	const taken = new Set(staff.map((row) => row.user.id));
	return members
		.filter((member) => !taken.has(member.user.id))
		.map((member) => ({
			userId: member.user.id,
			name: member.user.name,
			username: member.user.username,
			canTeach: member.role !== 'viewer'
		}))
		.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

/** The sentence for a refused staff change. */
export function staffErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError) {
		switch (error.code) {
			case LEARN_ERROR_CODES.lastTeacher:
				return STAFF_COPY.lastTeacher;
			case LEARN_ERROR_CODES.staffNotEligible:
				return 'Pengajar harus pemilik atau anggota tim. Undang orangnya ke tim dulu, atau jadikan mentor.';
			case LEARN_ERROR_CODES.alreadyStaff:
				return 'Orang ini sudah menjadi staf kelas ini. Ubah perannya dari daftar.';
		}
		if (error.isForbidden) return STAFF_COPY.readOnly;
		if (error.status === 404) {
			return 'Staf ini sudah tidak ada di kelas. Muat ulang halaman.';
		}
	}
	return getErrorMessage(error, fallback);
}
