<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { DEPLOY_COMMIT_COPY, shortSha } from '../deploy-commit';
	import type { DeployCommitTarget } from '../use-deploy-commit.svelte';

	type Props = {
		/** Open while set. */
		target: DeployCommitTarget | null;
		/** The project's branch: the commit must be in its history. */
		branch: string;
		/** Whether a push to the branch still deploys on its own afterwards. */
		autoDeploy: boolean;
		value: string;
		fieldError?: string;
		error?: string;
		isLoading?: boolean;
		onValueChange: (value: string) => void;
		onConfirm: () => void;
		onClose: () => void;
	};

	let {
		target,
		branch,
		autoDeploy,
		value,
		fieldError = '',
		error = '',
		isLoading = false,
		onValueChange,
		onConfirm,
		onClose
	}: Props = $props();

	const uid = $props.id();
	const fieldId = `${uid}-sha`;

	const title = $derived(
		target?.kind === 'deployment'
			? DEPLOY_COMMIT_COPY.rowTitle(shortSha(target.sha))
			: DEPLOY_COMMIT_COPY.enterTitle
	);
</script>

<Dialog
	open={target !== null}
	{title}
	confirmLabel={DEPLOY_COMMIT_COPY.confirm}
	cancelLabel={DEPLOY_COMMIT_COPY.cancel}
	loading={isLoading}
	{onConfirm}
	onCancel={onClose}
	initialFocus={target?.kind === 'enter' ? () => document.getElementById(fieldId) : undefined}
	class="max-w-lg"
>
	{#if target}
		<div class="flex flex-col gap-4" data-testid="deploy-commit-dialog">
			{#if target.kind === 'deployment'}
				<dl class="rounded-control border border-border bg-background-soft p-3">
					<dt class="text-xs text-muted">{DEPLOY_COMMIT_COPY.commitLabel}</dt>
					<dd class="min-w-0">
						<span class="flex flex-wrap gap-x-2 font-mono text-sm text-foreground tabular-nums">
							<span class="font-semibold">{shortSha(target.sha)}</span>
							<span class="text-muted">#{target.sequence}</span>
						</span>
						<span class="block truncate text-sm text-foreground" title={target.message}
							>{target.message}</span
						>
					</dd>
				</dl>
			{:else}
				<!-- A form, so Enter in the field confirms like the button. -->
				<form
					onsubmit={(event) => {
						event.preventDefault();
						onConfirm();
					}}
				>
					<FormField
						id={fieldId}
						label={DEPLOY_COMMIT_COPY.fieldLabel}
						bind:value={() => value, onValueChange}
						placeholder={DEPLOY_COMMIT_COPY.fieldPlaceholder}
						hint={DEPLOY_COMMIT_COPY.fieldHint(branch)}
						error={fieldError || null}
						autocomplete="off"
						spellcheck={false}
						inputClass="font-mono"
					/>
				</form>
			{/if}

			<p class="text-sm text-foreground" data-testid="deploy-commit-note">
				{DEPLOY_COMMIT_COPY.settings}
				{#if autoDeploy}{DEPLOY_COMMIT_COPY.autoDeployOn(branch)}{/if}
			</p>

			<LearnMore topic={DEPLOY_COMMIT_COPY.learnTopic}>
				<p>{DEPLOY_COMMIT_COPY.learnRollback}</p>
				<p>{DEPLOY_COMMIT_COPY.learnImage}</p>
			</LearnMore>

			{#if error}
				<p role="alert" class="text-sm text-error-dark">{error}</p>
			{/if}
		</div>
	{/if}
</Dialog>
