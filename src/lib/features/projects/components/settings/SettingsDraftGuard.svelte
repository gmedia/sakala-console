<script lang="ts">
	import { toast } from 'svelte-sonner';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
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

	/** Saves the way the form does, so leaving with Simpan ends in the same state. */
	async function save() {
		const payload = draft.savePayload();
		await updateMutation.mutateAsync({ id: projectId, data: payload });
		draft.resetDraft();
		toast.success(savedMessage(payload));
		// As the form does: the stack on record described the old folder.
		if (changesRootDirectory(payload)) {
			inspectMutation.mutate(projectId, {
				onError: () => toast.warning(SETTINGS_SAVE_COPY.inspectFailed)
			});
		}
	}
</script>

<!-- The draft outlives the settings pages, so only leaving the project loses it. -->
<LeaveGuard
	dirty={draft.isDirty}
	canSave={draft.canSave}
	onSave={save}
	onDiscard={draft.resetDraft}
	keepsInput={(to) => !leavesProject(to, projectId)}
	description={UNSAVED_DRAFT_COPY.description}
/>
