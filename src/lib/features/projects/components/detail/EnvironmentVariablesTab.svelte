<script lang="ts">
	import Key from 'phosphor-svelte/lib/Key';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import { tick } from 'svelte';
	import Eye from 'phosphor-svelte/lib/Eye';
	import EyeSlash from 'phosphor-svelte/lib/EyeSlash';
	import Check from 'phosphor-svelte/lib/Check';
	import X from 'phosphor-svelte/lib/X';
	import Plus from 'phosphor-svelte/lib/Plus';
	import ClipboardText from 'phosphor-svelte/lib/ClipboardText';
	import FileText from 'phosphor-svelte/lib/FileText';
	import { page } from '$app/state';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';
	import { ApiError, getErrorMessage } from '$lib/api/errors';
	import { createEnvironmentVariablesQuery, createProjectQuery } from '../../queries';
	import {
		createAddEnvironmentVariableMutation,
		createDeleteEnvironmentVariableMutation,
		createUpdateEnvironmentVariableMutation
	} from '../../mutations';
	import { REDEPLOY_REQUIRED_COPY, VARIABLES_PAGE_COPY } from '../../presentation';
	import type { EnvironmentVariable } from '../../type';
	import { getEnvironmentVariableValue } from '../../api';
	import { ENV_KEY_REGEX, normalizeEnvKey } from '../../validation/environmentVariable';
	import DeleteEnvConfirmModal from './DeleteEnvConfirmModal.svelte';
	import EnvKey from './EnvKey.svelte';
	import VariableBuildHint from './VariableBuildHint.svelte';
	import RedeployRequiredNotice from './RedeployRequiredNotice.svelte';
	import EnvImportPanel, { type EnvExampleSource } from '../../env-import/EnvImportPanel.svelte';
	import { SUGGESTION_COPY } from '../../env-suggestions/presentation';
	import { VARIABLES_ANCHORS } from '../../settings-anchors';
	import { applyEnvImport } from '../../env-import/apply-env-import';
	import { looksLikeEnvFile } from '../../env-import/parse-env-text';
	import type { EnvImportPlan } from '../../env-import/plan-env-import';
	import { useProjectAccess } from '$lib/features/workspaces/access.svelte';
	import ProjectDatabaseVariables from '$lib/features/databases/components/ProjectDatabaseVariables.svelte';
	import { overriddenNames } from '$lib/features/databases/project-variables';
	import ProjectBucketVariables from '$lib/features/buckets/components/ProjectBucketVariables.svelte';
	import { overriddenBucketNames } from '$lib/features/buckets/project-variables';
	import ProjectValkeySection from '$lib/features/valkeys/components/ProjectValkeySection.svelte';
	import { overriddenValkeyNames } from '$lib/features/valkeys/project-variables';

	let { projectId }: { projectId: string } = $props();

	// Queries & Mutations
	const query = createEnvironmentVariablesQuery(() => projectId);
	const addMutation = createAddEnvironmentVariableMutation();
	const deleteMutation = createDeleteEnvironmentVariableMutation();
	const updateMutation = createUpdateEnvironmentVariableMutation();
	const projectQuery = createProjectQuery(() => projectId);
	// A viewer reads keys and plain values; the API refuses secret values and every change.
	const access = useProjectAccess(() => projectQuery.data);

	// Project variables that take the place of a value from the attached database.
	const overridesDatabase = $derived(overriddenNames(projectQuery.data?.databases));
	// And the ones that take the place of a value from the attached bucket.
	const overridesBucket = $derived(overriddenBucketNames(projectQuery.data?.buckets));
	const projectKeys = $derived(query.data ? new Set(query.data.map((env) => env.key)) : undefined);
	// And the ones that take the place of a value from the attached Valkey store.
	const overridesValkey = $derived(overriddenValkeyNames(projectQuery.data?.valkeys));
	// Names with their visible values, so the Valkey section can tell what Laravel still needs.
	const projectValues = $derived(
		query.data
			? new Map(query.data.map((env) => [env.key, env.is_secret ? null : (env.value ?? null)]))
			: undefined
	);

	// Local State
	let revealedValues = $state<Record<number, string>>({});
	const visibleIds = new SvelteSet<number>();
	const loadingRevealIds = new SvelteSet<number>();
	const revealErrors = new SvelteMap<number, string>();

	let isAdding = $state(false);
	let newKey = $state('');
	let newValue = $state('');
	// Secret unless the user says otherwise, the same default as the API.
	let newIsSecret = $state(true);
	let keyError = $state('');
	let valueError = $state('');
	let formError = $state('');

	let deletingEnv = $state<{ id: number; key: string } | null>(null);
	let deleteError = $state('');

	let editingEnv = $state<EnvironmentVariable | null>(null);
	let editValue = $state('');
	let editIsSecret = $state(true);
	let editValueError = $state('');
	let editFormError = $state('');
	let editValueInput = $state<HTMLInputElement>();

	let keyInput = $state<HTMLInputElement>();
	let valueInput = $state<HTMLInputElement>();
	let addButton = $state<HTMLButtonElement>();

	function clearFormErrors() {
		keyError = '';
		valueError = '';
		formError = '';
	}

	// Handlers
	async function toggleReveal(id: number) {
		revealErrors.delete(id);

		if (visibleIds.has(id)) {
			visibleIds.delete(id);
			return;
		}

		if (revealedValues[id] !== undefined) {
			visibleIds.add(id);
			return;
		}

		try {
			loadingRevealIds.add(id);
			const res = await getEnvironmentVariableValue(projectId, id);
			revealedValues[id] = res.data.value;
			visibleIds.add(id);
		} catch (error) {
			revealErrors.set(
				id,
				getErrorMessage(
					error,
					'Nilai variabel belum bisa diambil. Muat ulang halaman, lalu tampilkan lagi.'
				)
			);
		} finally {
			loadingRevealIds.delete(id);
		}
	}

	function handleKeyInput(e: Event) {
		const target = e.target as HTMLInputElement;
		newKey = normalizeEnvKey(target.value);
		keyError = '';
		formError = '';
	}

	function handleValueInput() {
		valueError = '';
		formError = '';
	}

	async function handleOpenAdd() {
		isAdding = true;
		clearFormErrors();
		await tick();
		keyInput?.focus();
	}

	async function handleCancelAdd() {
		newKey = '';
		newValue = '';
		newIsSecret = true;
		clearFormErrors();
		isAdding = false;
		await tick();
		addButton?.focus();
	}

	function validateForm(key: string, value: string): boolean {
		clearFormErrors();

		if (!key) {
			keyError = 'Isi nama variabel, misalnya DATABASE_URL.';
		} else if (!ENV_KEY_REGEX.test(key)) {
			keyError = 'Nama variabel harus diawali huruf atau underscore, misalnya APP_ENV.';
		} else if (query.data?.some((env) => env.key === key)) {
			keyError = `Variabel ${key} sudah ada. Pakai tombol Ubah di barisnya untuk mengganti nilainya.`;
		}

		if (!value) valueError = 'Isi nilai variabel. Aplikasi membacanya saat redeploy berikutnya.';

		return !keyError && !valueError;
	}

	// `isPending` updates a tick after mutate(), which is too late for a double click.
	let saving = false;
	let deleting = false;

	function handleSave(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;

		const trimmedKey = newKey.trim();
		const trimmedVal = newValue.trim();

		if (!validateForm(trimmedKey, trimmedVal)) {
			if (keyError) keyInput?.focus();
			else valueInput?.focus();
			return;
		}

		saving = true;
		addMutation.mutate(
			{
				projectId,
				data: {
					key: trimmedKey,
					value: trimmedVal,
					is_secret: newIsSecret
				}
			},
			{
				onSuccess: () => {
					toast.success(`Variabel ${trimmedKey} disimpan.`);
					void handleCancelAdd();
				},
				onError: (err) => {
					if (err instanceof ApiError && err.isValidationError) {
						keyError = err.errors.key?.[0] ?? '';
						valueError = err.errors.value?.[0] ?? '';
						if (keyError || valueError) return;
					}
					formError = getErrorMessage(
						err,
						'Variabel belum tersimpan. Muat ulang halaman, lalu simpan lagi.'
					);
				},
				onSettled: () => {
					saving = false;
				}
			}
		);
	}

	function handleFormKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !addMutation.isPending) {
			event.preventDefault();
			void handleCancelAdd();
		}
	}

	async function handleOpenEdit(env: EnvironmentVariable) {
		editingEnv = env;
		editValue = env.value ?? '';
		editIsSecret = env.is_secret;
		editValueError = '';
		editFormError = '';
		await tick();
		editValueInput?.focus();
	}

	async function handleCancelEdit() {
		const id = editingEnv?.id;
		editingEnv = null;
		await tick();
		if (id !== undefined) document.getElementById(`env-edit-button-${id}`)?.focus();
	}

	// `isPending` updates a tick after mutate(), which is too late for a double click.
	let updating = false;

	function handleSaveEdit(event: SubmitEvent) {
		event.preventDefault();
		if (!editingEnv || updating) return;

		const env = editingEnv;
		const value = editValue.trim();
		// A secret's value is never sent to the browser, so empty here means "keep the current one".
		const keepsValue = env.is_secret && !value;

		if (!value && !keepsValue) {
			editValueError = 'Isi nilai variabel. Aplikasi membacanya saat redeploy berikutnya.';
			editValueInput?.focus();
			return;
		}
		if (keepsValue && editIsSecret === env.is_secret) {
			void handleCancelEdit();
			return;
		}

		updating = true;
		editValueError = '';
		editFormError = '';
		updateMutation.mutate(
			{
				projectId,
				id: env.id,
				data: { ...(keepsValue ? {} : { value }), is_secret: editIsSecret }
			},
			{
				onSuccess: () => {
					// What was revealed before may no longer be the current value.
					delete revealedValues[env.id];
					visibleIds.delete(env.id);
					toast.success(`Perubahan ${env.key} disimpan.`);
					void handleCancelEdit();
				},
				onError: (err) => {
					if (err instanceof ApiError && err.isValidationError) {
						editValueError = err.errors.value?.[0] ?? '';
						if (editValueError) return;
					}
					editFormError = getErrorMessage(
						err,
						'Perubahan variabel belum tersimpan. Muat ulang halaman, lalu simpan lagi.'
					);
				},
				onSettled: () => {
					updating = false;
				}
			}
		);
	}

	function handleEditKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !updateMutation.isPending) {
			event.preventDefault();
			void handleCancelEdit();
		}
	}

	function handlePromptDelete(env: { id: number; key: string }) {
		deleteError = '';
		deletingEnv = env;
	}

	function handleCloseDelete() {
		deleteError = '';
		deletingEnv = null;
	}

	function handleConfirmDelete() {
		if (!deletingEnv || deleting) return;
		const { id: envId, key: envKey } = deletingEnv;
		deleting = true;
		deleteError = '';

		deleteMutation.mutate(
			{ projectId, id: envId },
			{
				onSuccess: () => {
					visibleIds.delete(envId);
					loadingRevealIds.delete(envId);
					revealErrors.delete(envId);
					delete revealedValues[envId];
					deletingEnv = null;
					toast.success(`Variabel ${envKey} dihapus.`);
				},
				onError: (err) => {
					deleteError = getErrorMessage(
						err,
						'Variabel belum terhapus. Muat ulang halaman, lalu hapus lagi.'
					);
				},
				onSettled: () => {
					deleting = false;
				}
			}
		);
	}

	let importOpen = $state(false);
	let importText = $state('');
	/** What the paste area holds now, which the panel reports as it is edited. */
	let pastedText = $state('');
	let importing = $state(false);
	let importError = $state('');
	let importButton = $state<HTMLElement | null>();
	let envExampleButton = $state<HTMLElement | null>();
	/** The panel reads the repository's .env.example instead of pasted text. */
	let importFromExample = $state(false);

	// Only an inspection that read the file has entries; an older API or agent sends none.
	const envExampleSource = $derived.by<EnvExampleSource | null>(() => {
		const project = projectQuery.data;
		const example = project?.inspection?.env_example;
		if (!project || !example?.entries.length) return null;
		return {
			file: example.file,
			entries: example.entries,
			truncated: example.truncated,
			publicUrl: project.public_url ?? null,
			databaseProvided: (project.databases?.length ?? 0) > 0
		};
	});

	function openImport(text = '') {
		importText = text;
		pastedText = text;
		importError = '';
		isAdding = false;
		importFromExample = false;
		importOpen = true;
	}

	function openEnvExample() {
		importError = '';
		isAdding = false;
		importFromExample = true;
		importOpen = true;
	}

	async function closeImport() {
		const fromExample = importFromExample;
		importOpen = false;
		importFromExample = false;
		await tick();
		(fromExample ? envExampleButton : importButton)?.focus();
	}

	// A link from the overview's next step (`#isi-dari-env-example`) opens the suggestions once.
	let openedFromLink = false;
	$effect(() => {
		if (openedFromLink || access.readOnly || !envExampleSource) return;
		if (page.url.hash !== `#${VARIABLES_ANCHORS.envExample}`) return;
		openedFromLink = true;
		openEnvExample();
	});

	/** A whole .env pasted into the name field opens the import instead of becoming one name. */
	function handleKeyPaste(event: ClipboardEvent) {
		const text = event.clipboardData?.getData('text') ?? '';
		if (!looksLikeEnvFile(text)) return;
		event.preventDefault();
		newKey = '';
		openImport(text);
	}

	async function handleImport(plan: EnvImportPlan) {
		if (importing) return;
		importing = true;
		importError = '';
		const ids = new Map(query.data?.map((env) => [env.key, env.id]) ?? []);
		try {
			const { saved, failures } = await applyEnvImport(plan, {
				add: (env) =>
					addMutation.mutateAsync({
						projectId,
						data: { key: env.key, value: env.value, is_secret: env.isSecret }
					}),
				overwrite: (env) =>
					updateMutation.mutateAsync({
						projectId,
						id: ids.get(env.key) as number,
						data: { value: env.value, is_secret: env.isSecret }
					})
			});
			for (const env of plan.toOverwrite) {
				const id = ids.get(env.key);
				if (id === undefined) continue;
				delete revealedValues[id];
				visibleIds.delete(id);
			}
			if (failures.length > 0) {
				importError = `${saved} variabel tersimpan. Belum tersimpan: ${failures
					.map((failure) => `${failure.key} (${failure.message})`)
					.join('; ')}`;
				return;
			}
			toast.success(`${saved} variabel disimpan. Redeploy supaya aplikasimu membacanya.`);
			void closeImport();
		} catch (error) {
			importError = getErrorMessage(
				error,
				'Variabel belum tersimpan. Muat ulang halaman, lalu simpan lagi.'
			);
		} finally {
			importing = false;
		}
	}

	const inputClass = 'control-input min-w-0';
