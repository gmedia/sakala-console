import { describe, expect, it } from 'vitest';
import { ApiError } from '$lib/api/errors';
import { parseClassroom } from '$lib/api/resources/classrooms';
import {
	parseClassroomStaffList,
	parseParticipantPage,
	parseRosterPreview,
	type RosterPreviewRow
} from '$lib/api/resources/classroom-roster';
import { parseMemberList } from '$lib/api/resources/workspaces';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import {
	PARTICIPANT_FILTERS,
	ROSTER_ISSUE_COPY,
	ROSTER_MAX_BYTES,
	STAFF_COPY,
	groupRosterRows,
	importReadiness,
	inviteRateLimitMessage,
	isLastTeacher,
	isOpenInvitation,
	participantAccount,
	participantName,
	participantNote,
	participantStatusView,
	retryAtLabel,
	rosterErrorMessage,
	rosterFileProblem,
	rosterIssueMessage,
	sampleRosterCsv,
	seatUsage,
	seatUsageLabel,
	staffCandidates,
	staffErrorMessage,
	visibleText
} from './roster';

const classroom = (name: string) => parseClassroom(getLearnFixture(name).body);
const roster = () => parseParticipantPage(getLearnFixture('participants').body).data;
const preview = (name: string) => parseRosterPreview(getLearnFixture(name).body);
const NOW = Date.parse('2026-11-30T03:00:00Z');

describe('places in a class', () => {
	it('counts live invitations with the active participants', () => {
		expect(seatUsage(classroom('classroom-show-roster'))).toEqual({
			active: 2,
			invited: 2,
			used: 4,
			max: 10,
			left: 6,
			full: false,
			expired: 1
		});
		const full = seatUsage(classroom('classroom-show-full'));
		expect(full).toMatchObject({ left: 0, full: true });
		expect(seatUsageLabel(full)).toBe('Tempat 5 dari 5');
	});

	it('never says fewer than zero places left', () => {
		expect(
			seatUsage({
				participants_count: 4,
				invitations_count: 3,
				max_participants: 5,
				expired_invitations_count: 0
			})
		).toMatchObject({ used: 7, left: 0, full: true });
	});
});

describe('a roster row', () => {
	it('shows each status as a badge with words, and a later status by its own name', () => {
		const rows = roster();
		expect(rows.map((row) => participantStatusView(row.status).label)).toEqual([
			'Kedaluwarsa',
			'Aktif',
			'Diundang',
			'Diundang',
			'Aktif',
			'Keluar'
		]);
		expect(participantStatusView('suspended')).toEqual({ label: 'suspended', tone: 'muted' });
		expect(PARTICIPANT_FILTERS.map((filter) => filter.value)).toEqual([
			'invited',
			'active',
			'expired',
			'removed',
			'ended'
		]);
		expect(participantStatusView('removed')).toEqual({ label: 'Dikeluarkan', tone: 'warning' });
	});

	it('names the CSV row, else the account, and says when the account is gone', () => {
		const [gita, dewi, , , citra, hendra] = roster();
		expect(participantName(gita)).toBe('Gita Permata');
		expect(participantName(dewi)).toBe('Dewi Anggraini');
		expect(participantName(citra)).toBe('Citra Maharani');
		expect(participantName(hendra)).toBe('Akun dihapus');
	});

	it('shows the accepting account only when it is someone else, never by email', () => {
		const [gita, dewi, , , citra] = roster();
		expect(participantAccount(gita)).toBeNull();
		expect(participantAccount(dewi)).toEqual({ name: null, username: 'dewi', github: null });
		expect(participantAccount(citra)).toEqual({
			name: 'Citra M.',
			username: 'citradev',
			github: 'citra-dev'
		});
	});

	it('says when an invitation runs out and how someone joined', () => {
		const [gita, dewi, ani, , citra, hendra] = roster();
		expect(participantNote(gita)).toMatch(/^Kedaluwarsa 29 November 2026$/);
		expect(participantNote(ani)).toMatch(/^Berlaku sampai 14 Desember 2026$/);
		expect(participantNote(dewi)).toMatch(/lewat tautan$/);
		expect(participantNote(citra)).toMatch(/lewat undangan$/);
		expect(participantNote(hendra)).toBe('Data peserta sudah dihapus');
	});

	it('offers send again and revoke only on invitations not accepted yet', () => {
		expect(roster().map(isOpenInvitation)).toEqual([true, false, true, true, false, false]);
	});
});

