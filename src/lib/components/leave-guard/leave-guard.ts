import { goto } from '$app/navigation';
import type { BeforeNavigate } from '@sveltejs/kit';

/**
 * Asking before unsaved input is lost: one registry for every form that holds some, so a
 * navigation asks once, form by form, and so a control that leaves without a navigation (the
 * workspace switcher) can ask too. `LeaveGuard.svelte` registers a form and shows the dialog.
 */

/** Where a navigation goes, or comes from, as SvelteKit's `beforeNavigate` describes it. */
export type NavigationTarget = {
	url: URL;
	route: { id: string | null };
	params: Record<string, string> | null;
} | null;

export type LeaveGuardEntry = {
	/** True while the form holds input that leaving would lose. */
	dirty: () => boolean;
	/** True when going to `to` keeps the input, such as another tab of the same draft. */
	keepsInput: (to: NavigationTarget, from: NavigationTarget) => boolean;
	/**
	 * Opens the form's dialog; `resume` carries on once the person saved or discarded. A discard
	 * hands over what throws the input away, which runs only once the person really leaves: a later
	 * form's "Tetap di sini" keeps this one's input too.
	 */
	prompt: (resume: (discard?: () => void) => void) => void;
};

/** The words of the dialog: with Save when the form can be saved from there, without otherwise. */
export const LEAVE_GUARD_COPY = {
	saveTitle: 'Simpan perubahan dulu?',
	discardTitle: 'Tinggalkan halaman ini?',
	discardDescription: 'Isian yang belum disimpan akan hilang.',
	invalid: 'Ada isian yang belum benar, jadi belum bisa disimpan.',
	save: 'Simpan',
	discard: 'Buang perubahan',
	stay: 'Tetap di sini',
	saveFailed: 'Perubahan belum tersimpan. Coba simpan lagi, atau tetap di sini.'
} as const;

/** By default input stays only while the page stays: a hash or query change on the same path. */
export function samePath(to: NavigationTarget, from: NavigationTarget): boolean {
	return Boolean(to && from && to.url.pathname === from.url.pathname);
}

const entries: LeaveGuardEntry[] = [];
/** Forms whose person already chose to leave, for the navigation that carries on afterwards. */
const confirmed = new Set<LeaveGuardEntry>();
/** What the chosen discards throw away, run when the leaving actually happens. */
let pendingDiscards: (() => void)[] = [];
/** Set while the guard itself resumes a navigation, which then counts as the person's own. */
let resuming = false;
let lastNavigation: BeforeNavigate | null = null;

export function registerLeaveGuard(entry: LeaveGuardEntry): () => void {
	entries.push(entry);
	return () => {
		const index = entries.indexOf(entry);
		if (index >= 0) entries.splice(index, 1);
		confirmed.delete(entry);
	};
}

/** Forgets choices made for a navigation that did not happen ("Tetap di sini"). */
export function cancelLeave(): void {
	confirmed.clear();
	pendingDiscards = [];
	resuming = false;
}

/** The person leaves after all: the discards they chose now take effect. */
function commitLeave(): void {
	const discards = pendingDiscards;
	cancelLeave();
	for (const discard of discards) discard();
}

function blocking(): LeaveGuardEntry[] {
	return entries.filter((entry) => !confirmed.has(entry) && entry.dirty());
}

/** A held navigation: where to, how far for Back or Forward, and how the link asked to go. */
type HeldNavigation = {
	url: URL;
	delta: number | null;
	/** A link out of the Console, or one that reloads: only the browser can follow it. */
	unloads: boolean;
	options: { noScroll: boolean; keepFocus: boolean; replaceState: boolean };
};

/** SvelteKit's link options, read the way it reads them: the nearest ancestor with the attribute. */
function linkOptions(event: Event | undefined): HeldNavigation['options'] {
	const element = event?.target;
	const anchor =
		typeof Element !== 'undefined' && element instanceof Element ? element.closest('a') : null;
	const on = (name: string) => {
		const value = anchor
			?.closest(`[data-sveltekit-${name}]`)
			?.getAttribute(`data-sveltekit-${name}`);
		return value !== undefined && value !== null && value !== 'false' && value !== 'off';
	};
	return { noScroll: on('noscroll'), keepFocus: on('keepfocus'), replaceState: on('replacestate') };
}

/** Carries on a held navigation the way it was started. */
async function go(target: HeldNavigation): Promise<void> {
	resuming = true;
	if (target.delta !== null) {
		history.go(target.delta);
		return;
	}
	if (target.unloads) {
		location.assign(target.url);
		return;
	}
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- the URL SvelteKit resolved
	await goto(target.url, target.options);
}

/**
 * Every guard registers this with `beforeNavigate`; the first call for a navigation decides.
 * Closing the tab or reloading gets the browser's own prompt, which SvelteKit shows when a `leave`
 * navigation is cancelled. A link out of the Console asks with the dialog, because cancelling it
 * only stops the click. The Console's own moves (`goto`: after a successful submit, Redeploy, an
 * ended session) go through, except the ones this guard resumes.
 */
export function handleBeforeNavigate(navigation: BeforeNavigate): void {
	if (navigation === lastNavigation) return;
	lastNavigation = navigation;

	const resumed = resuming;
	resuming = false;
	if (!resumed) cancelLeave();

	const open = blocking();
	if (open.length === 0) {
		if (resumed) commitLeave();
		return;
	}
	if (navigation.willUnload && navigation.type !== 'link') {
		navigation.cancel();
		return;
	}
	if ((navigation.type === 'goto' && !resumed) || !navigation.to) return;

	const entry = open.find((item) => !item.keepsInput(navigation.to, navigation.from));
	if (!entry) {
		if (resumed) commitLeave();
		return;
	}

	navigation.cancel();
	const target: HeldNavigation = {
		url: navigation.to.url,
		delta: navigation.type === 'popstate' ? navigation.delta : null,
		unloads: navigation.willUnload,
		options: linkOptions(navigation.type === 'link' ? navigation.event : undefined)
	};
	entry.prompt((discard) => {
		confirmed.add(entry);
		if (discard) pendingDiscards.push(discard);
		void go(target);
	});
}

/**
 * For a control that leaves the page's input behind without a navigation of its own, such as
 * switching workspace: asks every form that would lose input, one after another, then runs
 * `proceed`. Runs it at once when nothing would be lost.
 */
export function confirmLeave(proceed: () => void): void {
	const entry = blocking()[0];
	if (!entry) {
		commitLeave();
		proceed();
		return;
	}
	entry.prompt((discard) => {
		confirmed.add(entry);
		if (discard) pendingDiscards.push(discard);
		confirmLeave(proceed);
	});
}
