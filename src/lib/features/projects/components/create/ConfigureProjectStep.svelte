<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
	import CircleNotchIcon from 'phosphor-svelte/lib/CircleNotchIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import { ApiError, getErrorMessage, getFieldError } from '$lib/api/errors';
	import type { PilotLimits } from '$lib/api/resources/pilot-limits';
	import type { StoreProjectRequest } from '$lib/api/resources/projects';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { PANEL_COPY } from '$lib/components/panel/panel';
	import ToggleField from '$lib/components/ui/ToggleField.svelte';
	import { getCreateProjectContext } from '$lib/features/projects/create/createProjectContext';
	import {
		buildConfigurationSchema,
		createProjectFormSchema,
		type CreateProjectFieldErrors
	} from '../../validation/createProjectSchema';
	import { createRepositoryBranchesQuery, type BranchSource } from '../../githubQueries';
	import { formatPilotRuntime, isProjectQuotaReached } from '../../presentation';
	import { createDomainPreviewQuery } from '../../queries';
	import {
		AUTO_DEPLOY_HELP,
		AUTO_DEPLOY_UNAVAILABLE_HELP,
		BUILD_COMMAND_HELP,
		DETECTED_PLACEHOLDER,
		PORT_HELP,
		RELEASE_COMMAND_DOCS_URL,
		RELEASE_COMMAND_EXAMPLE,
		RELEASE_COMMAND_HELP,
		RELEASE_COMMAND_LABEL,
		RELEASE_COMMAND_PLACEHOLDER,
		ROOT_DIRECTORY_HELP,
		ROOT_DIRECTORY_PLACEHOLDER,
		SETTINGS_FIELD_HINTS as HINTS,
		SETTINGS_LEARN_COPY as LEARN,
		START_COMMAND_HELP,
		WIZARD_CONFIGURE_COPY as COPY
	} from '../../build-help';
	import type { CreateIntent } from '../../create/createProjectState.svelte';
	import BranchCombobox from './BranchCombobox.svelte';
	import PilotQuotaNotice from './PilotQuotaNotice.svelte';
	import StarterExampleNotice from './StarterExampleNotice.svelte';
	import WizardEnvEditor from './WizardEnvEditor.svelte';
	import WizardStepFooter from './WizardStepFooter.svelte';

	type Props = {
		onSubmit: (payload: StoreProjectRequest, intent: CreateIntent) => void;
		onRepositoryChange: () => void;
		isSubmitting?: boolean;
		apiErrors?: CreateProjectFieldErrors;
		pilotLimits?: PilotLimits;
		reconnectUrl?: string | null;
		/** Where the project goes, with that workspace's quota. Without it, the quota line alone. */
		workspacePicker?: Snippet;
	};

	let {
		onSubmit,
		onRepositoryChange,
		isSubmitting = false,
		apiErrors = {},
		pilotLimits,
		reconnectUrl = null,
		workspacePicker
	}: Props = $props();

	const wizard = getCreateProjectContext();

	/** The API cuts the list of an installation's branches at 100, a public repository's it does not. */
	const INSTALLATION_BRANCH_LIMIT = 100;
	const PREVIEW_DEBOUNCE_MS = 300;

	let formEl = $state<HTMLFormElement>();
	let envEditor = $state<WizardEnvEditor>();
	let submitted = $state(false);
	let nameTouched = $state(false);

	const isGithub = $derived(wizard.repositorySource === 'github');
	const repo = $derived(wizard.selectedRepository);

	const branchSource = $derived.by<BranchSource | null>(() => {
		if (!repo) return null;
		if (isGithub && wizard.selectedInstallationId) {
			return {
				kind: 'installation',
				installationId: wizard.selectedInstallationId,
				repositoryId: repo.id
			};
		}
		return isGithub ? null : { kind: 'public', repositoryUrl: wizard.gitRepositoryUrl };
	});
	const branchesQuery = createRepositoryBranchesQuery(() => branchSource);

	// A pasted `.../tree/<branch>` address picks that branch once the list can confirm it.
	$effect(() => {
		const fetched = branchesQuery.data;
		if (fetched) wizard.applyBranchHint(fetched);
	});

	// The default branch is a fact from the repository, even when the list failed or was cut off.
	const branchOptions = $derived.by(() => {
		const fetched = branchesQuery.data ?? [];
		const known = repo?.default_branch;
		return known && !fetched.includes(known) ? [known, ...fetched] : fetched;
	});
	const branchesCutOff = $derived(
		isGithub && (branchesQuery.data?.length ?? 0) >= INSTALLATION_BRANCH_LIMIT
	);
	const branchesInactive = $derived(
		branchesQuery.error instanceof ApiError && branchesQuery.error.status === 409
	);
	const branchesErrorMessage = $derived.by(() => {
		if (!branchesQuery.isError) return null;
		const fallback = repo?.default_branch
			? `Yang terpilih sekarang branch default repository, ${repo.default_branch}.`
			: 'Coba muat ulang daftarnya.';
		if (branchesInactive) {
			return `Instalasi GitHub ini sudah tidak aktif, jadi daftar branch tidak bisa dimuat. ${fallback}`;
		}
		const message =
			getFieldError(branchesQuery.error, 'repository_url') ??
			getErrorMessage(branchesQuery.error, 'Daftar branch belum bisa dimuat.');
		return `${message} ${fallback}`;
	});

	const repositoryPayload = $derived.by(() => {
		const numericId = Number(repo?.id);
		if (isGithub && wizard.selectedInstallationId && numericId > 0) {
			return {
				type: 'github_installation' as const,
				installation_id: wizard.selectedInstallationId,
				repository_id: numericId
			};
		}
		return {
			type: 'public_url' as const,
			url: isGithub ? (repo?.clone_url?.replace(/\.git$/, '') ?? '') : wizard.gitRepositoryUrl
		};
	});

	const basicsResult = $derived(
		createProjectFormSchema.safeParse({
			name: wizard.projectName,
			branch: wizard.selectedBranch,
			repository: repositoryPayload
		})
	);
	const configurationResult = $derived(
		buildConfigurationSchema.safeParse({
			configured_port: wizard.configuredPort,
			build_command: wizard.buildCommand,
			start_command: wizard.startCommand,
			release_command: wizard.releaseCommand,
			root_directory: wizard.rootDirectory
		})
	);
	const clientErrors = $derived({
		...(basicsResult.success ? {} : basicsResult.error.flatten().fieldErrors),
		...(configurationResult.success ? {} : configurationResult.error.flatten().fieldErrors)
	} as Partial<Record<keyof CreateProjectFieldErrors, string[]>>);

	function fieldError(field: keyof CreateProjectFieldErrors, touched = submitted) {
		return (touched ? clientErrors[field]?.[0] : undefined) ?? apiErrors[field];
	}

	// Open when coming back to this step with something filled in, and whenever a field in it is wrong.
	let advancedOpen = $state(
		Boolean(
			wizard.configuredPort ||
			wizard.buildCommand ||
			wizard.startCommand ||
			wizard.releaseCommand ||
			wizard.rootDirectory
		)
	);
	const hasAdvancedError = $derived(
		Boolean(
			fieldError('configured_port') ||
			fieldError('build_command') ||
			fieldError('start_command') ||
			fieldError('release_command') ||
			fieldError('root_directory')
		)
	);
	const advancedVisible = $derived(advancedOpen || hasAdvancedError);

	let debouncedName = $state('');
	$effect(() => {
		const name = wizard.projectName;
		const timer = setTimeout(() => (debouncedName = name), PREVIEW_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	});
	const previewQuery = createDomainPreviewQuery(() => debouncedName);
	const previewIsCurrent = $derived(debouncedName === wizard.projectName);
	// A reserved name answers 422 on `name`. It is the only message here the user can act on.
	const previewNameError = $derived(getFieldError(previewQuery.error, 'name'));
	const nameError = $derived(fieldError('name', submitted || nameTouched) ?? previewNameError);

	const previewText = $derived.by(() => {
		if (!wizard.projectName.trim()) return 'Isi nama proyek untuk melihat domainnya.';
		if (!previewIsCurrent || previewQuery.isFetching) return 'Memeriksa domain...';
		if (previewQuery.data) return previewQuery.data.domain;
		if (previewNameError) return 'Nama ini tidak bisa dipakai.';
		return 'Domain belum bisa dipratinjau.';
	});

	const atQuota = $derived(isProjectQuotaReached(pilotLimits?.quotas));

	async function focusFirstError() {
		await tick();
		formEl?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}

	// Enter in a field submits the form without a submitter, which means the primary action.
	let submittedIntent = $state<CreateIntent>('deploy');

	function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		const submitter = event.submitter as HTMLButtonElement | null;
		submittedIntent = submitter?.value === 'create' ? 'create' : 'deploy';

		const envReady = envEditor?.flushDraft() ?? true;
		if (!envReady || !basicsResult.success || !configurationResult.success || previewNameError) {
			void focusFirstError();
			return;
		}

		const { name, branch, repository } = basicsResult.data;
		const configuration = configurationResult.data;

		onSubmit(
			{
				name,
				branch,
				repository,
				...(configuration.configured_port !== null && {
					configured_port: configuration.configured_port
				}),
				...(configuration.build_command && { build_command: configuration.build_command }),
				...(configuration.start_command && { start_command: configuration.start_command }),
				...(configuration.release_command && { release_command: configuration.release_command }),
				...(configuration.root_directory && { root_directory: configuration.root_directory }),
				...(isGithub && wizard.autoDeploy && { auto_deploy: true })
			},
			submittedIntent
		);
	}

	$effect(() => {
		if (Object.keys(apiErrors).length > 0) void focusFirstError();
	});
