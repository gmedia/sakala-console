<script lang="ts">
	import { goto } from '$app/navigation';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import FileCsv from 'phosphor-svelte/lib/FileCsv';
	import { toast } from 'svelte-sonner';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import type { RosterPreview } from '$lib/api/resources/classroom-roster';
	import FocusedPageLayout from '$lib/components/layout/templates/FocusedPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { cn } from '$lib/utils/cn';
	import { createImportRosterMutation, createPreviewRosterMutation } from '../mutations';
	import { classroomPhase, isTeacher } from '../presentation';
	import {
		INVITATION_DAYS,
		ROSTER_MAX_KB,
		ROSTER_MAX_ROWS,
		SAMPLE_ROSTER_FILE_NAME,
		groupRosterRows,
		importReadiness,
		rosterErrorMessage,
		rosterFileProblem,
		sampleRosterCsv,
		seatUsage
	} from '../roster';
	import { classroomParticipantsHref } from '../routes';
	import RosterPreviewRows from './RosterPreviewRows.svelte';

	/**
	 * Inviting a roster from SIAKAD in two steps (design §5): the API checks the file and changes
	 * nothing, the teacher reads the outcome per row, then the same file is sent again to invite every
	 * ready row at once, or nobody.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const teacher = $derived(isTeacher(classroom));
	const running = $derived(classroomPhase(classroom) === 'active');
	const participantsHref = $derived(classroomParticipantsHref(classroom.id));

	const previewMutation = createPreviewRosterMutation();
	const importMutation = createImportRosterMutation();

	let input = $state<HTMLInputElement | null>(null);
	let file = $state<File | null>(null);
	let preview = $state<RosterPreview | null>(null);
	let fileError = $state<string | null>(null);
	let importError = $state<string | null>(null);
	let dragging = $state(false);
	let summaryHeading = $state<HTMLElement | null>(null);

	const groups = $derived(preview ? groupRosterRows(preview) : null);
	const readiness = $derived(preview ? importReadiness(preview) : null);
	const usage = $derived(seatUsage(classroom));
	const delimiterLabel = $derived(preview?.delimiter === ';' ? 'titik koma' : 'koma');

	async function check(next: File) {
		file = next;
		preview = null;
		importError = null;
		fileError = rosterFileProblem(next);
		if (fileError) return;
		try {
			preview = await previewMutation.mutateAsync({ classroomId: classroom.id, file: next });
			// The outcome replaces the drop zone, so focus follows it.
			requestAnimationFrame(() => summaryHeading?.focus());
		} catch (error) {
			fileError = rosterErrorMessage(error, 'preview');
		}
	}

	function choose(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const picked = target.files?.[0];
		// The same file chosen again after a fix in Excel still fires a change.
		target.value = '';
		if (picked) void check(picked);
	}

	function drop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		const dropped = event.dataTransfer?.files?.[0];
		if (dropped) void check(dropped);
	}

	function chooseAnother() {
		preview = null;
		file = null;
		importError = null;
		fileError = null;
		requestAnimationFrame(() => input?.click());
	}

	async function invite() {
		if (!file || !preview || !readiness?.canImport || importMutation.isPending) return;
		importError = null;
		try {
			const result = await importMutation.mutateAsync({ classroomId: classroom.id, file });
			toast.success(
				`${result.invited_count} peserta diundang. Email undangan sedang dikirim, berlaku ${INVITATION_DAYS} hari.`
			);
			await goto(participantsHref);
		} catch (error) {
			importError = rosterErrorMessage(error, 'import', { needed: preview.ready_count });
		}
	}

	function downloadSample() {
		const url = URL.createObjectURL(
			new Blob([sampleRosterCsv(classroom.asks_student_number)], {
				type: 'text/csv;charset=utf-8'
			})
		);
		const link = document.createElement('a');
		link.href = url;
		link.download = SAMPLE_ROSTER_FILE_NAME;
		document.body.append(link);
		link.click();
		link.remove();
		URL.revokeObjectURL(url);
	}
</script>

<FocusedPageLayout>
	<div class="flex flex-col gap-1">
		<h2 class="font-display text-2xl font-semibold text-foreground">Unggah daftar peserta</h2>
		<p class="text-sm text-muted">
			Setiap baris yang siap mendapat email undangan, berlaku {INVITATION_DAYS} hari.
		</p>
	</div>

	{#if !teacher || !running}
		<section class="surface-card flex flex-col gap-3 p-5" data-testid="roster-unavailable">
			<p class="text-sm text-foreground">
				{!running
					? 'Kelas ini sudah selesai, jadi tidak bisa mengundang peserta lagi.'
					: 'Hanya pengajar kelas ini yang bisa mengunggah daftar peserta.'}
			</p>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveRoute() output -->
			<Button href={participantsHref} variant="secondary" class="w-fit">Kembali ke peserta</Button>
		</section>
	{:else}
		<ol class="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Langkah unggah">
			<li
				class={preview ? 'text-muted' : 'font-medium text-foreground'}
				aria-current={preview ? undefined : 'step'}
			>
				1. Pilih file
			</li>
			<li
				class={preview ? 'font-medium text-foreground' : 'text-muted'}
				aria-current={preview ? 'step' : undefined}
			>
				2. Periksa dan undang
			</li>
		</ol>

		{#if !preview}
			<section
				class="surface-card flex flex-col gap-5 p-5 sm:p-6"
				aria-labelledby="roster-format-heading"
				data-testid="roster-upload"
			>
				<div class="flex flex-col gap-3">
					<h3 id="roster-format-heading" class="text-base font-semibold text-foreground">
						Format file
					</h3>
					<dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2" data-testid="roster-format">
						<div class="flex min-w-0 flex-col gap-0.5">
							<dt class="text-xs text-muted">Judul kolom</dt>
							<dd class="text-foreground">
								<code class="font-mono text-xs">nama</code>,
								<code class="font-mono text-xs">email</code>{#if classroom.asks_student_number},
									<code class="font-mono text-xs">nim</code>{:else}, <code class="font-mono text-xs"
										>nim</code
									> opsional{/if}
							</dd>
						</div>
						<div class="flex min-w-0 flex-col gap-0.5">
							<dt class="text-xs text-muted">Pemisah</dt>
							<dd class="text-foreground">Koma atau titik koma</dd>
						</div>
						<div class="flex min-w-0 flex-col gap-0.5">
							<dt class="text-xs text-muted">Encoding</dt>
							<dd class="text-foreground">UTF-8 ("CSV UTF-8" di Excel)</dd>
						</div>
						<div class="flex min-w-0 flex-col gap-0.5">
							<dt class="text-xs text-muted">Batas</dt>
							<dd class="text-foreground">{ROSTER_MAX_ROWS} baris, {ROSTER_MAX_KB} KB</dd>
						</div>
					</dl>
					<Button
						variant="ghost"
						size="sm"
						class="w-fit"
						onclick={downloadSample}
						data-testid="download-sample-roster"
					>
						<DownloadSimple size={16} aria-hidden="true" />
						Unduh contoh CSV
					</Button>
				</div>

				<div
					class={cn(
						'flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors',
						dragging ? 'border-primary bg-primary-50' : 'border-border bg-background-soft'
					)}
					role="group"
					aria-labelledby="roster-file-label"
					ondragenter={(event) => {
						event.preventDefault();
						dragging = true;
					}}
					ondragover={(event) => event.preventDefault()}
					ondragleave={() => (dragging = false)}
					ondrop={drop}
					data-testid="roster-dropzone"
				>
					<FileCsv size={32} class="text-muted" aria-hidden="true" />
					{#if previewMutation.isPending}
						<p class="flex items-center gap-2 text-sm text-foreground" role="status">
							<CircleNotch
								size={16}
								class="animate-spin motion-reduce:animate-none"
								aria-hidden="true"
							/>
							Memeriksa {file?.name ?? 'file'}...
						</p>
					{:else}
						<p id="roster-file-label" class="text-sm text-foreground">
							Seret file CSV ke sini, atau
						</p>
						<input
							bind:this={input}
							id="roster-file"
							type="file"
							accept=".csv,text/csv"
							class="peer sr-only"
							aria-describedby={fileError ? 'roster-file-error' : undefined}
							aria-invalid={fileError ? 'true' : undefined}
							onchange={choose}
							data-testid="roster-file-input"
						/>
						<label
							for="roster-file"
							class="peer-focus-visible:ring-focus inline-flex min-h-control-md cursor-pointer items-center justify-center rounded-control bg-primary px-4 text-sm font-medium text-white transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 hover:bg-primary-dark"
						>
							Pilih file CSV
						</label>
					{/if}
				</div>

				{#if fileError}
					<p
						id="roster-file-error"
						role="alert"
						class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
						data-testid="roster-file-error"
					>
						{#if file}<span class="font-medium wrap-anywhere">{file.name}:</span>{/if}
						{fileError}
					</p>
				{/if}

				<LearnMore topic="format CSV dari SIAKAD">
					<p>
						Judul kolom tidak peka huruf besar. <code>name</code> dan <code>e-mail</code> juga
						dibaca, begitu juga <code>npm</code> atau <code>nomor</code> untuk NIM. Kolom lain diabaikan.
					</p>
					<p>
						Nama yang berisi koma perlu diberi tanda kutip, misalnya
						<code>"Budi Hartono, S.Kom"</code>. Mengunggah file yang sama lagi tidak menggandakan
						undangan.
					</p>
				</LearnMore>
			</section>
		{:else if groups && readiness}
			<section
				class="surface-card flex flex-col gap-4 p-5 sm:p-6"
				aria-labelledby="roster-summary-heading"
				data-testid="roster-preview"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="flex min-w-0 flex-col gap-0.5">
						<h3
							id="roster-summary-heading"
							bind:this={summaryHeading}
							tabindex="-1"
							class="text-base font-semibold text-foreground outline-none"
						>
							Hasil pemeriksaan
						</h3>
						<p class="text-sm wrap-anywhere text-muted">
							{file?.name} · {preview.rows_count} baris · pemisah {delimiterLabel}
						</p>
					</div>
					<Button
						variant="secondary"
						size="sm"
						onclick={chooseAnother}
						data-testid="choose-another-roster"
					>
						Ganti file
					</Button>
				</div>

				<ul class="grid grid-cols-3 gap-2" aria-label="Ringkasan baris" data-testid="roster-counts">
					<li class="flex flex-col rounded-control border border-success/30 bg-success/10 p-3">
						<span class="font-display text-2xl font-semibold text-success tabular-nums"
							>{preview.ready_count}</span
						>
						<span class="text-xs text-foreground">siap</span>
					</li>
					<li class="flex flex-col rounded-control border border-border bg-background-soft p-3">
						<span class="font-display text-2xl font-semibold text-foreground tabular-nums"
							>{preview.skipped_count}</span
						>
						<span class="text-xs text-foreground">dilewati</span>
					</li>
					<li
						class={cn(
							'flex flex-col rounded-control border p-3',
							preview.invalid_count > 0
								? 'border-error/30 bg-error/10'
								: 'border-border bg-background-soft'
						)}
					>
						<span
							class={cn(
								'font-display text-2xl font-semibold tabular-nums',
								preview.invalid_count > 0 ? 'text-error' : 'text-foreground'
							)}>{preview.invalid_count}</span
						>
						<span class="text-xs text-foreground">bermasalah</span>
					</li>
				</ul>

				<p class="text-sm text-foreground" data-testid="roster-places">
					Tempat tersisa {preview.places_left} dari {usage.max}.
				</p>

				{#if !readiness.canImport}
					<p
						class="rounded-control border border-warning/40 bg-accent-soft px-3 py-2 text-sm text-foreground"
						id="roster-cannot-import"
						data-testid="roster-cannot-import"
					>
						{readiness.message}
					</p>
				{:else}
					<p class="text-sm text-muted" id="roster-all-or-nothing">
						Hanya baris siap yang diundang, sekaligus semuanya atau tidak sama sekali. Baris lain
						dibiarkan.
					</p>
				{/if}

				{#if importError}
					<p
						role="alert"
						class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
						data-testid="roster-import-error"
					>
						{importError}
					</p>
				{/if}

				<div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveRoute() output -->
					<Button href={participantsHref} variant="secondary">Batal</Button>
					<Button
						onclick={invite}
						disabled={!readiness.canImport || importMutation.isPending}
						aria-busy={importMutation.isPending}
						aria-describedby={readiness.canImport
							? 'roster-all-or-nothing'
							: 'roster-cannot-import'}
						data-testid="confirm-roster-import"
					>
						{#if importMutation.isPending}
							<CircleNotch
								size={16}
								weight="bold"
								class="animate-spin motion-reduce:animate-none"
								aria-hidden="true"
							/>
						{/if}
						Undang {preview.ready_count} peserta
					</Button>
				</div>
			</section>

			{#if groups.invalid.length > 0}
				<section class="flex flex-col gap-2" aria-labelledby="roster-invalid-heading">
					<h3 id="roster-invalid-heading" class="text-base font-semibold text-foreground">
						Bermasalah ({groups.invalid.length})
					</h3>
					<p class="text-sm text-muted">Tidak diundang. Perbaiki di file, lalu unggah lagi.</p>
					<RosterPreviewRows
						rows={groups.invalid}
						allRows={preview.rows}
						caption="Baris bermasalah"
						showStudentNumber={classroom.asks_student_number}
						showIssues
						testId="roster-invalid-rows"
					/>
				</section>
			{/if}

			{#if groups.ready.length > 0}
				<section class="flex flex-col gap-2" aria-labelledby="roster-ready-heading">
					<h3 id="roster-ready-heading" class="text-base font-semibold text-foreground">
						Siap diundang ({groups.ready.length})
					</h3>
					<RosterPreviewRows
						rows={groups.ready}
						allRows={preview.rows}
						caption="Baris siap diundang"
						showStudentNumber={classroom.asks_student_number}
						showIssues={false}
						testId="roster-ready-rows"
					/>
				</section>
			{/if}

			{#if groups.skipped.length > 0}
				<details class="group flex flex-col gap-2" data-testid="roster-skipped">
					<summary
						class="inline-flex min-h-11 cursor-pointer items-center text-base font-semibold text-foreground"
					>
						Dilewati ({groups.skipped.length})
					</summary>
					<div class="mt-2 flex flex-col gap-2">
						<p class="text-sm text-muted">Sudah ada di daftar kelas, jadi tidak diundang lagi.</p>
						<RosterPreviewRows
							rows={groups.skipped}
							allRows={preview.rows}
							caption="Baris dilewati"
							showStudentNumber={classroom.asks_student_number}
							showIssues
							testId="roster-skipped-rows"
						/>
					</div>
				</details>
			{/if}
		{/if}
	{/if}
</FocusedPageLayout>
