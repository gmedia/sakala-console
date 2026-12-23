/**
 * The reason every admin action asks for, which goes into the audit log. sakala-api accepts
 * up to 500 characters (`reason` rule `max:500` in the admin requests).
 */
export const REASON_MAX = 500;

export const REASON_HINT =
	'Tulis singkat kenapa aksi ini dilakukan. Alasan ini masuk audit log bersama namamu, supaya admin lain bisa menelusurinya.';

/** The text an action asks for: a reason by default, or a message or note under its own name. */
export type ActionText = {
	/** The request field, so a 422 lands on the textarea. */
	name: 'reason' | 'message' | 'note';
	/** One word, as the label and in "Isi alasan dulu." */
	label: string;
	max: number;
	required: boolean;
	/** Why an empty one stops the action. */
	empty: string;
	/** What the textarea starts with, to edit. */
	initial?: string;
};

export const REASON_TEXT: ActionText = {
	name: 'reason',
	label: 'Alasan',
	max: REASON_MAX,
	required: true,
	empty: 'Alasan belum diisi. Tulis satu kalimat, misalnya permintaan siapa atau masalah apa.'
};

/** Why the text cannot be sent yet, or null. */
export function textProblem(value: string, text: ActionText): string | null {
	if (value.length > text.max) return `${text.label} paling panjang ${text.max} karakter.`;
	return value.trim() || !text.required ? null : text.empty;
}

export const reasonProblem = (reason: string): string | null => textProblem(reason, REASON_TEXT);
