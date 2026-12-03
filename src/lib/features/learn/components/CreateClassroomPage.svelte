<script lang="ts">
	// Every link here comes from routes.ts, which resolves it.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import { toast } from 'svelte-sonner';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FocusedPageLayout from '$lib/components/layout/templates/FocusedPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import { buttonClasses } from '$lib/components/ui/button-classes';
	import FormField from '$lib/components/ui/FormField.svelte';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { limitsWorkspaceId } from '$lib/features/workspaces/presentation';
	import { createWorkspaceLimitsQuery } from '$lib/features/workspaces/queries';
	import { createCreateClassroomMutation } from '../mutations';
	import {
		ARCHIVE_DAYS_DEFAULT,
		ARCHIVE_DAYS_MAX,
		ARCHIVE_DAYS_MIN,
		CLASSROOM_NAME_MAX_LENGTH,
		ENDS_AT_MAX_DAYS,
		LEARN_COPY,
		canCreateClassroom,
		classroomQuota,
		dateInputValue,
		endOfDayIso,
		learnEnabled,
		learnErrorMessage,
		serverFieldErrors,
		validateClassroomForm,
		type ClassroomFormErrors
	} from '../presentation';
	import { classroomHref, classroomsHref } from '../routes';

	const workspaces = useActiveWorkspace();
	const active = $derived(workspaces.active);
	const limitsQuery = createWorkspaceLimitsQuery(
		() => limitsWorkspaceId(active),
		() => ({ enabled: Boolean(active) })
	);
	const limits = $derived(limitsQuery.data);
	const quota = $derived(classroomQuota(limits));
	const enabled = $derived(learnEnabled(limits));
	const allowed = $derived(active?.type === 'team' && canCreateClassroom(active.role));

	const createMutation = createCreateClassroomMutation();

	// The date input works in the browser's days: tomorrow at the earliest, a year out at the latest.
	const today = new Date();
	const minDate = dateInputValue(new Date(today.getTime() + 24 * 60 * 60 * 1000));
	const maxDate = dateInputValue(new Date(today.getTime() + (ENDS_AT_MAX_DAYS - 1) * 86_400_000));

	let name = $state('');
	let endsOn = $state('');
	let archiveDays = $state<number | null>(ARCHIVE_DAYS_DEFAULT);
	let asksStudentNumber = $state(false);
	const fields = () => JSON.stringify([name, endsOn, archiveDays, asksStudentNumber]);
	/** What the form opened with, to tell whether leaving would lose anything. */
	const openedWith = fields();
	const hasInput = $derived(fields() !== openedWith);
	let errors = $state<ClassroomFormErrors>({});
	let formError = $state<string | null>(null);
	// `isPending` flips a tick after mutate(), too late for a double click.
	let submitting = false;

	const FIELD_IDS: Record<keyof ClassroomFormErrors, string> = {
		name: 'classroom-name',
		ends_at: 'classroom-ends',
		archive_days: 'classroom-archive'
	};

	function focusFirstError() {
		const first = (Object.keys(FIELD_IDS) as (keyof ClassroomFormErrors)[]).find(
			(field) => errors[field]
		);
		if (first) document.getElementById(FIELD_IDS[first])?.focus();
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting || !active) return;
		formError = null;
		errors = validateClassroomForm({ name, endsOn, archiveDays });
		if (Object.keys(errors).length > 0) {
			focusFirstError();
			return;
		}

		submitting = true;
		try {
			const classroom = await createMutation.mutateAsync({
				workspaceId: active.id,
				payload: {
					name: name.trim(),
					ends_at: endOfDayIso(endsOn) ?? '',
					archive_days: archiveDays ?? ARCHIVE_DAYS_DEFAULT,
					asks_student_number: asksStudentNumber
				}
			});
			toast.success(`Kelas ${classroom.name} dibuat.`);
			await goto(classroomHref(classroom.id));
		} catch (error) {
			errors = serverFieldErrors(error);
			if (Object.keys(errors).length > 0) focusFirstError();
			else {
				formError = learnErrorMessage(
					error,
					'create',
					'Kelas belum dibuat. Muat ulang halaman, lalu coba lagi.'
				);
			}
		} finally {
			submitting = false;
		}
	}
</script>

<LeaveGuard dirty={hasInput} />

