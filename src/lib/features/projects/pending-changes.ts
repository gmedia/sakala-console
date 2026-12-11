import type { components } from '$lib/api/generated/schema';
import { RELEASE_COMMAND_LABEL } from './build-help';
import { REPLICAS_COPY } from './replicas';
import type { PendingChanges } from './type';

type PendingSetting = components['schemas']['PendingSettingChange'];
type PendingResourceType = components['schemas']['PendingResourceType'];
type PendingResourceChange = components['schemas']['PendingResourceChange'];
type NameChanges = PendingChanges['variables'];
type NameChangeKind = keyof NameChanges;

const LOCALE = 'id';
const listFormat = new Intl.ListFormat(LOCALE, { type: 'conjunction' });

/** The order kinds are counted and listed in, the same for variables and workers. */
const NAME_CHANGE_KINDS: readonly NameChangeKind[] = ['added', 'changed', 'removed'];

/** Field names as the Pengaturan pages label them, so the list points at the field to look at. */
export const PENDING_SETTING_LABELS: Record<PendingSetting, string> = {
	branch: 'Branch',
	port: 'Port',
	build_command: 'Build command',
	start_command: 'Start command',
	release_command: RELEASE_COMMAND_LABEL,
	root_directory: 'Root directory',
	replicas: REPLICAS_COPY.label
};

const RESOURCE_LABELS: Record<PendingResourceType, string> = {
	database: 'Database',
	bucket: 'Bucket',
	valkey: 'Valkey'
};

/** What `updated` means for each resource: the credential a rotation replaces, or Valkey's address. */
const RESOURCE_UPDATED_LABELS: Record<PendingResourceType, string> = {
	database: 'kata sandi diganti',
	bucket: 'secret key diganti',
	valkey: 'koneksi diperbarui'
};

/** The same inside the summary sentence, where the resource has to be named. */
const RESOURCE_UPDATED_PHRASES: Record<PendingResourceType, string> = {
	database: 'kata sandi database diganti',
	bucket: 'secret key bucket diganti',
	valkey: 'koneksi Valkey diperbarui'
};

const RESOURCE_CHANGE_LABELS: Record<Exclude<PendingResourceChange, 'updated'>, string> = {
	attached: 'dipasang',
	detached: 'dilepas',
	replaced: 'diganti'
};

const NAME_CHANGE_VERBS: Record<NameChangeKind, string> = {
	added: 'ditambah',
	changed: 'diubah',
	removed: 'dihapus'
};

/** The verb when one list mixes kinds, so the summary stays one short phrase. */
const MIXED_NAME_CHANGE_VERB = 'berubah';

export const PENDING_CHANGES_COPY = {
	/** The disclosure that lists every name, closed by default. */
	details: 'Lihat perubahan',
	variable: 'variabel',
	worker: 'worker',
	settings: 'pengaturan',
	/** Row labels in the list. */
	variableRow: (kind: NameChangeKind) => `Variabel ${NAME_CHANGE_VERBS[kind]}`,
	workerRow: (kind: NameChangeKind) => `Worker ${NAME_CHANGE_VERBS[kind]}`,
	settingsRow: 'Pengaturan diubah',
	since: (sequence: number) => `sejak deployment #${sequence}`
} as const;

export function resourceChangeLabel(type: PendingResourceType, change: PendingResourceChange) {
	return change === 'updated' ? RESOURCE_UPDATED_LABELS[type] : RESOURCE_CHANGE_LABELS[change];
}

function countNames(changes: NameChanges): number {
	return NAME_CHANGE_KINDS.reduce((total, kind) => total + changes[kind].length, 0);
}

/** "2 variabel diubah", or "3 variabel berubah" when the kinds are mixed. Null without any. */
function namePhrase(changes: NameChanges, noun: string): string | null {
	const total = countNames(changes);
	if (total === 0) return null;
	const kinds = NAME_CHANGE_KINDS.filter((kind) => changes[kind].length > 0);
	const verb = kinds.length === 1 ? NAME_CHANGE_VERBS[kinds[0]] : MIXED_NAME_CHANGE_VERB;
	return `${total} ${noun} ${verb}`;
}

/** One setting by its name ("branch diubah"); more than one by count. */
function settingsPhrase(settings: readonly PendingSetting[]): string | null {
	if (settings.length === 0) return null;
	if (settings.length === 1) {
		// Mid-sentence, so in lower case: "2 variabel diubah dan build command diubah".
		return `${PENDING_SETTING_LABELS[settings[0]].toLowerCase()} ${NAME_CHANGE_VERBS.changed}`;
	}
	return `${settings.length} ${PENDING_CHANGES_COPY.settings} ${NAME_CHANGE_VERBS.changed}`;
}

function resourcePhrase(item: PendingChanges['resources'][number]): string {
	if (item.change === 'updated') return RESOURCE_UPDATED_PHRASES[item.type];
	const subject =
		item.type === 'valkey' ? RESOURCE_LABELS.valkey : RESOURCE_LABELS[item.type].toLowerCase();
	return `${subject} ${RESOURCE_CHANGE_LABELS[item.change]}`;
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The notice's one sentence: "2 variabel diubah dan database dipasang sejak deployment #6." Null
 * when nothing is listed, so the caller keeps its plain sentence.
 */
export function summarizePendingChanges(changes: PendingChanges | null | undefined): string | null {
	if (!changes) return null;
	const phrases = [
		namePhrase(changes.variables, PENDING_CHANGES_COPY.variable),
		settingsPhrase(changes.settings),
		namePhrase(changes.processes, PENDING_CHANGES_COPY.worker),
		...changes.resources.map(resourcePhrase)
	].filter((phrase): phrase is string => phrase !== null);
	if (phrases.length === 0) return null;
	return `${capitalize(listFormat.format(phrases))} ${PENDING_CHANGES_COPY.since(changes.deployment_sequence)}.`;
}

/** One row of "Lihat perubahan": what changed, and the names in code type when they are names. */
export type PendingChangeRow = {
	id: string;
	label: string;
	/** Variable and worker names, shown as code. */
	names?: readonly string[];
	/** Plain text: setting labels, or what happened to a resource. */
	text?: string;
	resource?: PendingResourceType;
};

function nameRows(
	changes: NameChanges,
	idPrefix: string,
	label: (kind: NameChangeKind) => string
): PendingChangeRow[] {
	return NAME_CHANGE_KINDS.filter((kind) => changes[kind].length > 0).map((kind) => ({
		id: `${idPrefix}-${kind}`,
		label: label(kind),
		names: changes[kind]
	}));
}

/** Every change in reading order: variables, settings, workers, then attached resources. */
export function pendingChangeRows(changes: PendingChanges): PendingChangeRow[] {
	const rows = nameRows(changes.variables, 'variables', PENDING_CHANGES_COPY.variableRow);
	if (changes.settings.length > 0) {
		rows.push({
			id: 'settings',
			label: PENDING_CHANGES_COPY.settingsRow,
			text: listFormat.format(changes.settings.map((setting) => PENDING_SETTING_LABELS[setting]))
		});
	}
	rows.push(...nameRows(changes.processes, 'processes', PENDING_CHANGES_COPY.workerRow));
	for (const item of changes.resources) {
		rows.push({
			id: `resource-${item.type}`,
			label: RESOURCE_LABELS[item.type],
			text: capitalize(resourceChangeLabel(item.type, item.change)),
			resource: item.type
		});
	}
	return rows;
}
