<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { queryKeys } from '$lib/api/query-keys';
	import type { ApiTokenScope } from '$lib/api/resources/api-tokens';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import { staysOnSettingsTab } from '$lib/features/settings/tabs';
	import { StepUpCancelledError, type StepUp } from '$lib/features/two-factor/step-up.svelte';
	import { isWorkspaceOpen } from '$lib/features/workspaces/presentation';
	import { cn } from '$lib/utils/cn';
	import { formatDate } from '$lib/utils/date';
	import {
		API_TOKEN_COPY as COPY,
		SCOPE_HINTS,
		SCOPE_LABELS,
		type ApiTokenPresetId
	} from '../copy';
	import {
		allowedSelection,
		createErrorView,
		disabledScopes,
		matchingPreset,
		nameProblem,
		roleWord,
		workspaceOptionLabel,
		type ApiTokenSettings,
		type CreateErrorView
	} from '../presentation';
	import { createCreateApiTokenMutation, type RevealToken } from '../queries';

	type Props = {
		settings: ApiTokenSettings;
		workspaces: Workspace[];
		/** The workspace the sidebar has open, chosen first. */
		initialWorkspaceId: string | null;
		/** Hands the new plaintext to the tab, which shows it once. */
		reveal: RevealToken;
		/** The tab's step-up, which outlives this form: it closes as soon as the token is there. */
		stepUp: StepUp;
		onCancel: () => void;
	};

	let { settings, workspaces, initialWorkspaceId, reveal, stepUp, onCancel }: Props = $props();

	const SUBMIT_ID = 'api-token-submit';
	const DAY_MS = 24 * 60 * 60 * 1000;
	const DEFAULT_PRESET: ApiTokenPresetId = 'read_only';

	const client = useQueryClient();
	const createMutation = createCreateApiTokenMutation((issued) => reveal(issued));

	function presetScopes(id: ApiTokenPresetId): ApiTokenScope[] {
		return settings.presets.find((preset) => preset.id === id)?.scopes ?? [];
	}

	function disabledFor(workspaceId: string) {
		const workspace = workspaces.find((item) => item.id === workspaceId);
		return workspace ? disabledScopes(settings, workspace.role) : {};
	}

	// The form starts from the props once; later changes to them do not reset what was chosen.
	// The least the token needs: "Baca saja", trimmed to what the role allows.
	const initial = untrack(() => {
		const open = workspaces.filter(isWorkspaceOpen);
		const id =
			open.find((item) => item.id === initialWorkspaceId)?.id ??
			open[0]?.id ??
			workspaces[0]?.id ??
			'';
		return {
			workspaceId: id,
			scopes: allowedSelection(presetScopes(DEFAULT_PRESET), disabledFor(id)),
			expiryDays: settings.defaultExpiryDays
		};
	});
	let name = $state('');
	let workspaceId = $state(initial.workspaceId);
	let chosen = $state<ApiTokenScope[]>(initial.scopes);
	let expiryDays = $state(initial.expiryDays);
	let errors = $state<CreateErrorView>({ refresh: null });

	const workspace = $derived(workspaces.find((item) => item.id === workspaceId) ?? null);
	const disabled = $derived(workspace ? disabledScopes(settings, workspace.role) : {});
	// The role can drop while the form is open; a scope it lost must not stay checked and be sent.
	const selected = $derived(allowedSelection(chosen, disabled));
	const activePreset = $derived(matchingPreset(settings, selected));
	const expiryDate = $derived(formatDate(new Date(Date.now() + expiryDays * DAY_MS).toISOString()));
	/** From the first try until the last one, with the step-up in between. */
	let busy = $state(false);
	const roleSentenceId = 'api-token-role-reason';

	$effect(() => {
		void tick().then(() => document.getElementById('api-token-name')?.focus());
	});

	function changeWorkspace() {
		errors = { ...errors, workspace: undefined, scopes: undefined };
		chosen =
			selected.length > 0 ? selected : allowedSelection(presetScopes(DEFAULT_PRESET), disabled);
	}

	function choosePreset(id: ApiTokenPresetId) {
		errors = { ...errors, scopes: undefined };
		chosen = presetScopes(id);
	}

	function toggleScope(scope: ApiTokenScope, checked: boolean) {
		errors = { ...errors, scopes: undefined };
		chosen = checked ? [...selected, scope] : selected.filter((item) => item !== scope);
	}

	function presetDisabled(id: ApiTokenPresetId): boolean {
		return presetScopes(id).some((scope) => disabled[scope]);
	}

	async function focusFirstProblem(view: CreateErrorView) {
		await tick();
		const target = view.name
			? 'api-token-name'
			: view.workspace
				? 'api-token-workspace'
				: view.scopes
					? `api-token-scope-${settings.scopes.find(({ scope }) => !disabled[scope])?.scope ?? ''}`
					: view.expiry
						? `api-token-expiry-${expiryDays}`
						: view.form
							? 'api-token-form-error'
							: null;
		if (target) document.getElementById(target)?.focus();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const problem: CreateErrorView = {
			name: nameProblem(name) ?? undefined,
			scopes: selected.length === 0 ? COPY.scopesRequired : undefined,
			refresh: null
		};
		if (problem.name || problem.scopes) {
			errors = problem;
			await focusFirstProblem(problem);
			return;
		}
		errors = { refresh: null };
		const input = {
			name: name.trim(),
			workspace_id: workspaceId,
			scopes: settings.scopes.map(({ scope }) => scope).filter((scope) => selected.includes(scope)),
			expires_in_days: expiryDays
		};
		busy = true;
		try {
			await stepUp.run(() => createMutation.mutateAsync(input));
			busy = false;
		} catch (error) {
			busy = false;
			if (error instanceof StepUpCancelledError) {
				await tick();
				document.getElementById(SUBMIT_ID)?.focus();
				return;
			}
			const view = createErrorView(error);
			errors = view;
			// A refused scope means the role changed since the list was read.
			if (view.refresh === 'workspaces') {
				void client.invalidateQueries({ queryKey: queryKeys.workspaces.list });
			}
			await focusFirstProblem(view);
		}
	}
