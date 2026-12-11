<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { toast } from 'svelte-sonner';
	import type { Assignment, AssignmentPayload } from '$lib/api/resources/assignments';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelHelp from '$lib/components/panel/PanelHelp.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import { buttonClasses } from '$lib/components/ui/button-classes';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import {
		ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
		ASSIGNMENT_FORM_COPY,
		ASSIGNMENT_TITLE_MAX_LENGTH,
		CHECK_PATH_DEFAULT,
		assignmentErrorMessage,
		assignmentServerErrors,
		dateTimeInputValue,
		localDateTimeToIso,
		templateRepository,
		validateAssignmentForm,
		type AssignmentFormErrors
	} from '../assignments';
	import {
		createCreateAssignmentMutation,
		createDeleteAssignmentMutation,
		createUpdateAssignmentMutation
	} from '../assignment-queries';
	import { classroomPhase, isTeacher } from '../presentation';
	import { assignmentHref, classroomAssignmentsHref } from '../routes';

	/**
	 * Creating or changing an assignment (design §7, form template). The rules are the API's, checked
	 * before sending so each message stands under its field; the API's answer is shown the same way.
	 */
	type Props = { classroom: Classroom; assignment?: Assignment };

	let { classroom, assignment }: Props = $props();

	const editing = $derived(Boolean(assignment));
	const allowed = $derived(isTeacher(classroom) && classroomPhase(classroom) === 'active');
	const backHref = $derived(
		assignment
			? assignmentHref(classroom.id, assignment.id)
			: classroomAssignmentsHref(classroom.id)
	);

	const createMutation = createCreateAssignmentMutation();
	const updateMutation = createUpdateAssignmentMutation();
	const deleteMutation = createDeleteAssignmentMutation();
	const saving = $derived(createMutation.isPending || updateMutation.isPending);

	// A week out at the end of the day is the usual due date; never after the class ends.
	function defaultDue(): string {
		const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
		const due = new Date(week.getFullYear(), week.getMonth(), week.getDate(), 23, 59);
		const end = new Date(classroom.ends_at);
		return dateTimeInputValue(due.getTime() > end.getTime() ? end : due);
	}

	// The form starts from the assignment once; later changes to it do not overwrite what is typed.
	const initial = untrack(() => assignment);
	let title = $state(initial?.title ?? '');
	let description = $state(initial?.description ?? '');
	let template = $state(initial?.template_repository ?? '');
	let checkPath = $state(initial?.check_path ?? CHECK_PATH_DEFAULT);
	let dueAt = $state(initial ? dateTimeInputValue(new Date(initial.due_at)) : defaultDue());
	let allowsLate = $state(initial?.allows_late ?? true);
	const fields = () => JSON.stringify([title, description, template, checkPath, dueAt, allowsLate]);
	/** What the form opened with, to tell whether leaving would lose anything. */
	const openedWith = fields();
	const hasInput = $derived(fields() !== openedWith);
	let errors = $state<AssignmentFormErrors>({});
	let formError = $state<string | null>(null);
	let submitting = false;

	const minDue = dateTimeInputValue(new Date());
	const maxDue = $derived(dateTimeInputValue(new Date(classroom.ends_at)));
	const parsedTemplate = $derived(templateRepository(template));

	const FIELD_IDS: Record<keyof AssignmentFormErrors, string> = {
		title: 'assignment-title',
		description: 'assignment-description',
		template_repository: 'assignment-template',
		check_path: 'assignment-check-path',
		due_at: 'assignment-due'
	};

	function focusFirstError() {
		const first = (Object.keys(FIELD_IDS) as (keyof AssignmentFormErrors)[]).find(
			(field) => errors[field]
		);
		if (first) document.getElementById(FIELD_IDS[first])?.focus();
	}

	function clear(field: keyof AssignmentFormErrors) {
		errors = { ...errors, [field]: undefined };
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		formError = null;
		errors = validateAssignmentForm(
			{ title, description, template, checkPath, dueAt },
			classroom.ends_at
		);
		if (Object.values(errors).some(Boolean)) {
			focusFirstError();
			return;
		}
		const payload: AssignmentPayload = {
			title: title.trim(),
			description: description.trim() ? description : null,
			template_repository: parsedTemplate.ok ? parsedTemplate.value : null,
			check_path: checkPath.trim() || CHECK_PATH_DEFAULT,
			due_at: localDateTimeToIso(dueAt) ?? '',
			allows_late: allowsLate
		};

		submitting = true;
		try {
			const saved = assignment
				? await updateMutation.mutateAsync({ id: assignment.id, payload })
				: await createMutation.mutateAsync({ classroomId: classroom.id, payload });
			toast.success(assignment ? 'Penugasan disimpan.' : `Penugasan ${saved.title} dibuat.`);
			await goto(assignmentHref(classroom.id, saved.id));
		} catch (error) {
			errors = assignmentServerErrors(error);
			if (Object.values(errors).some(Boolean)) focusFirstError();
			else formError = assignmentErrorMessage(error, 'save');
		} finally {
			submitting = false;
		}
	}

	let deleteOpen = $state(false);
	let deleteTrigger = $state<HTMLElement | null>(null);
	let deleteError = $state<string | null>(null);

	async function remove() {
		if (!assignment) return;
		deleteError = null;
		try {
			await deleteMutation.mutateAsync(assignment);
			deleteOpen = false;
			toast.success(`Penugasan ${assignment.title} dihapus.`);
			await goto(classroomAssignmentsHref(classroom.id));
		} catch (error) {
			deleteError = assignmentErrorMessage(error, 'delete');
		}
	}
