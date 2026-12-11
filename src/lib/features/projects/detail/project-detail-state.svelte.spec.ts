import { describe, expect, it } from 'vitest';
import { createProjectDetailState, projectConfigDraftFrom } from './projectDetailState.svelte';

const original = projectConfigDraftFrom({
	configured_port: null,
	build_command: 'npm run build',
	start_command: null,
	release_command: null,
	root_directory: null,
	auto_deploy: false,
	replicas: 1
});
const limits = { maxReplicas: 3 };

describe('the settings draft, for Save and for the prompt when leaving', () => {
	it('sends only what changed, trimmed', () => {
		const draft = createProjectDetailState();
		draft.setDraft(' Toko Kopi ', 'main', 'Toko', 'main');
		draft.setConfigDraft({ ...original, build_command: ' pnpm build ' }, original, limits);

		expect(draft.isDirty).toBe(true);
		expect(draft.canSave).toBe(true);
		expect(draft.savePayload()).toEqual({ name: 'Toko Kopi', build_command: 'pnpm build' });
	});

	it('cannot be saved with an empty name or branch, or an invalid build field', () => {
		const draft = createProjectDetailState();
		draft.setDraft('', 'main', 'Toko', 'main');
		expect(draft.canSave).toBe(false);

		draft.setDraft('Toko', ' ', 'Toko', 'main');
		expect(draft.canSave).toBe(false);

		draft.setDraft('Toko', 'main', 'Toko', 'main');
		draft.setConfigDraft({ ...original, configured_port: 'delapan' }, original, limits);
		expect(draft.canSave).toBe(false);
	});

	it('is clean again after a reset, so nothing asks after a save', () => {
		const draft = createProjectDetailState();
		draft.setConfigDraft({ ...original, replicas: '2' }, original, limits);
		expect(draft.isDirty).toBe(true);

		draft.resetDraft();

		expect(draft.isDirty).toBe(false);
		expect(draft.savePayload()).toEqual({});
	});
});
