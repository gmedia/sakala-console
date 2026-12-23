<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { getFieldError } from '$lib/api/errors';
	import type {
		AbuseCategory,
		AbuseSeverity,
		RecordAbuseReport
	} from '$lib/api/resources/admin/abuse-reports';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { AbuseReportIcon } from '$lib/components/icons';
	import FocusedPageLayout from '$lib/components/layout/templates/FocusedPageLayout.svelte';
	import { createPilotLimitsQuery } from '$lib/features/projects/queries';
	import {
		ABUSE_CATEGORY_OPTIONS,
		ABUSE_COPY,
		ABUSE_DESCRIPTION_MAX,
		ABUSE_SEVERITY_OPTIONS,
		abuseReportsEnabled,
		describeAbuseProblem,
		reportedUrlProblem
	} from '../../abuse';
	import { createRequestKey } from '../../idempotency';
	import { createRecordAbuseReportMutation } from '../../mutations';
	import AdminError from '../AdminError.svelte';
	import AdminPageHeader from '../AdminPageHeader.svelte';
	import ProjectPicker from '../abuse/ProjectPicker.svelte';
	import type { PickerItem } from '../abuse/SearchPicker.svelte';

	const limitsQuery = createPilotLimitsQuery();
	const enabled = $derived(abuseReportsEnabled(limitsQuery.data));
	const mutation = createRecordAbuseReportMutation();
	const requestKey = createRequestKey();

	const SOURCES = [
		{ value: 'email', label: 'Email yang masuk' },
		{ value: 'admin', label: 'Temuan sendiri' }
	] as const;

	let source = $state<(typeof SOURCES)[number]['value']>('email');
	let url = $state('');
	let project = $state.raw<PickerItem | null>(null);
	let category = $state('');
	let severity = $state('');
	let description = $state('');
	let reporterEmail = $state('');
	let reporterName = $state('');

	let attempted = $state(false);
	let submitting = $state(false);
	let saved = $state(false);
	let error = $state.raw<unknown>(null);
	let form = $state<HTMLFormElement | null>(null);

	const dirty = $derived(
		!saved &&
			Boolean(
				url || project || category || severity || description || reporterEmail || reporterName
			)
	);
	const fromEmail = $derived(source === 'email');

	const problems = $derived({
		target_url: url.trim()
			? reportedUrlProblem(url)
			: project
				? null
				: 'Isi alamatnya, atau pilih proyeknya di bawah.',
		category: category ? null : 'Pilih kategorinya.',
		description:
			description.length > ABUSE_DESCRIPTION_MAX
				? `Isi laporan paling panjang ${ABUSE_DESCRIPTION_MAX} karakter.`
				: null
	});
	const shown = (field: keyof typeof problems) =>
		(attempted ? problems[field] : null) ?? getFieldError(error, field) ?? null;
	const serverFields = [
		'target_url',
		'category',
		'description',
		'project_id',
		'reporter_email',
		'reporter_name'
	];
	const generalError = $derived(
		error && !serverFields.some((field) => getFieldError(error, field))
			? describeAbuseProblem(error, { safeToRepeat: true }).message
			: null
	);

	async function focusFirstProblem() {
		await tick();
		form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		attempted = true;
		error = null;
		if (Object.values(problems).some(Boolean)) return focusFirstProblem();

		const report: RecordAbuseReport = {
			source,
			category: category as AbuseCategory,
			...(severity ? { severity: severity as AbuseSeverity } : {}),
			...(url.trim() ? { target_url: url.trim() } : {}),
			...(project ? { project_id: project.id } : {}),
			...(description.trim() ? { description: description.trim() } : {}),
			...(fromEmail && reporterEmail.trim() ? { reporter_email: reporterEmail.trim() } : {}),
			...(fromEmail && reporterName.trim() ? { reporter_name: reporterName.trim() } : {})
		};
		submitting = true;
		try {
			const created = await mutation.mutateAsync({ report, idempotencyKey: requestKey(report) });
			saved = true;
			toast.success(`Laporan ${created.report.reference} dicatat.`);
			// The guard reads `dirty` from the page as rendered.
			await tick();
			await goto(resolve(`/admin/abuse/${created.report.id}`));
		} catch (caught) {
			error = caught;
			await focusFirstProblem();
		} finally {
			submitting = false;
		}
	}
</script>

<LeaveGuard {dirty} description="Laporan yang belum disimpan akan hilang." />

<AdminPageHeader
	title="Catat laporan"
	crumbs={[{ label: ABUSE_COPY.title, href: resolve('/admin/abuse') }, { label: 'Catat laporan' }]}
/>