</script>

{#snippet learnRow(term: string, explanation: string)}
	<div>
		<dt class="font-medium text-foreground">{term}</dt>
		<dd>{explanation}</dd>
	</div>
{/snippet}

<form bind:this={formEl} class="mt-3 flex flex-col gap-4" onsubmit={handleSubmit} novalidate>
	<div>
		<h2 tabindex="-1" data-step-heading class="text-xl outline-none">Persiapan deployment</h2>
		<p class="text-sm text-foreground/70">{COPY.lead}</p>
	</div>

	{#if wizard.starterExample}
		<StarterExampleNotice example={wizard.starterExample} />
	{/if}

	{#if workspacePicker}
		{@render workspacePicker()}
	{:else}
		<PilotQuotaNotice limits={pilotLimits} compact />
	{/if}

	{#if apiErrors.general}
		<div
			class="flex items-start gap-3 rounded-control border border-error/30 bg-error/10 p-4 text-error-dark"
			role="alert"
		>
			<WarningCircleIcon class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
			<div class="text-sm">
				<p class="font-semibold">Gagal membuat proyek</p>
				<p class="mt-0.5">{apiErrors.general}</p>
			</div>
		</div>
	{/if}

	<Card class="flex flex-col gap-1 rounded-control">
		<div
			class="flex w-full flex-wrap items-center justify-between gap-x-2 rounded-control border border-border bg-background px-4 py-1"
		>
			<p class="min-w-0 font-mono font-medium wrap-anywhere">
				{repo?.full_name || wizard.gitRepositoryUrl || 'Repository'}
			</p>
			<Button variant="link" onclick={onRepositoryChange}>Ganti repository</Button>
		</div>

		{#if fieldError('repository', true)}
			<p class="mt-1 px-1 text-sm text-error-dark">{fieldError('repository', true)}</p>
		{/if}

		<div class="flex w-full flex-col gap-2 py-3">
			<FormField
				id="project-name"
				label="Nama proyek"
				bind:value={wizard.projectName}
				error={nameError}
				hint={COPY.nameHint}
				oninput={() => (nameTouched = true)}
			/>
			<div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs" aria-live="polite">
				<span>Domain preview:</span>
				<span
					data-testid="domain-preview"
					class="rounded-control border border-border bg-muted/10 px-1.5 py-0.5 font-mono wrap-anywhere text-foreground"
				>
					{previewText}
				</span>
			</div>
			{#if previewQuery.data && previewIsCurrent}
				<p class="text-xs text-foreground/70">
					Domain belum dipesan, jadi bisa berbeda kalau keburu dipakai proyek lain.
				</p>
			{/if}
		</div>

		<div class="flex w-full flex-col gap-2 py-3">
			<label for="project-branch" class="text-sm font-medium text-foreground">Branch</label>
			{#key branchSource}
				<BranchCombobox
					id="project-branch"
					value={wizard.selectedBranch}
					branches={branchOptions}
					loading={branchesQuery.isPending}
					allowOther={branchesCutOff}
					invalid={Boolean(fieldError('branch'))}
					describedBy={fieldError('branch') ? 'project-branch-error' : undefined}
					onValueChange={(branch) => (wizard.selectedBranch = branch)}
				/>
			{/key}
			{#if fieldError('branch')}
				<p id="project-branch-error" class="text-sm text-error-dark">{fieldError('branch')}</p>
			{/if}
			{#if branchesErrorMessage}
				<div class="flex flex-wrap items-center gap-2 text-sm" role="alert">
					<p class="min-w-0 flex-1 basis-60">{branchesErrorMessage}</p>
					{#if branchesInactive}
						<Button variant="secondary" externalHref={reconnectUrl ?? undefined} sameTab>
							Hubungkan ulang GitHub
						</Button>
					{:else}
						<Button variant="secondary" onclick={() => branchesQuery.refetch()}>Coba lagi</Button>
					{/if}
				</div>
			{:else if branchesCutOff}
				<p class="text-xs text-foreground/70">
					Daftar ini berisi {INSTALLATION_BRANCH_LIMIT} branch pertama. Kalau branch-mu tidak ada, ketik
					namanya lengkap.
				</p>
			{/if}
		</div>

		<WizardEnvEditor bind:this={envEditor} />

		{#if isGithub}
			<ToggleField
				title="Auto-deploy"
				description={HINTS.autoDeploy}
				checked={wizard.autoDeploy}
				onToggle={() => (wizard.autoDeploy = !wizard.autoDeploy)}
			/>
		{:else}
			<p class="py-3 text-sm text-foreground/70">{AUTO_DEPLOY_UNAVAILABLE_HELP}</p>
		{/if}
		<!-- The full auto-deploy rule and the pilot's resources: rarely needed, one click away. -->
		{#if isGithub || pilotLimits}
			<div class="pb-3">
				<LearnMore topic={isGithub ? COPY.learnAutoDeploy : COPY.learnPilot}>
					{#if isGithub}<p>{AUTO_DEPLOY_HELP}</p>{/if}
					{#if pilotLimits}<p>{formatPilotRuntime(pilotLimits)}</p>{/if}
				</LearnMore>
			</div>
		{/if}
		<!-- Automatic detection fills these in. They only open by themselves when one needs fixing. -->
		<div class="border-t border-border pt-3">
			<button
				type="button"
				class="flex min-h-control-lg w-full cursor-pointer items-center justify-between gap-2 rounded-control text-left text-sm font-semibold text-foreground lg:min-h-control-md"
				aria-expanded={advancedVisible}
				aria-controls="wizard-advanced"
				onclick={() => (advancedOpen = !advancedVisible)}
			>
				<span>Pengaturan lanjutan</span>
				<CaretDownIcon
					class={advancedVisible ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'}
					aria-hidden="true"
				/>
			</button>
			<p class="text-sm text-foreground/70">{COPY.advancedLead}</p>
			<div id="wizard-advanced" class="mt-3 flex-col gap-5 {advancedVisible ? 'flex' : 'hidden'}">
				<div>
					<FormField
						id="project-port"
						label="Port (opsional)"
						bind:value={wizard.configuredPort}
						inputmode="numeric"
						placeholder={DETECTED_PLACEHOLDER}
						error={fieldError('configured_port')}
						hint={HINTS.portNew}
					/>
				</div>
				<div>
					<FormField
						id="project-build-command"
						label="Build command (opsional)"
						bind:value={wizard.buildCommand}
						placeholder={DETECTED_PLACEHOLDER}
						spellcheck={false}
						error={fieldError('build_command')}
						hint={HINTS.buildCommand}
						inputClass="font-mono"
					/>
				</div>
				<div>
					<FormField
						id="project-start-command"
						label="Start command (opsional)"
						bind:value={wizard.startCommand}
						placeholder={DETECTED_PLACEHOLDER}
						spellcheck={false}
						error={fieldError('start_command')}
						hint={HINTS.startCommand}
						inputClass="font-mono"
					/>
				</div>
				<div>
					<FormField
						id="project-release-command"
						label={`${RELEASE_COMMAND_LABEL} (opsional)`}
						bind:value={wizard.releaseCommand}
						placeholder={RELEASE_COMMAND_PLACEHOLDER}
						spellcheck={false}
						error={fieldError('release_command')}
						hint={HINTS.releaseCommand}
						inputClass="font-mono"
					/>
				</div>
				<div>
					<FormField
						id="project-root-directory"
						label="Root directory (opsional)"
						bind:value={wizard.rootDirectory}
						placeholder={ROOT_DIRECTORY_PLACEHOLDER}
						spellcheck={false}
						error={fieldError('root_directory')}
						hint={HINTS.rootDirectory}
						inputClass="font-mono"
					/>
				</div>
				<LearnMore topic={COPY.learnFields}>
					<dl class="flex flex-col gap-2">
						{@render learnRow(LEARN.emptyTerm, LEARN.empty)}
						{@render learnRow('Port', PORT_HELP)}
						{@render learnRow('Build command', BUILD_COMMAND_HELP)}
						{@render learnRow('Start command', START_COMMAND_HELP)}
						{@render learnRow(
							RELEASE_COMMAND_LABEL,
							`${RELEASE_COMMAND_HELP} ${RELEASE_COMMAND_EXAMPLE}`
						)}
						{@render learnRow('Root directory', ROOT_DIRECTORY_HELP)}
					</dl>
					<a
						href={RELEASE_COMMAND_DOCS_URL}
						target="_blank"
						rel="external noopener noreferrer"
						class="inline-flex min-h-6 items-center self-start font-medium text-primary-dark underline underline-offset-2"
						>{LEARN.releaseGuide}<span class="sr-only">&nbsp;{PANEL_COPY.newTab}</span></a
					>
				</LearnMore>
			</div>
		</div>
	</Card>

	<WizardStepFooter>
		<Button
			variant="secondary"
			size="lg"
			class="w-full sm:w-auto"
			type="submit"
			value="create"
			disabled={isSubmitting || atQuota}
			aria-busy={isSubmitting && submittedIntent === 'create'}
		>
			{#if isSubmitting && submittedIntent === 'create'}
				<CircleNotchIcon
					class="size-5 animate-spin motion-reduce:animate-none"
					aria-hidden="true"
				/>
				<span>Membuat proyek...</span>
			{:else}
				<span>Buat tanpa deploy</span>
			{/if}
		</Button>
		<Button
			size="lg"
			class="w-full sm:w-auto"
			type="submit"
			value="deploy"
			disabled={isSubmitting || atQuota}
			aria-busy={isSubmitting && submittedIntent === 'deploy'}
		>
			{#if isSubmitting && submittedIntent === 'deploy'}
				<CircleNotchIcon
					class="size-5 animate-spin motion-reduce:animate-none"
					aria-hidden="true"
				/>
				<span>Membuat proyek...</span>
			{:else}
				<span>Buat dan deploy</span>
			{/if}
		</Button>
	</WizardStepFooter>
</form>
