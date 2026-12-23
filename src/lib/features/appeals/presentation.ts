import { ABUSE_ERROR_CODES, ApiError, getErrorMessage, wasUnanswered } from '$lib/api/errors';
import { APPEAL_DECISION, type ProjectAppeal } from '$lib/api/resources/appeals';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';

/**
 * Appeals against a project's suspension, for the people who manage it. Without them on the server a
 * suspension reads as it always did: the reason, and an email address.
 */

export function appealsEnabled(
	limits: Pick<PilotLimits, 'abuse_reports'> | null | undefined
): boolean {
	return limits?.abuse_reports?.enabled === true;
}

/** How long a page that waits for a decision goes without asking again. */
export const APPEAL_POLL_MS = 60_000;

/** After this long, that a suspension was lifted is no longer news on the project page. */
const LIFTED_NEWS_MS = 14 * 24 * 60 * 60_000;

function sameMoment(first: string | null, second: string | null): boolean {
	return first !== null && second !== null && Date.parse(first) === Date.parse(second);
}

/**
 * The newest appeal against the suspension in force. One that nobody decided always counts: the API
 * keeps one open per project, so it is about this suspension.
 */
export function currentAppeal(
	appeals: readonly ProjectAppeal[],
	suspendedAt: string | null
): ProjectAppeal | null {
	return (
		appeals.find(
			(appeal) => appeal.decision === null || sameMoment(appeal.suspended_at, suspendedAt)
		) ?? null
	);
}

/** `none` offers the form, `waiting` and `lifted` do not, and `upheld` offers it once more. */
export type AppealState = 'none' | 'waiting' | 'upheld' | 'lifted';

export function appealState(appeal: ProjectAppeal | null): AppealState {
	if (!appeal) return 'none';
	if (appeal.decision === null) return 'waiting';
	if (appeal.decision === APPEAL_DECISION.upheld) return 'upheld';
	return appeal.decision === APPEAL_DECISION.lifted ? 'lifted' : 'none';
}

type LiftedProject = {
	status?: string;
	runtime_status: string;
	latest_deployment?: { created_at: string | null } | null;
};

/** Whether a project looks like one that was just let go: not suspended, and nothing running. */
export const mayBeJustLifted = (project: LiftedProject) =>
	project.status !== 'suspended' && project.runtime_status === 'stopped';

/** The appeal that lifted a suspension, until a newer deployment or two weeks make it old news. */
export function liftedNews(
	appeals: readonly ProjectAppeal[],
	project: LiftedProject,
	now: number = Date.now()
): ProjectAppeal | null {
	const newest = appeals[0];
	if (project.status === 'suspended' || newest?.decision !== APPEAL_DECISION.lifted) return null;
	const decided = newest.decided_at ? Date.parse(newest.decided_at) : Number.NaN;
	if (Number.isNaN(decided) || now - decided > LIFTED_NEWS_MS) return null;
	const deployed = project.latest_deployment?.created_at;
	return deployed && Date.parse(deployed) > decided ? null : newest;
}

const DECISION_LABELS: Record<string, string> = {
	lifted: 'Dibuka',
	upheld: 'Ditolak',
	withdrawn: 'Tidak berlaku lagi'
};
export const decisionLabel = (decision: string | null): string =>
	decision === null ? 'Menunggu keputusan' : (DECISION_LABELS[decision] ?? decision);

export function appealProblem(message: string, max: number): string | null {
	if (message.length > max) return `Pesan paling panjang ${max} karakter.`;
	return message.trim() ? null : 'Tulis dulu kenapa penangguhannya perlu dibuka.';
}

/** 403 or 404 when reading: this account or server has no appeals, so email is the way. */
export const isAppealUnavailable = (error: unknown): boolean =>
	error instanceof ApiError && (error.status === 403 || error.status === 404);

export type AppealRefusal = {
	/** `open`: someone else's appeal waits. `gone`: this suspension cannot be appealed here. */
	kind: 'open' | 'gone' | 'unsure' | 'other';
	message: string;
};

export function describeAppealRefusal(error: unknown): AppealRefusal {
	if (!(error instanceof ApiError) || wasUnanswered(error)) {
		return {
			kind: 'unsure',
			message: 'Jawaban server tidak sampai. Kirim lagi: banding yang sama tidak tercatat dua kali.'
		};
	}
	if (error.code === ABUSE_ERROR_CODES.appealOpen) {
		return {
			kind: 'open',
			message: APPEAL_COPY.overtaken
		};
	}
	if (error.code === ABUSE_ERROR_CODES.appealUnavailable || isAppealUnavailable(error)) {
		return {
			kind: 'gone',
			message: 'Penangguhan ini tidak bisa dibanding dari sini. Kirim pesanmu lewat email.'
		};
	}
	return { kind: 'other', message: getErrorMessage(error, 'Banding belum terkirim. Coba lagi.') };
}

export const APPEAL_COPY = {
	overtaken: 'Sudah ada banding yang menunggu keputusan, jadi pesanmu belum terkirim.',
	title: 'Banding',
	invite: 'Kalau menurutmu ini keliru, minta admin meninjaunya lagi.',
	start: 'Ajukan banding',
	again: 'Ajukan lagi',
	field: 'Pesan ke admin',
	hint: 'Jelaskan apa yang sudah kamu perbaiki atau kenapa ini keliru. Jangan tulis kata sandi atau token.',
	send: 'Kirim banding',
	sending: 'Mengirim...',
	cancel: 'Batal',
	sent: 'Banding terkirim.',
	waiting: 'Admin belum memutuskan. Jawabannya dikirim lewat notifikasi dan email.',
	upheld: 'Admin tidak membuka penangguhan ini.',
	lifted: 'Penangguhan proyek ini dibuka',
	liftedNext: 'Kalau aplikasinya belum berjalan, deploy ulang.',
	viewer: 'Owner atau anggota workspace ini bisa mengajukan banding.',
	leave: 'Pesan banding yang belum dikirim akan hilang.',
	loadFailed: 'Status banding belum bisa dimuat.',
	history: (count: number) => `Banding sebelumnya (${count})`
} as const;