</script>

<LeaveGuard dirty={name.trim() !== ''} keepsInput={staysOnSettingsTab} />

<section
	aria-labelledby="api-token-form-title"
	class="surface-card flex flex-col gap-5 p-4 sm:p-6"
	data-testid="create-api-token"
>
	<h2 id="api-token-form-title" class="font-sans text-base font-semibold text-foreground">
		{COPY.formTitle}
	</h2>

	<form class="flex flex-col gap-5" novalidate onsubmit={submit}>
		<FormField
			id="api-token-name"
			label={COPY.nameLabel}
			bind:value={name}
			autocomplete="off"
			spellcheck={false}
			hint={COPY.nameHint}
			error={errors.name}
			oninput={() => (errors = { ...errors, name: undefined })}
		/>

		<div class="flex flex-col gap-1.5">
			<label for="api-token-workspace" class="text-sm font-medium text-foreground">
				{COPY.workspaceLabel}
			</label>
			<select
				id="api-token-workspace"
				class="control-input"
				bind:value={workspaceId}
				onchange={changeWorkspace}
				aria-invalid={errors.workspace ? 'true' : undefined}
				aria-describedby={errors.workspace
					? 'api-token-workspace-error'
					: 'api-token-workspace-hint'}
			>
				{#each workspaces as option (option.id)}
					<option value={option.id} disabled={!isWorkspaceOpen(option)}>
						{workspaceOptionLabel(option)}
					</option>
				{/each}
			</select>
			{#if errors.workspace}
				<p id="api-token-workspace-error" class="text-xs text-error-base">{errors.workspace}</p>
			{:else}
				<p id="api-token-workspace-hint" class="text-xs text-foreground/70">{COPY.workspaceHint}</p>
			{/if}
		</div>

		<fieldset
			class="flex flex-col gap-3"
			aria-describedby={errors.scopes ? 'api-token-scopes-error' : undefined}
		>
			<legend class="mb-1.5 text-sm font-medium text-foreground">{COPY.scopesLabel}</legend>

			<!-- Presets fill the checkboxes; the checkboxes stay the truth. -->
			<div class="flex flex-wrap gap-2" role="group" aria-label={COPY.presetsLabel}>
				{#each settings.presets as preset (preset.id)}
					<Button
						variant="secondary"
						size="sm"
						class={cn(
							activePreset === preset.id && 'border-primary bg-primary-50 text-primary-dark'
						)}
						aria-pressed={activePreset === preset.id}
						disabled={presetDisabled(preset.id)}
						aria-describedby={presetDisabled(preset.id) ? roleSentenceId : undefined}
						onclick={() => choosePreset(preset.id)}
					>
						{preset.label}
					</Button>
				{/each}
			</div>

			<ul class="flex flex-col gap-1">
				{#each settings.scopes as { scope } (scope)}
					{@const reason = disabled[scope]}
					{@const hint = reason ?? SCOPE_HINTS[scope]}
					<li>
						<!-- The whole row is the label, so the target is the row, not the 24 px box. -->
						<label
							class={cn(
								'flex items-start gap-3 rounded-control px-2 py-2 max-lg:py-2.5',
								reason ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-background-soft'
							)}
						>
							<input
								id="api-token-scope-{scope}"
								type="checkbox"
								class="size-6 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:bg-background-soft"
								checked={selected.includes(scope)}
								disabled={Boolean(reason)}
								aria-describedby={hint ? `api-token-scope-${scope}-hint` : undefined}
								onchange={(event) => toggleScope(scope, event.currentTarget.checked)}
							/>
							<span class="flex min-w-0 flex-col gap-0.5">
								<span class={cn('text-sm font-medium', reason ? 'text-muted' : 'text-foreground')}>
									{SCOPE_LABELS[scope]}
								</span>
								{#if hint}
									<span id="api-token-scope-{scope}-hint" class="text-xs text-foreground/70">
										{hint}
									</span>
								{/if}
							</span>
						</label>
					</li>
				{/each}
			</ul>
			{#if workspace && Object.keys(disabled).length > 0}
				<p id={roleSentenceId} class="sr-only">{COPY.scopeDisabled(roleWord(workspace.role))}</p>
			{/if}
			{#if errors.scopes}
				<p id="api-token-scopes-error" class="text-xs text-error-base" role="alert">
					{errors.scopes}
				</p>
			{/if}
		</fieldset>

		<fieldset class="flex flex-col gap-1.5" aria-describedby="api-token-expiry-hint">
			<legend class="mb-1.5 text-sm font-medium text-foreground">{COPY.expiryLabel}</legend>
			<div class="flex flex-wrap gap-2">
				{#each settings.expiryDays as days (days)}
					<label
						class={cn(
							'inline-flex min-h-control-md cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-medium max-lg:min-h-control-lg',
							expiryDays === days
								? 'border-primary bg-primary-50 text-primary-dark'
								: 'border-border-strong text-foreground hover:bg-background-soft'
						)}
					>
						<input
							id="api-token-expiry-{days}"
							type="radio"
							name="api-token-expiry"
							value={days}
							bind:group={expiryDays}
							class="size-4 text-primary"
						/>
						{COPY.expiryOption(days)}
					</label>
				{/each}
			</div>
			{#if errors.expiry}
				<p id="api-token-expiry-hint" class="text-xs text-error-base">{errors.expiry}</p>
			{:else}
				<p id="api-token-expiry-hint" class="text-xs text-foreground/70">
					{COPY.expiryHint(expiryDate)}
				</p>
			{/if}
		</fieldset>

		{#if errors.form}
			<p
				id="api-token-form-error"
				tabindex="-1"
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground focus:outline-none"
				data-testid="api-token-form-error"
			>
				{errors.form}
			</p>
		{/if}

		<div class="flex flex-wrap gap-2">
			<Button id={SUBMIT_ID} type="submit" disabled={busy} aria-busy={busy}>
				{busy ? COPY.creating : COPY.create}
			</Button>
			<Button variant="ghost" disabled={busy} onclick={onCancel}>{COPY.cancel}</Button>
		</div>
	</form>
</section>
