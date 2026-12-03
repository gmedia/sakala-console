<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import { getErrorMessage } from '$lib/api/errors';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import type { ProjectDetailState } from '../../detail/projectDetailState.svelte';
	import { createRequestInspectionMutation, createUpdateProjectMutation } from '../../mutations';
	import {
		changesRootDirectory,
		leavesProject,
		savedMessage,
		SETTINGS_SAVE_COPY,
		UNSAVED_DRAFT_COPY
	} from '../../settings-draft';

	type Props = {
		projectId: string;
		/** The shared draft of Umum and Build dan start, held by the project layout. */
		draft: ProjectDetailState;
	};

	let { projectId, draft }: Props = $props();

	const updateMutation = createUpdateProjectMutation();
	const inspectMutation = createRequestInspectionMutation();

	/** The navigation held while the prompt is open: where to, and how far back for a Back press. */
	let held = $state<{ url: URL; delta: number | null } | null>(null);
	let saving = $state(false);
	let saveError = $state('');

	beforeNavigate((navigation) => {
		if (!draft.isDirty) return;
		// Closing the tab, reloading, or leaving the Console: no page can offer Save there, so the
		// browser asks with its own prompt, which SvelteKit shows when an unloading navigation is
		// cancelled (its `beforeunload` handler).
		if (navigation.willUnload) {
			navigation.cancel();
			return;
		}
		// The Console's own moves decide for themselves: Redeploy saves the draft first, deleting the
		// project has nothing left to save to, and an ended session cannot save.
		if (navigation.type === 'goto' || !navigation.to) return;
		if (!leavesProject(navigation.to, projectId)) return;

		navigation.cancel();
		saveError = '';
		held = {
			url: navigation.to.url,
			delta: navigation.type === 'popstate' ? navigation.delta : null
		};
	});

	/** Goes where the person was going; the draft is clean by now, so this one passes. */
	function resume() {
		const target = held;
		held = null;
		if (!target) return;
		if (target.delta !== null) {
			history.go(target.delta);
			return;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- the URL SvelteKit resolved
		void goto(target.url);
	}

	function save() {
		if (saving || !draft.canSave) return;
		const payload = draft.savePayload();
		saving = true;
		saveError = '';
		updateMutation.mutate(
			{ id: projectId, data: payload },
			{
				onSuccess: () => {
					draft.resetDraft();
					toast.success(savedMessage(payload));
					// As the form does: the stack on record described the old folder.
					if (changesRootDirectory(payload)) {
						inspectMutation.mutate(projectId, {
							onError: () => toast.warning(SETTINGS_SAVE_COPY.inspectFailed)
						});
					}
					resume();
				},
				onError: (error) => {
					saveError = getErrorMessage(error, UNSAVED_DRAFT_COPY.saveFailed);
				},
				onSettled: () => {
					saving = false;
				}
			}
		);
	}

	function discard() {
		if (saving) return;
		draft.resetDraft();
		resume();
	}

	function stay() {
		held = null;
		saveError = '';
	}
</script>

<Dialog
	open={held !== null}
	title={UNSAVED_DRAFT_COPY.title}
	description={UNSAVED_DRAFT_COPY.description}
	confirmLabel={UNSAVED_DRAFT_COPY.save}
	cancelLabel={UNSAVED_DRAFT_COPY.stay}
	hideConfirm={!draft.canSave}
	initialFocus={draft.canSave ? 'confirm' : 'cancel'}
	loading={saving}
	onConfirm={save}
	onCancel={stay}
	class="max-w-xl"
	footerClass="flex-col sm:flex-row"
>
	{#snippet secondaryAction()}
		<Button
			variant="secondary"
			class="w-full whitespace-nowrap"
			onclick={discard}
			disabled={saving}
		>
			{UNSAVED_DRAFT_COPY.discard}
		</Button>
	{/snippet}
	{#if !draft.canSave || saveError}
		<div class="flex flex-col gap-2" data-testid="unsaved-draft-body">
			{#if !draft.canSave}
				<p class="text-sm text-foreground">{UNSAVED_DRAFT_COPY.invalid}</p>
			{/if}
			{#if saveError}
				<p role="alert" class="text-sm text-error-dark">{saveError}</p>
			{/if}
		</div>
	{/if}
</Dialog>
