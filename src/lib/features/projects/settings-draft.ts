import type { UpdateProjectPayload } from './type';

/** The project's own pages: tabs and settings sub-pages share the layout that holds the draft. */
const PROJECT_ROUTE_PREFIX = '/(app)/projects/[id]';

/** Where a navigation goes, as SvelteKit's `beforeNavigate` describes it. */
export type NavigationTarget = {
	route: { id: string | null };
	params: Record<string, string> | null;
} | null;

/**
 * True when the navigation leaves this project's pages, which drops the settings draft: the
 * project layout unmounts, or resets the draft for another project. Moving between its tabs and
 * settings pages keeps the draft, so it is not leaving. A target outside the app is leaving.
 */
export function leavesProject(to: NavigationTarget, projectId: string): boolean {
	const routeId = to?.route.id;
	if (!routeId?.startsWith(PROJECT_ROUTE_PREFIX)) return true;
	return to?.params?.id !== projectId;
}

/** After the settings draft is saved, from the form or from the prompt when leaving. */
export const SETTINGS_SAVE_COPY = {
	saved: 'Perubahan tersimpan.',
	savedNextDeployment: 'Perubahan tersimpan. Berlaku mulai deployment berikutnya.',
	inspectFailed:
		'Perubahan tersimpan, tapi deteksi ulang untuk folder baru belum berjalan. Berlaku mulai deployment berikutnya.'
} as const;

/** Whether a save changes what the next deployment builds or runs, not only auto-deploy. */
export function changesBuild(payload: UpdateProjectPayload): boolean {
	return Object.keys(payload).some(
		(field) => field !== 'auto_deploy' && field !== 'name' && field !== 'branch'
	);
}

/** Whether the saved folder changed, so the project must be inspected again. */
export function changesRootDirectory(payload: UpdateProjectPayload): boolean {
	return 'root_directory' in payload;
}

export function savedMessage(payload: UpdateProjectPayload): string {
	return changesBuild(payload) ? SETTINGS_SAVE_COPY.savedNextDeployment : SETTINGS_SAVE_COPY.saved;
}

/** The prompt when leaving the project with an unsaved settings draft (M-18). */
export const UNSAVED_DRAFT_COPY = {
	title: 'Simpan perubahan dulu?',
	description: 'Perubahan di Pengaturan proyek belum disimpan dan hilang kalau kamu keluar.',
	/** When a field holds a value the API would refuse, so only discarding or staying is offered. */
	invalid: 'Ada isian yang belum benar, jadi belum bisa disimpan.',
	save: 'Simpan',
	discard: 'Buang perubahan',
	stay: 'Tetap di sini',
	saveFailed: 'Perubahan belum tersimpan. Coba simpan lagi, atau tetap di sini.'
} as const;