</script>

{#snippet panel()}
	<PanelHelp>
		<LearnMore topic="cek otomatis" label="Cek otomatis">
			<p>
				Setiap kali deploy proyek peserta berhasil, Sakala membuka alamat proyek ditambah path cek.
				Jawaban 2xx dalam 10 detik berarti sehat. Redirect tidak diikuti, dan isi halaman tidak
				dibaca.
			</p>
			<p>Hasilnya status teknis, bukan nilai.</p>
		</LearnMore>
	</PanelHelp>
{/snippet}

{#snippet dangerZone()}
	<section
		class="flex min-w-0 flex-col gap-3 rounded-card border border-error/30 bg-surface p-4 sm:p-5"
		aria-labelledby="assignment-danger-title"
		data-testid="assignment-danger-zone"
	>
		<div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
			<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
				<h2 id="assignment-danger-title" class="text-base text-error-dark">Hapus penugasan</h2>
				<p class="text-sm text-foreground">Pengumpulan dan riwayat cek ikut dihapus.</p>
			</div>
			<Button
				variant="danger"
				size="sm"
				bind:ref={deleteTrigger}
				onclick={() => {
					deleteError = null;
					deleteOpen = true;
				}}
				data-testid="delete-assignment"
			>
				<Trash size={16} aria-hidden="true" />
				Hapus penugasan
			</Button>
		</div>
	</section>
{/snippet}

<LeaveGuard dirty={hasInput} />

<div class="flex flex-col gap-4">
	<a
		href={backHref}
		class="inline-flex min-h-control-sm w-fit items-center gap-1.5 rounded-control text-sm font-medium text-foreground/70 hover:text-foreground max-lg:min-h-control-lg"
	>
		<ArrowLeft size={16} aria-hidden="true" />
		{editing ? 'Kembali ke ringkasan' : 'Semua penugasan'}
	</a>

	{#if !isTeacher(classroom)}
		<EmptyState
			icon={ClassroomIcon}
			tone="muted"
			title="Hanya pengajar yang mengubah penugasan"
			description="Mentor membaca penugasan dan ringkasannya, tanpa mengubahnya."
		/>
	{:else}
		<FormPageLayout
			panelLabel="Bantuan penugasan"
			{panel}
			after={editing && isTeacher(classroom) ? dangerZone : undefined}
		>
			<section
				class="surface-card flex flex-col gap-5 p-4 sm:p-6"
				aria-labelledby="assignment-form-title"
				data-testid="assignment-form"
			>
				<div class="flex flex-col gap-1">
					<h2 id="assignment-form-title" class="font-display text-xl font-semibold text-foreground">
						{editing ? 'Ubah penugasan' : 'Buat penugasan'}
					</h2>
					<p class="text-sm text-foreground/70">Peserta melihatnya di halaman kelas mereka.</p>
				</div>

				{#if !allowed}
					<p
						class="rounded-control border border-border bg-background-soft px-3 py-2 text-sm text-foreground"
						data-testid="assignment-form-closed"
					>
						Kelas ini sudah selesai, jadi penugasan tidak bisa ditambah atau diubah lagi.
					</p>
				{/if}

				<form class="flex flex-col gap-5" novalidate onsubmit={handleSubmit}>
					<fieldset class="flex flex-col gap-5" disabled={!allowed}>
						<legend class="sr-only">Isi penugasan</legend>
						<FormField
							id={FIELD_IDS.title}
							label="Judul"
							bind:value={title}
							placeholder="Deploy halaman profil"
							hint={`Paling panjang ${ASSIGNMENT_TITLE_MAX_LENGTH} karakter.`}
							error={errors.title}
							autocomplete="off"
							required
							oninput={() => clear('title')}
						/>

						<div class="space-y-1.5">
							<label for={FIELD_IDS.description} class="block text-sm font-medium text-foreground">
								Deskripsi <span class="font-normal text-muted">(opsional)</span>
							</label>
							<textarea
								id={FIELD_IDS.description}
								bind:value={description}
								rows="6"
								maxlength={ASSIGNMENT_DESCRIPTION_MAX_LENGTH}
								aria-invalid={errors.description ? 'true' : undefined}
								aria-describedby={errors.description
									? 'assignment-description-error'
									: 'assignment-description-hint'}
								class="control-input min-h-32 py-2"
								oninput={() => clear('description')}></textarea>
							{#if errors.description}
								<p id="assignment-description-error" class="text-xs text-error-base">
									{errors.description}
								</p>
							{:else}
								<p id="assignment-description-hint" class="text-xs text-foreground/70">
									Teks biasa; baris baru tetap.
									<span class="tabular-nums"
										>{description.length.toLocaleString(
											'id-ID'
										)}/{ASSIGNMENT_DESCRIPTION_MAX_LENGTH.toLocaleString('id-ID')}</span
									>
								</p>
							{/if}
						</div>

						<FormField
							id={FIELD_IDS.template_repository}
							label="Template GitHub (opsional)"
							bind:value={template}
							placeholder="owner/repo"
							hint={parsedTemplate.ok &&
							parsedTemplate.value &&
							parsedTemplate.value !== template.trim()
								? `Dipakai: ${parsedTemplate.value}`
								: 'Repository template yang dipakai peserta. Contoh: gmedia/sakala-examples.'}
							error={errors.template_repository}
							autocomplete="off"
							spellcheck={false}
							oninput={() => clear('template_repository')}
						/>

						<FormField
							id={FIELD_IDS.check_path}
							label="Path cek"
							bind:value={checkPath}
							placeholder="/health"
							hint={ASSIGNMENT_FORM_COPY.checkPathHint}
							error={errors.check_path}
							autocomplete="off"
							spellcheck={false}
							inputClass="font-mono"
							oninput={() => clear('check_path')}
						/>

						<div class="space-y-1.5">
							<label for={FIELD_IDS.due_at} class="block text-sm font-medium text-foreground">
								Tenggat
							</label>
							<input
								id={FIELD_IDS.due_at}
								type="datetime-local"
								bind:value={dueAt}
								min={minDue}
								max={maxDue}
								required
								aria-invalid={errors.due_at ? 'true' : undefined}
								aria-describedby={errors.due_at ? 'assignment-due-error' : 'assignment-due-hint'}
								class="control-input max-w-72"
								oninput={() => clear('due_at')}
							/>
							{#if errors.due_at}
								<p id="assignment-due-error" class="text-xs text-error-base">{errors.due_at}</p>
							{:else}
								<p id="assignment-due-hint" class="text-xs text-foreground/70">
									Waktu di zona perangkatmu, paling lambat saat kelas selesai.
								</p>
							{/if}
						</div>

						<!-- The whole row is the checkbox's label, so its target is the row, not 24 px. -->
						<label class="flex cursor-pointer items-start gap-3">
							<input
								id="assignment-allows-late"
								type="checkbox"
								bind:checked={allowsLate}
								aria-labelledby="assignment-allows-late-label"
								aria-describedby="assignment-allows-late-hint"
								class="size-6 shrink-0 cursor-pointer"
							/>
							<span class="flex flex-col gap-0.5">
								<span class="text-sm font-medium text-foreground">Terima pengumpulan terlambat</span
								>
								<span id="assignment-allows-late-hint" class="text-xs text-foreground/70">
									Ditandai "Terlambat". Tanpa ini, Kumpulkan ditutup setelah tenggat.
								</span>
							</span>
						</label>
					</fieldset>

					<div class="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
						{#if formError}
							<p
								role="alert"
								class="mr-auto w-full rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
								data-testid="assignment-form-error"
							>
								{formError}
							</p>
						{/if}
						<a href={backHref} class={buttonClasses('ghost', 'md', '')}>Batal</a>
						<Button
							type="submit"
							disabled={saving || !allowed}
							aria-busy={saving}
							data-testid="submit-assignment"
						>
							{#if saving}
								<CircleNotch
									size={16}
									weight="bold"
									class="animate-spin motion-reduce:animate-none"
									aria-hidden="true"
								/>
							{/if}
							{editing ? 'Simpan perubahan' : 'Buat penugasan'}
						</Button>
					</div>
				</form>
			</section>
		</FormPageLayout>
	{/if}
</div>

{#if assignment}
	<Dialog
		bind:open={deleteOpen}
		title={`Hapus ${assignment.title}?`}
		confirmLabel={deleteMutation.isPending ? 'Menghapus...' : 'Hapus penugasan'}
		variant="destructive"
		loading={deleteMutation.isPending}
		returnFocus={() => deleteTrigger}
		onConfirm={remove}
	>
		<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="delete-assignment-dialog">
			<p>
				Pengumpulan dan riwayat cek semua peserta untuk penugasan ini ikut dihapus. Proyek peserta
				tetap ada.
			</p>
			{#if deleteError}
				<p role="alert" class="rounded-control border border-error/20 bg-error/10 px-3 py-2">
					{deleteError}
				</p>
			{/if}
		</div>
	</Dialog>
{/if}