describe('the CSV preview', () => {
	it('has a sentence for every issue the API documents', () => {
		const rows = preview('roster-preview-mixed').rows;
		for (const row of rows) {
			for (const issue of row.issues) {
				const message = rosterIssueMessage(issue, row, rows);
				expect(message).not.toContain(issue);
				expect(message.length).toBeGreaterThan(5);
			}
		}
		expect(Object.keys(ROSTER_ISSUE_COPY)).toHaveLength(12);
		expect(ROSTER_ISSUE_COPY.name_invalid).toContain('tak terlihat');
		expect(ROSTER_ISSUE_COPY.already_participant).toContain('bergabung lewat undangan');
	});

	it('names the other line of a duplicate, as numbered in the spreadsheet', () => {
		const rows = preview('roster-preview-mixed').rows;
		const byLine = (line: number) => rows.find((row) => row.line === line) as RosterPreviewRow;
		expect(rosterIssueMessage('duplicate_email', byLine(9), rows)).toBe(
			'Email sama dengan baris 10. Kedua baris dilewati.'
		);
		expect(rosterIssueMessage('duplicate_student_number', byLine(18), rows)).toBe(
			'NIM sama dengan baris 17. Kedua baris dilewati.'
		);
	});

	it('still explains an issue a later API adds', () => {
		const row = preview('roster-preview').rows[0];
		expect(rosterIssueMessage('email_bounced', row, [row])).toBe(
			'Baris ini tidak bisa diimpor (email_bounced).'
		);
	});

	it('splits rows into ready, skipped, and with problems, in file order', () => {
		const groups = groupRosterRows(preview('roster-preview-mixed'));
		expect(groups.ready.map((row) => row.line)).toEqual([2, 3, 4, 14]);
		expect(groups.skipped.map((row) => row.line)).toEqual([5]);
		expect(groups.invalid).toHaveLength(12);
		expect(
			groupRosterRows({ rows: [{ ...groups.ready[0], status: 'held' }] }).invalid
		).toHaveLength(1);
	});

	it('makes invisible characters visible instead of letting them flip the text', () => {
		const joko = preview('roster-preview-mixed').rows.find((row) => row.line === 11);
		expect(joko?.issues).toEqual(['name_invalid']);
		expect(visibleText(joko?.name ?? '')).toBe('Joko⟨U+202E⟩Susilo');
		expect(visibleText('Ani\tLestari ')).toBe('Ani⟨U+0009⟩Lestari⟨U+2028⟩');
		expect(visibleText('Ani Lestari')).toBe('Ani Lestari');
	});

	it('allows the import only when rows are ready and fit', () => {
		expect(importReadiness(preview('roster-preview'))).toEqual({ canImport: true });
		const notFit = importReadiness(preview('roster-preview-not-fit'));
		expect(notFit).toMatchObject({ canImport: false, reason: 'does_not_fit' });
		expect(notFit.canImport ? '' : notFit.message).toContain('1 tempat lagi untuk 2 baris siap');
		expect(importReadiness(preview('roster-preview-again'))).toMatchObject({
			canImport: false,
			reason: 'nothing_ready'
		});
	});

	it('refuses an empty or oversized file before sending it', () => {
		expect(rosterFileProblem({ size: 0 })).toContain('kosong');
		expect(rosterFileProblem({ size: ROSTER_MAX_BYTES + 1 })).toContain('256 KB');
		expect(rosterFileProblem({ size: ROSTER_MAX_BYTES })).toBeNull();
	});

	it('offers a sample the API reads, with NIM only when the class asks', () => {
		expect(sampleRosterCsv(true).split('\r\n')[0]).toBe('nama,email,nim');
		expect(sampleRosterCsv(false).split('\r\n')[0]).toBe('nama,email');
		expect(sampleRosterCsv(true)).toContain('"Budi Hartono, S.Kom"');
	});
});

