import { ApiError, LEARN_ERROR_CODES } from '$lib/api/errors';
import type { AdminClassroom } from '$lib/api/resources/admin/classrooms';
import type { ClassroomStaff } from '$lib/api/resources/classroom-roster';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import type { BadgeTone } from '$lib/components/ui/Badge.svelte';
import { formatWibDate } from './format';

/*
 * The admin side of Sakala Learn (ADR-026, slice C6): every class across hosts, ending and
 * reopening one, a replacement teacher, taking staff off, and the deadline snapshots. Pure, so the
 * rules are tested without a browser. The API keeps these tools on while Learn is off, so admins
 * can still tidy up classes that remain.
 */

/** The class list and the metrics share one menu entry, like campus verification. */
export const ADMIN_CLASSROOM_SECTIONS = [
	{ id: 'list', label: 'Daftar kelas' },
	{ id: 'metrics', label: 'Metrik kelas' }
] as const;

export const CLASSROOM_STATUS_OPTIONS = [
	{ value: 'active', label: 'Aktif' },
	{ value: 'archived', label: 'Arsip' },
	{ value: 'purged', label: 'Data dihapus' }
] as const;

type Label = { label: string; tone: BadgeTone };

/** Whether the menu entry shows: Learn is on, or classes are still there after it was turned off. */
export function adminClassroomsVisible(
	limits: PilotLimits | undefined,
	remaining: number | undefined
): boolean {
	return limits?.learn?.enabled === true || (remaining ?? 0) > 0;
}

/**
 * The stored status, and "Kelas selesai" for a class past its end the hourly sweep has not
 * archived yet (`has_ended`).
 */
export function adminClassroomStatus(
	classroom: Pick<AdminClassroom, 'status' | 'has_ended'>
): Label {
	switch (classroom.status) {
		case 'active':
			return classroom.has_ended
				? { label: 'Kelas selesai', tone: 'neutral' }
				: { label: 'Aktif', tone: 'success' };
		case 'archived':
			return { label: 'Arsip', tone: 'neutral' };
		case 'purged':
			return { label: 'Data dihapus', tone: 'muted' };
		default:
			return { label: classroom.status, tone: 'neutral' };
	}
}

export function teachersOf(staff: readonly ClassroomStaff[]): ClassroomStaff[] {
	return staff.filter((member) => member.role === 'teacher');
}

/** No teacher: nobody manages the class, and only an admin can appoint one. */
export function hasNoTeacher(classroom: Pick<AdminClassroom, 'staff'>): boolean {
	return teachersOf(classroom.staff).length === 0;
}

export type TeacherCandidate = { userId: number; name: string; username: string; role: string };

/**
 * Who may become a teacher: owners and members of the host (`viewer` cannot), not teachers yet. A
 * mentor is listed too and is promoted in the same row.
 */
export function teacherCandidates(
	members: readonly { role: string; user: { id: number; name: string; username: string } }[],
	staff: readonly ClassroomStaff[]
): TeacherCandidate[] {
	const teachers = new Set(teachersOf(staff).map((member) => member.user.id));
	return members
		.filter((member) => member.role === 'owner' || member.role === 'member')
		.filter((member) => !teachers.has(member.user.id))
		.map((member) => ({
			userId: member.user.id,
			name: member.user.name,
			username: member.user.username,
			role: member.role
		}));
}

/** Taking this staff row off leaves the class without a teacher. */
export function isLastTeacherRow(
	classroom: Pick<AdminClassroom, 'staff'>,
	staff: Pick<ClassroomStaff, 'id' | 'role'>
): boolean {
	return staff.role === 'teacher' && teachersOf(classroom.staff).length === 1;
}

