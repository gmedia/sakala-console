<script lang="ts">
	import { MIN_REPLICAS, REPLICAS_COPY, replicasAvailable, replicasHint } from '../../replicas';
	import { STATIC_FILES_COPY } from '../../serving';
	import { SETTINGS_ANCHORS } from '../../settings-anchors';

	type Props = {
		/** The draft as text, so an emptied field stays empty until it is checked. */
		value: string;
		maxReplicas: number;
		error?: string;
		/**
		 * The node serves the live version as static files, without a container, so a replica count
		 * means nothing: the field gives way to one sentence that says so.
		 */
		servedAsFiles?: boolean;
		onValueChange: (value: string) => void;
	};

	let { value, maxReplicas, error, servedAsFiles = false, onValueChange }: Props = $props();

	const id = SETTINGS_ANCHORS.replicas;
	const available = $derived(replicasAvailable(maxReplicas));
	const describedBy = $derived(error ? `${id}-error` : `${id}-hint`);
</script>

{#if servedAsFiles}
	<!-- Keeps the anchor, so a link to the setting still lands here and reads why it is missing. -->
	<div {id} class="space-y-1.5" data-testid="replicas-static-files">
		<p class="text-sm font-medium text-foreground">{REPLICAS_COPY.label}</p>
		<p class="text-xs text-foreground/70">{STATIC_FILES_COPY.replicas}</p>
	</div>
{:else}
	<div class="space-y-1.5">
		<label for={id} class="block text-sm font-medium text-foreground">{REPLICAS_COPY.label}</label>
		<!-- A number input binds a number, or null when emptied, so it goes back to text here. -->
		<input
			{id}
			type="number"
			inputmode="numeric"
			min={MIN_REPLICAS}
			max={maxReplicas}
			step="1"
			disabled={!available}
			bind:value={() => value, (next: number | string | null) => onValueChange(String(next ?? ''))}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
			class="control-input max-w-32 tabular-nums"
		/>
		{#if error}
			<p id={`${id}-error`} class="text-xs text-error-base">{error}</p>
		{:else}
			<p id={`${id}-hint`} class="text-xs text-foreground/70">{replicasHint(maxReplicas)}</p>
		{/if}
	</div>
{/if}
