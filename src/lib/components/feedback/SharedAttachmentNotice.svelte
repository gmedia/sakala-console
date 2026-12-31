<script lang="ts">
	import Warning from 'phosphor-svelte/lib/Warning';
	import { attachedProjectNames } from './shared-attachment';

	type Props = {
		/** Ties the notice to the dialog's confirm button (`confirmDescribedBy`). */
		id: string;
		/** What is about to be attached, as the dialog calls it: "Database ini". */
		subject: string;
		/** The projects that already use it, exactly as the API lists them. */
		projects: readonly { name: string }[];
		/** What sharing it means for those projects. */
		impact: string;
	};

	let { id, subject, projects, impact }: Props = $props();
</script>

<!-- Warns, never blocks: attaching one resource to several projects is allowed on purpose. -->
<!--
	The live region is always present, so a notice that a choice or a refresh brings in is announced.
	The margins cancel the dialog's `gap-3` while it is empty.
-->
<div role="status" class="-mt-3 *:mt-3">
	{#if projects.length > 0}
		<div
			{id}
			class="flex items-start gap-2 rounded-control border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground"
			data-testid="shared-attachment-notice"
		>
			<Warning size={16} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
			<p class="min-w-0 wrap-anywhere">
				<span class="font-medium">{subject} sudah dipakai {attachedProjectNames(projects)}.</span>
				{impact}
			</p>
		</div>
	{/if}
</div>