export const ADMIN_CLASSROOM_COPY = {
	title: 'Kelas',
	metricsTitle: 'Metrik kelas',
	nav: 'Bagian kelas',
	noTeacher:
		'Kelas ini tidak punya pengajar, jadi tidak ada yang mengelolanya. Tunjuk pengajar dari anggota tim host.',
	end: 'Akhiri sekarang',
	endTitle: 'Akhiri kelas ini?',
	endConsequence:
		'Peserta diberi tahu lewat email dan notifikasi, proyek mereka ditidurkan, dan deploy di ruang kelas ditutup. Pengajar tidak bisa membukanya lagi; hanya admin yang bisa.',
	ended: (name: string) => `${name} diakhiri.`,
	reopen: 'Buka kembali',
	reopenTitle: 'Buka kembali kelas ini?',
	reopenConsequence:
		'Kelas aktif lagi sampai tanggal baru, dan pengajarnya kembali mengatur tanggal selesai. Proyek peserta tetap tidur sampai dibangunkan atau di-deploy. Tautan kelas dan undangan tidak dipulihkan.',
	reopened: (name: string) => `${name} dibuka kembali.`,
	appoint: 'Tunjuk pengajar',
	appointTitle: 'Tunjuk pengajar',
	appointConsequence:
		'Ia menjadi pengajar kelas ini dan pengamat di setiap ruang peserta. Mentor dinaikkan di baris yang sama.',
	appointed: (name: string) => `${name} sekarang pengajar.`,
	noCandidates:
		'Tidak ada pemilik atau anggota tim host yang bisa ditunjuk. Tambahkan orangnya ke tim dulu.',
	revoke: 'Cabut',
	revokeTitle: 'Cabut dari staf kelas?',
	revokeConsequence:
		'Ia tidak lagi menjadi staf kelas ini, dan aksesnya ke ruang peserta ikut dicabut.',
	revokeLastConsequence:
		'Ia pengajar terakhir kelas ini. Kelas berjalan tanpa pengajar sampai admin menunjuk yang baru, dan tautan kelas serta semua undangan yang belum diterima ikut ditutup. Peserta yang sudah aktif tetap di kelas.',
	revokeLastEndedConsequence:
		'Ia pengajar terakhir kelas ini. Kelas tetap tanpa pengajar sampai admin menunjuk yang baru.',
	revoked: (name: string) => `${name} dicabut dari staf kelas.`,
	endsAtLabel: 'Tanggal selesai baru',
	endsAtHint: 'Paling lambat satu tahun dari sekarang.',
	endsAtMissing: 'Pilih tanggal setelah hari ini, paling lambat satu tahun dari sekarang.',
	candidateLabel: 'Anggota tim host',
	candidateMissing: 'Pilih anggota tim yang akan menjadi pengajar.',
	snapshotsSuppressed: (count: number) =>
		`${count} snapshot dari kelas di bawah 5 peserta tidak dijumlahkan.`,
	snapshotRowSuppressed: 'Kelas terlalu kecil untuk ringkasan',
	metricsEmpty: 'Belum ada snapshot tenggat',
	metricsEmptyText: 'Snapshot diambil sendiri begitu tenggat sebuah penugasan lewat.'
} as const;

/** One sentence for a refused admin action on a class, or null to use the API's words. */
export function adminClassroomErrorText(error: unknown): string | null {
	if (!(error instanceof ApiError)) return null;
	switch (error.code) {
		case LEARN_ERROR_CODES.notEnded:
			return 'Kelas ini masih berjalan, jadi tidak perlu dibuka kembali.';
		case LEARN_ERROR_CODES.purgeStarted:
			return 'Data peserta kelas ini sedang dihapus sesuai masa arsipnya, jadi kelasnya tidak bisa dibuka kembali.';
		case LEARN_ERROR_CODES.purged:
			return 'Data peserta kelas ini sudah dihapus, jadi kelasnya tidak bisa dibuka kembali.';
		case LEARN_ERROR_CODES.staffNotEligible:
			return 'Pengajar harus pemilik atau anggota tim host, bukan pengamat. Ubah perannya di tim dulu.';
	}
	return null;
}

/** "Selesai 12 Feb 2027" or "Data dihapus 5 Jan 2027" for one row of the list. */
export function adminClassroomDates(
	classroom: Pick<AdminClassroom, 'ends_at' | 'purge_at' | 'status'>
): string {
	const ends = `Selesai ${formatWibDate(classroom.ends_at)}`;
	if (classroom.purge_at && classroom.status === 'archived') {
		return `${ends} · data dihapus ${formatWibDate(classroom.purge_at)}`;
	}
	return ends;
}

/** The metric of the pilot: healthy apps at the deadline, as a whole percentage. */
export function percentOf(part: number, whole: number): string {
	if (whole === 0) return '-';
	return `${Math.round((part / whole) * 100)}%`;
}