{#if limitsQuery.isPending}
	<div class="skeleton h-64 w-full" role="status" aria-label="Sedang memuat"></div>
{:else if limitsQuery.isError && !limitsQuery.data}
	<AdminError
		error={limitsQuery.error}
		what="setelan laporan"
		onRetry={() => limitsQuery.refetch()}
	/>
{:else if !enabled}
	<EmptyState icon={AbuseReportIcon} title={ABUSE_COPY.off} description={ABUSE_COPY.offText} />
{:else}
	<FocusedPageLayout>
		<form
			bind:this={form}
			onsubmit={submit}
			novalidate
			autocomplete="off"
			class="surface-card flex min-w-0 flex-col gap-5 p-4 sm:p-6"
		>
			<fieldset class="flex flex-col gap-1">
				<legend class="mb-1 text-sm font-medium text-foreground">Asal laporan</legend>
				{#each SOURCES as option (option.value)}
					<label class="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
						<input
							type="radio"
							name="report-source"
							class="size-5"
							value={option.value}
							bind:group={source}
						/>
						{option.label}
					</label>
				{/each}
			</fieldset>

			<FormField
				id="report-url"
				label="Alamat yang dilaporkan"
				bind:value={url}
				spellcheck={false}
				autocapitalize="none"
				autocomplete="off"
				hint="Proyeknya dicari otomatis dari alamat ini."
				error={shown('target_url')}
				inputClass="font-mono"
			/>
			<ProjectPicker
				id="report-project"
				legend="Proyek, kalau sudah tahu"
				selected={project}
				onSelect={(item) => (project = item)}
				error={getFieldError(error, 'project_id') ?? null}
			/>
			{#if project}
				<Button variant="link" class="self-start" onclick={() => (project = null)}
					>Batalkan pilihan proyek</Button
				>
			{/if}

			<div class="grid gap-5 sm:grid-cols-2">
				<div class="space-y-1.5">
					<label for="report-category" class="block text-sm font-medium text-foreground"
						>Kategori</label
					>
					<select
						id="report-category"
						class="control-input cursor-pointer pr-9"
						bind:value={category}
						aria-invalid={shown('category') ? 'true' : undefined}
						aria-describedby={shown('category') ? 'report-category-error' : undefined}
					>
						<option value="">Pilih kategori</option>
						{#each ABUSE_CATEGORY_OPTIONS as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
					{#if shown('category')}
						<p id="report-category-error" class="text-xs text-error-base">{shown('category')}</p>
					{/if}
				</div>
				<div class="space-y-1.5">
					<label for="report-severity" class="block text-sm font-medium text-foreground"
						>Keparahan <span class="font-normal text-foreground/70">(opsional)</span></label
					>
					<select
						id="report-severity"
						class="control-input cursor-pointer pr-9"
						bind:value={severity}
					>
						<option value="">Belum dinilai</option>
						{#each ABUSE_SEVERITY_OPTIONS as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				</div>
			</div>

			<div class="space-y-1.5">
				<label for="report-description" class="block text-sm font-medium text-foreground"
					>Isi laporan <span class="font-normal text-foreground/70">(opsional)</span></label
				>
				<textarea
					id="report-description"
					rows="5"
					bind:value={description}
					aria-invalid={shown('description') ? 'true' : undefined}
					aria-describedby="report-description-status"
					class="control-input resize-y"></textarea>
				<p id="report-description-status" class="flex justify-between gap-3 text-xs">
					<span class="text-error-base">{shown('description') ?? ''}</span>
					<span class="shrink-0 text-muted">{description.length}/{ABUSE_DESCRIPTION_MAX}</span>
				</p>
			</div>

			{#if fromEmail}
				<div class="flex flex-col gap-5" data-testid="reporter-fields">
					<FormField
						id="report-reporter-email"
						label="Email pelapor (opsional)"
						type="email"
						bind:value={reporterEmail}
						autocomplete="off"
						hint="Hanya admin yang melihat nama dan emailnya."
						error={getFieldError(error, 'reporter_email')}
					/>
					<FormField
						id="report-reporter-name"
						label="Nama pelapor (opsional)"
						bind:value={reporterName}
						autocomplete="off"
						error={getFieldError(error, 'reporter_name')}
					/>
				</div>
			{/if}

			{#if generalError}
				<p
					role="alert"
					class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-error"
				>
					{generalError}
				</p>
			{/if}
			<div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<Button variant="secondary" href={resolve('/admin/abuse')}>Batal</Button>
				<Button type="submit" disabled={submitting}>
					{submitting ? 'Menyimpan...' : 'Simpan laporan'}
				</Button>
			</div>
		</form>
	</FocusedPageLayout>
{/if}