<FocusedPageLayout>
	<a
		href={classroomsHref()}
		class="inline-flex min-h-control-sm w-fit items-center gap-1.5 rounded-control text-sm font-medium text-foreground/70 hover:text-foreground max-lg:min-h-control-lg"
	>
		<ArrowLeft size={16} aria-hidden="true" />
		Semua kelas
	</a>

	{#if !workspaces.isSettled || (active && limitsQuery.isPending)}
		<div class="skeleton h-96 w-full" role="status" aria-label="Memuat formulir kelas"></div>
	{:else if !enabled}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title={LEARN_COPY.disabledTitle}
			description={LEARN_COPY.disabledBody}
		/>
	{:else if !allowed}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title="Kamu belum bisa membuat kelas"
			description="Kelas dibuat di workspace tim oleh pemilik atau anggotanya. Pilih workspace tim lewat pemilih workspace."
		/>
	{:else if quota && quota.max === 0}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title={LEARN_COPY.closedTitle}
			description={LEARN_COPY.closedBody}
		/>
	{:else if quota?.reached}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title="Batas kelas tercapai"
			description={`Workspace ini sudah punya ${quota.current} dari ${quota.max} kelas. Hapus kelas yang tidak dipakai, atau minta admin Sakala menaikkan batasnya.`}
		/>
	{:else}
		<section
			class="surface-card flex flex-col gap-5 p-4 sm:p-6"
			aria-labelledby="create-classroom-title"
			data-testid="create-classroom-form"
		>
			<div class="flex flex-col gap-1">
				<h2 id="create-classroom-title" class="font-display text-xl font-semibold text-foreground">
					{LEARN_COPY.create}
				</h2>
				<p class="text-sm text-foreground/70">
					Peserta bergabung lewat tautan kelas, yang dibuat setelah ini.
				</p>
			</div>

			<form class="flex flex-col gap-5" novalidate onsubmit={handleSubmit}>
				<FormField
					id={FIELD_IDS.name}
					label="Nama kelas"
					bind:value={name}
					placeholder="Pemrograman Web A"
					hint={`Terlihat oleh peserta. Paling panjang ${CLASSROOM_NAME_MAX_LENGTH} karakter.`}
					error={errors.name}
					autocomplete="off"
					required
					oninput={() => (errors = { ...errors, name: undefined })}
				/>

				<div class="space-y-1.5">
					<label for={FIELD_IDS.ends_at} class="block text-sm font-medium text-foreground">
						Tanggal selesai
					</label>
					<input
						id={FIELD_IDS.ends_at}
						type="date"
						bind:value={endsOn}
						min={minDate}
						max={maxDate}
						required
						aria-invalid={errors.ends_at ? 'true' : undefined}
						aria-describedby={errors.ends_at ? 'classroom-ends-error' : 'classroom-ends-hint'}
						class="control-input"
						oninput={() => (errors = { ...errors, ends_at: undefined })}
					/>
					{#if errors.ends_at}
						<p id="classroom-ends-error" class="text-xs text-error-base">{errors.ends_at}</p>
					{:else}
						<p id="classroom-ends-hint" class="text-xs text-foreground/70">
							Setelah tanggal ini peserta baru tidak bisa bergabung.
						</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<label for={FIELD_IDS.archive_days} class="block text-sm font-medium text-foreground">
						Masa arsip (hari)
					</label>
					<input
						id={FIELD_IDS.archive_days}
						type="number"
						inputmode="numeric"
						min={ARCHIVE_DAYS_MIN}
						max={ARCHIVE_DAYS_MAX}
						step="1"
						bind:value={archiveDays}
						aria-invalid={errors.archive_days ? 'true' : undefined}
						aria-describedby={errors.archive_days
							? 'classroom-archive-error'
							: 'classroom-archive-hint'}
						class="control-input max-w-40"
						oninput={() => (errors = { ...errors, archive_days: undefined })}
					/>
					{#if errors.archive_days}
						<p id="classroom-archive-error" class="text-xs text-error-base">
							{errors.archive_days}
						</p>
					{:else}
						<p id="classroom-archive-hint" class="text-xs text-foreground/70">
							Lama data peserta disimpan setelah kelas selesai, {ARCHIVE_DAYS_MIN} sampai {ARCHIVE_DAYS_MAX}
							hari.
						</p>
					{/if}
				</div>

				<div class="flex items-start gap-3">
					<input
						id="classroom-nim"
						type="checkbox"
						bind:checked={asksStudentNumber}
						aria-describedby="classroom-nim-hint"
						class="size-6 shrink-0 cursor-pointer"
					/>
					<div class="flex flex-col gap-0.5">
						<label for="classroom-nim" class="cursor-pointer text-sm font-medium text-foreground">
							Minta NIM saat bergabung
						</label>
						<p id="classroom-nim-hint" class="text-xs text-foreground/70">
							NIM terlihat oleh pengajar dan mentor kelas.
						</p>
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
					{#if formError}
						<p
							role="alert"
							class="mr-auto w-full rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
							data-testid="create-classroom-error"
						>
							{formError}
						</p>
					{/if}
					<a href={classroomsHref()} class={buttonClasses('ghost', 'md', '')}>Batal</a>
					<Button
						type="submit"
						disabled={createMutation.isPending}
						aria-busy={createMutation.isPending}
						data-testid="submit-create-classroom"
					>
						{#if createMutation.isPending}
							<CircleNotch
								size={16}
								weight="bold"
								class="animate-spin motion-reduce:animate-none"
								aria-hidden="true"
							/>
						{/if}
						{LEARN_COPY.create}
					</Button>
				</div>
			</form>
		</section>
	{/if}
</FocusedPageLayout>