describe('refused roster requests', () => {
	it('explains each unreadable file in the Console words', () => {
		expect(
			rosterErrorMessage(errorFromLearnFixture('roster-invalid-encoding'), 'preview')
		).toContain('CSV UTF-8');
		expect(rosterErrorMessage(errorFromLearnFixture('roster-invalid-header'), 'preview')).toContain(
			'judul kolom nama dan email'
		);
		expect(rosterErrorMessage(errorFromLearnFixture('roster-invalid-empty'), 'preview')).toContain(
			'tidak berisi peserta'
		);
		expect(
			rosterErrorMessage(errorFromLearnFixture('roster-invalid-too-many-rows'), 'preview')
		).toContain('200 baris');
		expect(rosterErrorMessage(errorFromLearnFixture('roster-too-large'), 'preview')).toContain(
			'256 KB'
		);
	});

	it('says what remaining means when the daily email limit refuses an import', () => {
		const error = errorFromLearnFixture('roster-import-rate-limited');
		const message = rosterErrorMessage(error, 'import', { needed: 3, now: NOW });
		expect(message).toContain('hanya cukup untuk 2 dari 3 email');
		expect(message).toContain('tidak ada yang diundang');
		expect(message).toContain(`setelah ${retryAtLabel(86400, NOW)}`);
	});

	it('says no email went out when a resend hits the limit', () => {
		const message = rosterErrorMessage(
			errorFromLearnFixture('invitation-resend-rate-limited'),
			'resend',
			{ now: NOW }
		);
		expect(message).toContain('tidak ada email yang dikirim');
		expect(inviteRateLimitMessage(0, 5, undefined)).toContain('Coba lagi besok');
	});

	it('speaks to the teacher on a full class, not to a student', () => {
		const importFull = rosterErrorMessage(errorFromLearnFixture('roster-import-full'), 'import');
		expect(importFull).toContain('5 tempat');
		expect(importFull).not.toContain('pengajarmu');
		expect(rosterErrorMessage(errorFromLearnFixture('invitation-resend-full'), 'resend')).toContain(
			'Cabut undangan lain'
		);
	});

	it('points to the class link while email is off', () => {
		expect(
			rosterErrorMessage(errorFromLearnFixture('roster-import-email-off'), 'import')
		).toContain('tautan kelas');
	});

	it('reads a gone invitation and the per-minute limit', () => {
		expect(rosterErrorMessage(new ApiError('x', 404), 'revoke')).toContain('sudah tidak ada');
		expect(
			rosterErrorMessage(
				new ApiError('x', 429, {}, undefined, { retryAfterSeconds: 30 }),
				'preview'
			)
		).toBe('Terlalu banyak permintaan. Tunggu 30 detik, lalu coba lagi.');
	});
});

describe('staff', () => {
	const staff = () => parseClassroomStaffList(getLearnFixture('staff').body);

	it('keeps the only teacher a teacher', () => {
		const alone = parseClassroomStaffList(getLearnFixture('staff-only-teacher').body);
		expect(isLastTeacher(alone[0], alone)).toBe(true);
		const rows = staff();
		expect(rows.filter((row) => row.role === 'teacher')).toHaveLength(2);
		expect(rows.some((row) => isLastTeacher(row, rows))).toBe(false);
	});

	it('offers host members who are not staff, and only owners and members as teachers', () => {
		const members = parseMemberList(getLearnFixture('host-members').body);
		const alone = parseClassroomStaffList(getLearnFixture('staff-only-teacher').body);
		const candidates = staffCandidates(members, alone);
		expect(candidates.map((candidate) => [candidate.username, candidate.canTeach])).toEqual([
			['budi', true],
			['sari', false],
			['yoga', true]
		]);
		// Everyone on the team is already staff: nothing to offer.
		expect(staffCandidates(members, staff())).toEqual([]);
	});

	it('explains each refused staff change from its code', () => {
		expect(staffErrorMessage(errorFromLearnFixture('staff-remove-last-teacher'), 'x')).toBe(
			STAFF_COPY.lastTeacher
		);
		expect(staffErrorMessage(errorFromLearnFixture('staff-add-not-eligible'), 'x')).toContain(
			'jadikan mentor'
		);
		expect(staffErrorMessage(errorFromLearnFixture('staff-add-already'), 'x')).toContain(
			'sudah menjadi staf'
		);
		expect(staffErrorMessage(errorFromLearnFixture('staff-add-forbidden'), 'x')).toBe(
			STAFF_COPY.readOnly
		);
	});
});
