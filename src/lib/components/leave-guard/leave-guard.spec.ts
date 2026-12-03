import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeforeNavigate } from '@sveltejs/kit';

const goto = vi.fn(async () => undefined);
vi.mock('$app/navigation', () => ({ goto }));

const { cancelLeave, confirmLeave, handleBeforeNavigate, registerLeaveGuard, samePath } =
	await import('./leave-guard');

const target = (path: string) => ({
	url: new URL(`http://localhost${path}`),
	route: { id: path },
	params: {}
});

function navigation(
	to: string | null,
	{ type = 'link', willUnload = false }: { type?: string; willUnload?: boolean } = {}
) {
	const nav = {
		from: target('/form'),
		to:
			to === null
				? null
				: willUnload
					? { url: new URL(to), route: { id: null }, params: null }
					: target(to),
		type,
		willUnload,
		delta: undefined,
		cancel: vi.fn()
	};
	return nav as unknown as BeforeNavigate & { cancel: ReturnType<typeof vi.fn> };
}

/** A registered form, with its prompt captured instead of shown. */
function form(dirty = true, keepsInput = samePath) {
	const state = { dirty, resume: null as ((discard?: () => void) => void) | null };
	const unregister = registerLeaveGuard({
		dirty: () => state.dirty,
		keepsInput,
		prompt: (resume) => {
			state.resume = resume;
		}
	});
	return { state, unregister };
}

let cleanups: (() => void)[] = [];
beforeEach(() => {
	goto.mockClear();
	cancelLeave();
});
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});
const track = <T extends { unregister: () => void }>(item: T) => {
	cleanups.push(item.unregister);
	return item;
};

describe('handleBeforeNavigate', () => {
	it('lets a navigation through when no form holds input', () => {
		track(form(false));
		const nav = navigation('/elsewhere');
		handleBeforeNavigate(nav);
		expect(nav.cancel).not.toHaveBeenCalled();
	});

	it('holds a link away from a form with input, and resumes it after the choice', () => {
		const { state } = track(form());
		const nav = navigation('/elsewhere');
		handleBeforeNavigate(nav);

		expect(nav.cancel).toHaveBeenCalledOnce();
		state.resume?.();
		expect(goto).toHaveBeenCalledWith(new URL('http://localhost/elsewhere'), {
			noScroll: false,
			keepFocus: false,
			replaceState: false
		});
	});

	it('asks once per navigation, even with every guard calling it', () => {
		const { state } = track(form());
		const nav = navigation('/elsewhere');
		handleBeforeNavigate(nav);
		handleBeforeNavigate(nav);
		expect(nav.cancel).toHaveBeenCalledOnce();
		expect(state.resume).not.toBeNull();
	});

	it('lets the input stay for a target the form keeps it for', () => {
		track(form());
		const nav = navigation('/form');
		handleBeforeNavigate(nav);
		expect(nav.cancel).not.toHaveBeenCalled();
	});

	it("lets the Console's own moves through, such as after a successful submit", () => {
		const { state } = track(form());
		const nav = navigation('/created', { type: 'goto' });
		handleBeforeNavigate(nav);
		expect(nav.cancel).not.toHaveBeenCalled();
		expect(state.resume).toBeNull();
	});

	it('asks with the dialog for a link out of the Console, then lets the browser follow it', () => {
		const assign = vi.fn();
		vi.stubGlobal('location', { assign });
		const { state } = track(form());
		const nav = navigation('https://github.com/apps/sakala', { willUnload: true });
		handleBeforeNavigate(nav);

		expect(nav.cancel).toHaveBeenCalledOnce();
		expect(state.resume).not.toBeNull();
		state.resume?.();
		expect(assign).toHaveBeenCalledWith(new URL('https://github.com/apps/sakala'));
		expect(goto).not.toHaveBeenCalled();

		// The unload that follows counts as the person's own and asks nothing more.
		const unload = navigation(null, { type: 'leave', willUnload: true });
		handleBeforeNavigate(unload);
		expect(unload.cancel).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it("cancels closing or reloading, which brings the browser's own prompt", () => {
		const { state } = track(form());
		const nav = navigation(null, { type: 'leave', willUnload: true });
		handleBeforeNavigate(nav);
		expect(nav.cancel).toHaveBeenCalledOnce();
		expect(state.resume).toBeNull();
	});

	it('asks the next form after the first one chose to leave, and not the first again', () => {
		const first = track(form());
		const second = track(form());
		handleBeforeNavigate(navigation('/elsewhere'));
		expect(first.state.resume).not.toBeNull();
		expect(second.state.resume).toBeNull();

		first.state.resume?.();
		// The resumed navigation is the guard's own goto; it still counts as the person's.
		const resumed = navigation('/elsewhere', { type: 'goto' });
		handleBeforeNavigate(resumed);
		expect(resumed.cancel).toHaveBeenCalledOnce();
		expect(second.state.resume).not.toBeNull();
	});
});

describe('discarding', () => {
	it("waits for the person to really leave: a later form's Tetap di sini keeps it", () => {
		const first = track(form());
		const second = track(form());
		const discardFirst = vi.fn();
		handleBeforeNavigate(navigation('/elsewhere'));
		first.state.resume?.(discardFirst);
		handleBeforeNavigate(navigation('/elsewhere', { type: 'goto' }));

		expect(discardFirst).not.toHaveBeenCalled();
		expect(second.state.resume).not.toBeNull();
		cancelLeave();
		expect(discardFirst).not.toHaveBeenCalled();
	});

	it('runs once the navigation passes every form', () => {
		const first = track(form());
		const discardFirst = vi.fn();
		handleBeforeNavigate(navigation('/elsewhere'));
		first.state.resume?.(discardFirst);
		first.state.dirty = false;

		handleBeforeNavigate(navigation('/elsewhere', { type: 'goto' }));
		expect(discardFirst).toHaveBeenCalledOnce();
	});

	it('runs before a confirmed workspace switch, and not when it was stayed', () => {
		const first = track(form());
		const discardFirst = vi.fn();
		const proceed = vi.fn(() => expect(discardFirst).toHaveBeenCalledOnce());
		confirmLeave(proceed);
		first.state.resume?.(discardFirst);
		expect(proceed).toHaveBeenCalledOnce();
	});
});

describe('confirmLeave', () => {
	it('runs at once without input', () => {
		track(form(false));
		const proceed = vi.fn();
		confirmLeave(proceed);
		expect(proceed).toHaveBeenCalledOnce();
	});

	it('asks every form with input in turn, then runs', () => {
		const first = track(form());
		const second = track(form());
		const proceed = vi.fn();

		confirmLeave(proceed);
		expect(proceed).not.toHaveBeenCalled();
		first.state.resume?.();
		expect(proceed).not.toHaveBeenCalled();
		second.state.resume?.();
		expect(proceed).toHaveBeenCalledOnce();
	});
});