</script>

<!-- The list template: the variables across the full width, the project's facts in its header. -->
<!--
	A pasted .env not imported yet, or a variable being typed, is lost by leaving the tab. The
	.env.example suggestions are not asked about: they come back from the repository.
-->
<LeaveGuard
	dirty={(importOpen && !importFromExample && pastedText.trim() !== '') ||
		(isAdding && (newKey.trim() !== '' || newValue.trim() !== ''))}
/>

<ListPageLayout>
	<div class="flex w-full min-w-0 flex-col">
		{#if access.readOnly}
			<p class="mb-4 text-sm text-muted" data-testid="env-read-only">
				{VARIABLES_PAGE_COPY.readOnly}
			</p>
		{/if}

		{#if projectQuery.data?.redeploy_required && !access.readOnly}
			<div class="mb-4 flex flex-col gap-2">
				<RedeployRequiredNotice
					project={projectQuery.data}
					message={REDEPLOY_REQUIRED_COPY.variables}
				/>
			</div>
		{/if}

		<div class="@container w-full rounded-control border border-border bg-surface">
			{#if query.isLoading}
				<div class="p-6 text-center text-sm text-muted">Memuat environment variables...</div>
			{:else if query.isError}
				<div class="p-6 text-center text-sm text-error">
					Gagal memuat data environment variables.
				</div>
			{:else if query.data}
				{#if query.data.length === 0 && !isAdding}
					<EmptyState
						icon={Key}
						title="Belum ada variabel"
						description="Isi kalau aplikasimu membaca nilai dari environment, misalnya DATABASE_URL. Isi file .env bisa ditempel sekaligus."
						class="border-none py-8 sm:py-8"
					/>
				{:else}
					<ul class="flex w-full flex-col divide-y divide-border">
						{#each query.data as env (env.id)}
							<!-- One line from 42rem up: the name with its badges, the value, then the actions. -->
							<li
								class="grid min-h-12 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 px-4 py-2 @2xl:grid-cols-[14.5rem_minmax(0,1fr)_auto_auto] @2xl:gap-x-4 @2xl:px-6 @2xl:py-1"
							>
								<span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
									<span class="min-w-0 font-mono text-sm font-semibold text-foreground">
										<EnvKey name={env.key} />
									</span>
									{#if env.is_secret}
										<Badge tone="neutral">{VARIABLES_PAGE_COPY.secret}</Badge>
									{/if}
									{#if overridesDatabase.has(env.key)}
										<span data-testid="env-overrides-database"
											><Badge tone="warning">Menimpa database</Badge></span
										>
									{/if}
									{#if overridesBucket.has(env.key)}
										<span data-testid="env-overrides-bucket"
											><Badge tone="warning">Menimpa bucket</Badge></span
										>
									{/if}
									{#if overridesValkey.has(env.key)}
										<span data-testid="env-overrides-valkey"
											><Badge tone="warning">Menimpa Valkey</Badge></span
										>
									{/if}
								</span>

								<span
									class="col-span-3 row-start-2 flex h-7 min-w-0 items-center @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1 @2xl:h-10"
								>
									{#if !env.is_secret}
										<span class="truncate font-mono text-sm text-foreground/70 select-all">
											{env.value ?? ''}
										</span>
									{:else if visibleIds.has(env.id)}
										<span class="truncate font-mono text-sm text-foreground/70 select-all">
											{revealedValues[env.id] ?? ''}
										</span>
									{:else}
										<span
											class="truncate font-mono text-sm text-muted select-none"
											aria-label="Nilai disembunyikan"
											role="img"
										>
											••••••••••••
										</span>
									{/if}
								</span>

								<span class="flex shrink-0 items-center gap-1 @2xl:col-start-3">
									{#if env.is_secret && !access.readOnly}
										<Button
											variant="ghost"
											size="icon"
											onclick={() => toggleReveal(env.id)}
											disabled={loadingRevealIds.has(env.id)}
											aria-pressed={visibleIds.has(env.id)}
											aria-label={`${visibleIds.has(env.id) ? 'Sembunyikan' : 'Tampilkan'} nilai ${env.key}`}
											title={visibleIds.has(env.id) ? 'Sembunyikan nilai' : 'Tampilkan nilai'}
										>
											{#if loadingRevealIds.has(env.id)}
												<CircleNotch size={20} weight="bold" class="animate-spin text-primary" />
											{:else if visibleIds.has(env.id)}
												<EyeSlash size={24} weight="regular" />
											{:else}
												<Eye size={24} weight="regular" />
											{/if}
										</Button>
									{/if}

									{#if !access.readOnly}
										<Button
											variant="ghost"
											size="sm"
											id={`env-edit-button-${env.id}`}
											onclick={() => handleOpenEdit(env)}
											aria-label={`Ubah ${env.key}`}
										>
											Ubah
										</Button>
									{/if}
								</span>

								{#if !access.readOnly}
									<Button
										variant="ghost"
										size="sm"
										class="text-error-dark hover:text-error-dark"
										onclick={() => handlePromptDelete(env)}
										disabled={deleteMutation.isPending}
										aria-label={`Hapus ${env.key}`}
									>
										Hapus
									</Button>
								{/if}

								{#if revealErrors.has(env.id)}
									<p role="alert" class="col-span-full text-xs text-error-dark">
										{revealErrors.get(env.id)}
									</p>
								{/if}

								{#if editingEnv?.id === env.id}
									<!-- Esc is a shortcut; the Batal button stays the accessible path. -->
									<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
									<form
										onsubmit={handleSaveEdit}
										onkeydown={handleEditKeydown}
										novalidate
										aria-label={`Ubah ${env.key}`}
										class="col-span-full mt-2 rounded-control bg-primary-50/50 p-3"
									>
										<label for="env-edit-value" class="text-xs font-medium text-foreground">
											Nilai baru
										</label>
										<input
											bind:this={editValueInput}
											bind:value={editValue}
											oninput={() => (editValueError = '')}
											id="env-edit-value"
											type="text"
											placeholder={env.is_secret
												? 'Kosongkan untuk mempertahankan nilai'
												: 'Isi nilai'}
											autocomplete="off"
											spellcheck="false"
											aria-invalid={editValueError ? 'true' : undefined}
											aria-describedby={editValueError ? 'env-edit-value-error' : undefined}
											class="{inputClass} mt-1 {editValueError
												? 'border-error-dark focus:border-error-dark'
												: 'border-border-strong focus:border-primary'}"
										/>
										{#if editValueError}
											<p id="env-edit-value-error" class="mt-1 text-xs text-error-dark">
												{editValueError}
											</p>
										{/if}

										<label class="mt-3 flex min-h-6 items-center gap-2 text-sm">
											<input type="checkbox" bind:checked={editIsSecret} class="size-4" />
											{VARIABLES_PAGE_COPY.secretLabel}
										</label>

										{#if editFormError}
											<p role="alert" class="mt-2 text-xs text-error-dark">
												{editFormError}
											</p>
										{/if}

										<VariableBuildHint
											id="env-edit-build-hint"
											class="mt-3"
											project={projectQuery.data}
											keys={[env.key]}
										/>

										<div class="mt-3 flex justify-end gap-2">
											<Button variant="ghost" onclick={handleCancelEdit}>Batal</Button>
											<Button
												type="submit"
												disabled={updateMutation.isPending}
												aria-describedby="env-edit-build-hint"
											>
												{updateMutation.isPending ? 'Menyimpan...' : 'Simpan perubahan'}
											</Button>
										</div>
									</form>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			{/if}

			{#if isAdding}
				<!-- Esc is a shortcut; the Batal button stays the accessible path. -->
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<form
					onsubmit={handleSave}
					onkeydown={handleFormKeydown}
					novalidate
					aria-label="Tambah variabel"
					class="w-full rounded-b-control border-t border-border bg-primary-50/50 p-4 @2xl:px-6"
				>
					<div class="flex flex-col gap-3 @2xl:flex-row @2xl:items-start">
						<div class="flex min-w-0 flex-col gap-1 @2xl:w-58 @2xl:shrink-0">
							<label for="env-new-key" class="text-xs font-medium text-foreground">
								Nama variabel
							</label>
							<input
								bind:this={keyInput}
								id="env-new-key"
								type="text"
								placeholder="NAMA_VARIABEL"
								value={newKey}
								oninput={handleKeyInput}
								onpaste={handleKeyPaste}
								autocomplete="off"
								spellcheck="false"
								aria-invalid={keyError ? 'true' : undefined}
								aria-describedby={keyError ? 'env-new-key-error' : undefined}
								class="{inputClass} uppercase placeholder:normal-case {keyError
									? 'border-error-dark focus:border-error-dark'
									: 'border-border-strong focus:border-primary'}"
							/>
							{#if keyError}
								<p id="env-new-key-error" class="text-xs text-error-dark">
									{keyError}
								</p>
							{/if}
						</div>

						<div class="flex min-w-0 flex-1 flex-col gap-1">
							<label for="env-new-value" class="text-xs font-medium text-foreground"> Nilai </label>
							<input
								bind:this={valueInput}
								id="env-new-value"
								type="text"
								placeholder="Isi nilai"
								bind:value={newValue}
								oninput={handleValueInput}
								autocomplete="off"
								spellcheck="false"
								aria-invalid={valueError ? 'true' : undefined}
								aria-describedby={valueError ? 'env-new-value-error' : undefined}
								class="{inputClass} {valueError
									? 'border-error-dark focus:border-error-dark'
									: 'border-border-strong focus:border-primary'}"
							/>
							{#if valueError}
								<p id="env-new-value-error" class="text-xs text-error-dark">
									{valueError}
								</p>
							{/if}
						</div>

						<div class="flex shrink-0 items-center justify-end gap-2 @2xl:pt-6.5">
							<Button
								size="icon"
								type="submit"
								disabled={addMutation.isPending}
								aria-label="Simpan"
								aria-describedby="env-new-build-hint"
								title="Simpan"
							>
								{#if addMutation.isPending}
									<CircleNotch size={20} weight="bold" class="animate-spin" />
								{:else}
									<Check size={24} weight="bold" />
								{/if}
							</Button>

							<Button
								variant="ghost"
								size="icon"
								onclick={handleCancelAdd}
								aria-label="Batal"
								title="Batal"
							>
								<X size={24} weight="regular" />
							</Button>
						</div>
					</div>

					<label class="mt-3 flex min-h-6 items-center gap-2 text-sm">
						<input type="checkbox" bind:checked={newIsSecret} class="size-4" />
						{VARIABLES_PAGE_COPY.secretLabel}
					</label>
					<VariableBuildHint
						id="env-new-build-hint"
						class="mt-2"
						project={projectQuery.data}
						keys={[newKey.trim()]}
					/>

					{#if formError}
						<p role="alert" class="mt-2 text-xs text-error-dark">{formError}</p>
					{/if}
				</form>
			{/if}
		</div>

		{#if isAdding}
			<p class="mt-3 text-xs text-foreground/70">{VARIABLES_PAGE_COPY.addHint}</p>
		{/if}

		{#if importOpen && !access.readOnly}
			<div class="mt-4" id={VARIABLES_ANCHORS.envExample}>
				<EnvImportPanel
					existingKeys={query.data?.map((env) => env.key) ?? []}
					envExample={importFromExample && envExampleSource ? envExampleSource : undefined}
					initialText={importText}
					onTextChange={(text) => (pastedText = text)}
					portNote={() => 'Ubah Port di tab Pengaturan kalau aplikasimu butuh port tertentu.'}
					confirmLabel={(count) => `Simpan ${count} variabel`}
					headingLevel={2}
					busy={importing}
					error={importError}
					confirmHint={importBuildHint}
					onApply={handleImport}
					onCancel={closeImport}
				/>
			</div>
		{:else if !isAdding && !access.readOnly}
			<!-- Under the list they add to, sized to their labels; full width on a phone, where they stack. -->
			<div class="mt-3 flex flex-wrap gap-2">
				<Button
					variant="secondary"
					class="w-full sm:w-auto"
					bind:ref={addButton}
					onclick={handleOpenAdd}
				>
					<Plus size={18} aria-hidden="true" />
					<span>Tambah variabel</span>
				</Button>
				<Button
					variant="secondary"
					class="w-full sm:w-auto"
					bind:ref={importButton}
					onclick={() => openImport()}
				>
					<ClipboardText size={18} aria-hidden="true" />
					<span>Tempel dari .env</span>
				</Button>
				{#if envExampleSource}
					<Button
						variant="secondary"
						class="w-full sm:w-auto"
						bind:ref={envExampleButton}
						onclick={openEnvExample}
					>
						<FileText size={18} aria-hidden="true" />
						<span>{SUGGESTION_COPY.tabAction}</span>
					</Button>
				{/if}
			</div>
		{/if}

		{#if projectQuery.data}
			<ProjectDatabaseVariables project={projectQuery.data} readOnly={access.readOnly} />
			<ProjectBucketVariables
				project={projectQuery.data}
				readOnly={access.readOnly}
				{projectKeys}
			/>
			<ProjectValkeySection
				project={projectQuery.data}
				readOnly={access.readOnly}
				{projectValues}
			/>
		{/if}

		<!-- Said beside the import's save button, for the keys it is about to save. -->
		{#snippet importBuildHint(plan: EnvImportPlan, id: string)}
			<VariableBuildHint
				{id}
				project={projectQuery.data}
				keys={[...plan.toAdd, ...plan.toOverwrite].map((env) => env.key)}
			/>
		{/snippet}

		<DeleteEnvConfirmModal
			open={deletingEnv !== null}
			envKey={deletingEnv?.key ?? ''}
			project={projectQuery.data}
			isLoading={deleteMutation.isPending}
			error={deleteError}
			onConfirm={handleConfirmDelete}
			onClose={handleCloseDelete}
		/>
	</div>
</ListPageLayout>
