<script lang="ts">
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import InlineEditButton from '$lib/components/ui/InlineEditButton.svelte';
	import InlineEditor from '$lib/components/ui/InlineEditor.svelte';
	import { formatDate } from '$lib/utils/date';
	import {
		ARCHIVE_TOO_SHORT,
		SCHEDULE_COPY,
		archiveDaysTooShort,
		classroomStage,
		scheduleErrorMessage,
		scheduleState,
		validateArchiveDays,
		validateNewEndDate
	} from '../lifecycle';
	import { createUpdateClassroomMutation } from '../mutations';
	import {
		ARCHIVE_DAYS_MAX,
		ARCHIVE_DAYS_MIN,
		ENDS_AT_MAX_DAYS,
		dateInputValue,
		endOfDayIso
	} from '../presentation';

	/**
	 * When the class ends and how long its participants' data stays (design §8). A teacher extends
	 * the end, opens an ended class again with a new date, or changes the archive period, each with
	 * "Ubah" next to its value. A class an admin ended, one whose purge started, and a purged one
	 * say why the value is fixed.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const DAY_MS = 24 * 60 * 60 * 1000;
	const schedule = $derived(scheduleState(classroom));
	const stage = $derived(classroomStage(classroom));
	const ended = $derived(stage !== 'active');
	const mutation = createUpdateClassroomMutation();

	type Field = 'ends' | 'archive';
	let editing = $state<Field | null>(null);
	let endsOn = $state('');
	let archiveDays = $state<number | null>(null);
	let fieldError = $state<string | null>(null);
	let endsTrigger = $state<HTMLElement | null>(null);
	let archiveTrigger = $state<HTMLElement | null>(null);

	const today = new Date();
	const minDate = dateInputValue(new Date(today.getTime() + DAY_MS));
	const maxDate = dateInputValue(new Date(today.getTime() + (ENDS_AT_MAX_DAYS - 1) * DAY_MS));

	function open(field: Field) {
		fieldError = null;
		if (field === 'ends') endsOn = ended ? '' : dateInputValue(new Date(classroom.ends_at));
		else archiveDays = classroom.archive_days;
		editing = field;
	}

	async function close() {
		const field = editing;
		editing = null;
		fieldError = null;
		await tick();
		(field === 'ends' ? endsTrigger : archiveTrigger)?.focus();
	}

	async function saveEnds(event: SubmitEvent) {
		event.preventDefault();
		fieldError = validateNewEndDate(endsOn);
		const endsAt = endOfDayIso(endsOn);
		if (fieldError || !endsAt) return;
		await save({ ends_at: endsAt }, ended ? 'Kelas dibuka lagi.' : 'Tanggal selesai diubah.');
	}

	async function saveArchive(event: SubmitEvent) {
		event.preventDefault();
		fieldError = validateArchiveDays(archiveDays);
		if (!fieldError && archiveDays !== null && archiveDaysTooShort(classroom, archiveDays)) {
			fieldError = ARCHIVE_TOO_SHORT;
		}
		if (fieldError || archiveDays === null) return;
		await save({ archive_days: archiveDays }, 'Masa arsip diubah.');
	}

	async function save(payload: { ends_at?: string; archive_days?: number }, done: string) {
		try {
			await mutation.mutateAsync({ classroomId: classroom.id, payload });
			toast.success(done);
			await close();
		} catch (error) {
			fieldError = scheduleErrorMessage(error, 'Perubahan belum tersimpan. Coba lagi.');
		}
	}
</script>

<section
	id="jadwal"
	class="surface-card flex min-w-0 scroll-mt-4 flex-col gap-3 p-4 sm:p-6"
	aria-labelledby="classroom-schedule-title"
	data-testid="classroom-schedule"
>
	<h2 id="classroom-schedule-title" class="text-base font-semibold text-foreground">
		{SCHEDULE_COPY.title}
	</h2>

	{#if stage === 'purged'}
		<p class="text-sm text-foreground" data-testid="classroom-purged-note">
			{SCHEDULE_COPY.purgedNote}
		</p>
	{/if}

	<dl class="flex min-w-0 flex-col divide-y divide-border">
		<div class="flex min-w-0 flex-col gap-2 py-3 first:pt-0">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="min-w-0">
					<dt class="text-xs text-muted">{SCHEDULE_COPY.ends}</dt>
					<dd class="text-sm font-medium text-foreground" data-testid="classroom-ends">
						{formatDate(classroom.ends_at)}
					</dd>
				</div>
				{#if schedule.endDate.editable && editing !== 'ends'}
					<InlineEditButton
						subject="tanggal selesai"
						expanded={false}
						controls="classroom-ends-editor"
						bind:ref={endsTrigger}
						onclick={() => open('ends')}
						testid="edit-classroom-ends"
					/>
				{/if}
			</div>
			{#if schedule.endDate.reason && stage !== 'purged'}
				<p class="text-sm text-foreground" data-testid="classroom-ends-locked">
					{schedule.endDate.reason}
				</p>
			{/if}
			{#if editing === 'ends'}
				<InlineEditor
					id="classroom-ends-editor"
					label={ended ? 'Buka kelas lagi' : 'Ubah tanggal selesai'}
					onsubmit={saveEnds}
					onCancel={close}
					pending={mutation.isPending}
					submitLabel={ended ? 'Buka kelas lagi' : 'Simpan'}
					testid="classroom-ends-editor"
				>
					<div class="space-y-1.5">
						<label for="classroom-new-ends" class="block text-sm font-medium text-foreground">
							Tanggal selesai baru
						</label>
						<input
							id="classroom-new-ends"
							type="date"
							bind:value={endsOn}
							min={minDate}
							max={maxDate}
							required
							aria-invalid={fieldError ? 'true' : undefined}
							aria-describedby={fieldError ? 'classroom-schedule-error' : 'classroom-ends-hint'}
							class="control-input max-w-56"
							oninput={() => (fieldError = null)}
						/>
						{#if !fieldError}
							<p id="classroom-ends-hint" class="text-xs text-foreground/70">
								{ended ? SCHEDULE_COPY.reopenHint : 'Paling lambat satu tahun dari sekarang.'}
							</p>
						{/if}
					</div>
					{#if fieldError}
						<p id="classroom-schedule-error" class="text-xs text-error-base" role="alert">
							{fieldError}
						</p>
					{/if}
				</InlineEditor>
			{/if}
		</div>

		<div class="flex min-w-0 flex-col gap-2 py-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="min-w-0">
					<dt class="text-xs text-muted">{SCHEDULE_COPY.archive}</dt>
					<dd class="text-sm font-medium text-foreground" data-testid="classroom-archive">
						{classroom.archive_days} hari setelah selesai
					</dd>
				</div>
				{#if schedule.archiveDays.editable && editing !== 'archive'}
					<InlineEditButton
						subject="masa arsip"
						expanded={false}
						controls="classroom-archive-editor"
						bind:ref={archiveTrigger}
						onclick={() => open('archive')}
						testid="edit-classroom-archive"
					/>
				{/if}
			</div>
			{#if editing === 'archive'}
				<InlineEditor
					id="classroom-archive-editor"
					label="Ubah masa arsip"
					onsubmit={saveArchive}
					onCancel={close}
					pending={mutation.isPending}
					testid="classroom-archive-editor"
				>
					<div class="space-y-1.5">
						<label for="classroom-new-archive" class="block text-sm font-medium text-foreground">
							Masa arsip (hari)
						</label>
						<input
							id="classroom-new-archive"
							type="number"
							inputmode="numeric"
							min={ARCHIVE_DAYS_MIN}
							max={ARCHIVE_DAYS_MAX}
							step="1"
							bind:value={archiveDays}
							aria-invalid={fieldError ? 'true' : undefined}
							aria-describedby={fieldError ? 'classroom-schedule-error' : 'classroom-archive-hint'}
							class="control-input max-w-40"
							oninput={() => (fieldError = null)}
						/>
						{#if !fieldError}
							<p id="classroom-archive-hint" class="text-xs text-foreground/70">
								{ARCHIVE_DAYS_MIN} sampai {ARCHIVE_DAYS_MAX} hari.
							</p>
						{/if}
					</div>
					{#if fieldError}
						<p id="classroom-schedule-error" class="text-xs text-error-base" role="alert">
							{fieldError}
						</p>
					{/if}
				</InlineEditor>
			{/if}
		</div>

		{#if stage === 'purged' && classroom.purged_at}
			<div class="py-3 last:pb-0">
				<dt class="text-xs text-muted">{SCHEDULE_COPY.purged}</dt>
				<dd class="text-sm font-medium text-foreground">{formatDate(classroom.purged_at)}</dd>
			</div>
		{:else if classroom.purge_at}
			<div class="py-3 last:pb-0">
				<dt class="text-xs text-muted">{SCHEDULE_COPY.purge}</dt>
				<dd class="text-sm font-medium text-foreground" data-testid="classroom-purge-at">
					{formatDate(classroom.purge_at)}
				</dd>
			</div>
		{/if}
	</dl>
</section>
