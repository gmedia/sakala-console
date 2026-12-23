import type { AbuseReportDetail, AbuseReportOwner } from '$lib/api/resources/admin/abuse-reports';
import { ABUSE_NOTE_MAX, ownerProjectsToSuspend } from './abuse';
import { REASON_MAX, REASON_TEXT, type ActionText } from './reason';
import type { AbuseReportChange } from './mutations';

type Project = NonNullable<AbuseReportDetail['report']['project']>;

/**
 * What an admin chose to do, with the target as the page showed it at that moment. A refetch behind
 * the open dialog cannot swap the target: the request names what the admin read and confirmed.
 */
export type ReportAction =
	| { kind: 'suspend-project'; project: Project; template: string }
	| { kind: 'suspend-owner'; owner: AbuseReportOwner; template: string }
	| { kind: 'disable-domain'; domain: AbuseReportDetail['domains'][number]; template: string }
	| { kind: 'lock-bucket'; bucket: AbuseReportDetail['buckets'][number]; template: string }
	| { kind: 'lock-valkey'; valkey: AbuseReportDetail['valkeys'][number]; template: string }
	| { kind: 'resolve'; reference: string }
	/** `detector`: nobody waits for an answer, and the same finding stays quiet for a while. */
	| { kind: 'dismiss'; reference: string; detector?: boolean }
	| { kind: 'duplicate'; reference: string }
	| { kind: 'lift'; reference: string; project: Project | null; ownSuspension: boolean }
	| { kind: 'uphold'; reference: string; project: Project | null; ownSuspension: boolean };

export type ReportActionView = {
	title: string;
	subject: string;
	consequence: string;
	confirmLabel: string;
	destructive: boolean;
	hint: string;
	text: ActionText;
	/** Said once it is done. */
	done: string;
};

const READ_BY_PEOPLE =
	'Dikirim apa adanya ke pengelola proyek. Jangan tulis siapa yang melapor atau isi laporannya.';
const ADMIN_ONLY = 'Hanya admin yang membacanya, di riwayat laporan ini.';

const reason = (initial: string): ActionText => ({ ...REASON_TEXT, initial });
const note = (required: boolean): ActionText => ({
	name: 'note',
	label: 'Catatan',
	max: ABUSE_NOTE_MAX,
	required,
	empty: 'Catatan belum diisi. Tulis satu kalimat tentang keputusannya.'
});
const message: ActionText = {
	name: 'message',
	label: 'Pesan',
	max: REASON_MAX,
	required: true,
	empty: 'Pesan belum diisi. Tulis alasan keputusannya dan apa yang perlu dilakukan.'
};

