<script lang="ts">
	import { createStepUp, StepUpCancelledError } from '../step-up.svelte';
	import StepUpDialog from './StepUpDialog.svelte';

	let { action }: { action: () => Promise<string> } = $props();

	const stepUp = createStepUp();
	let outcome = $state('');

	async function run() {
		try {
			outcome = `selesai: ${await stepUp.run(action)}`;
		} catch (error) {
			outcome = error instanceof StepUpCancelledError ? 'dibatalkan' : `gagal: ${error}`;
		}
	}
</script>

<button type="button" onclick={run}>Jalankan</button>
<p data-testid="outcome">{outcome}</p>
<StepUpDialog controller={stepUp} returnTo="/settings?tab=api-tokens" />