export function describeAction(action: ReportAction): ReportActionView {
	switch (action.kind) {
		case 'suspend-project':
			return {
				title: 'Tangguhkan proyek?',
				subject: `${action.project.name} (${action.project.slug})`,
				consequence:
					'Aplikasinya berhenti melayani dan tidak bisa di-deploy sampai penangguhan dibuka. Proyek lain tidak ikut.',
				confirmLabel: 'Tangguhkan',
				destructive: true,
				hint: READ_BY_PEOPLE,
				text: reason(action.template),
				done: `${action.project.name} ditangguhkan.`
			};
		case 'suspend-owner': {
			const count = ownerProjectsToSuspend(action.owner).length;
			return {
				title: `Tangguhkan ${count} proyek?`,
				subject: `Semua proyek milik ${action.owner.name}`,
				consequence:
					'Semua proyek di daftar ini berhenti melayani dan tidak bisa di-deploy sampai dibuka satu per satu. Akunnya sendiri tidak ditangguhkan.',
				confirmLabel: `Tangguhkan ${count} proyek`,
				destructive: true,
				hint: `${READ_BY_PEOPLE} Alasan yang sama dipakai untuk semua proyek.`,
				text: reason(action.template),
				done: ''
			};
		}
		case 'disable-domain':
			return {
				title: 'Nonaktifkan custom domain?',
				subject: action.domain.hostname,
				consequence:
					'Domain ini berhenti melayani dan tidak aktif lagi sendiri. Alamat Sakala proyeknya tetap melayani.',
				confirmLabel: 'Nonaktifkan',
				destructive: true,
				hint: READ_BY_PEOPLE,
				text: reason(action.template),
				done: `${action.domain.hostname} dinonaktifkan.`
			};
		case 'lock-bucket':
			return {
				title: 'Kunci bucket?',
				subject: action.bucket.name,
				consequence: lockConsequence('buckets:unlock'),
				confirmLabel: 'Kunci bucket',
				destructive: true,
				hint: ADMIN_ONLY,
				text: reason(action.template),
				done: `Penguncian bucket ${action.bucket.name} diminta. Statusnya berubah setelah node melapor.`
			};
		case 'lock-valkey':
			return {
				title: 'Kunci Valkey?',
				subject: action.valkey.name,
				consequence: lockConsequence('valkeys:unlock'),
				confirmLabel: 'Kunci Valkey',
				destructive: true,
				hint: ADMIN_ONLY,
				text: reason(action.template),
				done: `Penguncian Valkey ${action.valkey.name} diminta. Statusnya berubah setelah node melapor.`
			};
		case 'resolve':
			return {
				title: 'Selesaikan laporan?',
				subject: `Laporan ${action.reference}`,
				consequence:
					'Laporan ditutup sebagai sudah ditindak dan tidak bisa dibuka lagi. Penangguhan yang berlaku tidak berubah.',
				confirmLabel: 'Selesaikan',
				destructive: false,
				hint: ADMIN_ONLY,
				text: note(true),
				done: `Laporan ${action.reference} selesai.`
			};
		case 'dismiss':
			return {
				title: 'Tolak laporan?',
				subject: `Laporan ${action.reference}`,
				consequence: `Laporan ditutup tanpa tindakan dan tidak bisa dibuka lagi. ${
					action.detector
						? 'Temuan yang sama tidak dilaporkan lagi selama 7 hari, kecuali memburuk.'
						: 'Pelapor tidak diberi tahu.'
				}`,
				confirmLabel: 'Tolak laporan',
				destructive: false,
				hint: ADMIN_ONLY,
				text: note(true),
				done: `Laporan ${action.reference} ditolak.`
			};
		case 'duplicate':
			return {
				title: 'Tandai duplikat?',
				subject: `Laporan ${action.reference}`,
				consequence:
					'Laporan ini ditutup dan menunjuk ke laporan aslinya. Lanjutkan penanganan di laporan asli.',
				confirmLabel: 'Tandai duplikat',
				destructive: false,
				hint: ADMIN_ONLY,
				text: note(false),
				done: `Laporan ${action.reference} ditandai duplikat.`
			};
		case 'lift':
			return {
				title: 'Buka penangguhan?',
				subject: action.project?.name ?? `Banding ${action.reference}`,
				consequence: `Proyek ini boleh di-deploy lagi dan bandingnya ditutup. Pengelolanya mungkin perlu men-deploy ulang.${ownNote(action.ownSuspension)}`,
				confirmLabel: 'Buka penangguhan',
				destructive: false,
				hint: READ_BY_PEOPLE,
				text: message,
				done: 'Penangguhan dibuka.'
			};
		case 'uphold':
			return {
				title: 'Kuatkan penangguhan?',
				subject: action.project?.name ?? `Banding ${action.reference}`,
				consequence: `Proyek tetap ditangguhkan dan bandingnya ditutup. Pengelolanya boleh mengajukan banding lagi.${ownNote(action.ownSuspension)}`,
				confirmLabel: 'Kuatkan penangguhan',
				destructive: false,
				hint: READ_BY_PEOPLE,
				text: message,
				done: 'Penangguhan dikuatkan.'
			};
	}
}

/** Repeated in the dialog, where the decision is made, and not only on the page behind it. */
const ownNote = (own: boolean) =>
	own ? ' Kamu sendiri yang menangguhkan proyek ini, dan audit log mencatatnya.' : '';

const lockConsequence = (command: string) =>
	`Aplikasi yang memakainya kehilangan akses, termasuk proyek lain di workspace ini. Datanya tidak dihapus. Membukanya lagi hanya bisa di server, dengan php artisan ${command}.`;

/** The request for one confirmed action. `text` is what the admin typed, `key` its Idempotency-Key. */
export function actionRequest(
	action: Exclude<ReportAction, { kind: 'suspend-owner' }>,
	text: string,
	options: { key: (body: unknown) => string; duplicateOf: string | null }
): AbuseReportChange {
	switch (action.kind) {
		case 'suspend-project': {
			const body = { project_id: action.project.id, reason: text };
			return { action: 'suspend-project', ...body, idempotencyKey: options.key(body) };
		}
		case 'disable-domain':
			return { action: 'disable-domain', domain_id: action.domain.id, reason: text };
		case 'lock-bucket':
			return { action: 'lock-bucket', bucket_id: action.bucket.id, reason: text };
		case 'lock-valkey':
			return { action: 'lock-valkey', valkey_id: action.valkey.id, reason: text };
		case 'resolve':
			return { action: 'resolve', note: text };
		case 'dismiss':
			return { action: 'dismiss', note: text };
		case 'duplicate':
			return {
				action: 'duplicate',
				duplicate_of: options.duplicateOf ?? '',
				...(text ? { note: text } : {})
			};
		case 'lift':
			return { action: 'lift', message: text, idempotencyKey: options.key({ message: text }) };
		case 'uphold':
			return { action: 'uphold', message: text };
	}
}

/** Requests that carry an Idempotency-Key, which a person may simply send again. */
export const isSafeToRepeat = (action: ReportAction): boolean =>
	action.kind === 'suspend-project' || action.kind === 'suspend-owner' || action.kind === 'lift';
