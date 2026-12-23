<script lang="ts">
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import LeaveGuard from '$lib/components/leave-guard/LeaveGuard.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { AbuseReportDetail } from '$lib/api/resources/admin/abuse-reports';
	import { ABUSE_NOTE_MAX, describeAbuseProblem, eventTitle } from '../../abuse';
	import { formatWibDateTime } from '../../format';
	import { createAbuseReportMutation } from '../../mutations';
	import ReportedText from './ReportedText.svelte';

	let { detail }: { detail: AbuseReportDetail } = $props();

	const mutation = createAbuseReportMutation();
	let note = $state('');
	let saving = $state(false);
	let problem = $state('');
	let field = $state<HTMLTextAreaElement | null>(null);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		// The flag stops a double submit: the disabled button only arrives with the next render.
		if (saving) return;
		const text = note.trim();
		problem = !text
			? 'Isi catatan dulu.'
			: note.length > ABUSE_NOTE_MAX
				? `Catatan paling panjang ${ABUSE_NOTE_MAX} karakter.`
				: '';
		if (problem) {
			field?.focus();
			return;
		}
		saving = true;
		try {
			await mutation.mutateAsync({ id: detail.report.id, action: 'note', note: text });
			note = '';
			toast.success('Catatan ditambahkan.');
		} catch (error) {
			problem = describeAbuseProblem(error, { safeToRepeat: false }).message;
		} finally {
			saving = false;
			await tick();
			if (document.activeElement === document.body) field?.focus();
		}
	}
</script>

<LeaveGuard dirty={note.trim() !== ''} description="Catatan yang belum ditambahkan akan hilang." />

<section
	aria-labelledby="report-history"
	class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-5"
>
	<h2 id="report-history" class="text-base">Riwayat</h2>
	{#if detail.events.length === 0}
		<p class="text-sm text-muted">Belum ada riwayat.</p>
	{:else}
		<ol class="flex flex-col gap-4" data-testid="report-timeline">
			{#each detail.events as event (event.id)}
				<li class="flex min-w-0 flex-col gap-1 border-l-2 border-border pl-3">
					<p class="text-sm font-medium wrap-anywhere text-foreground">
						{eventTitle(event, detail)}
					</p>
					<p class="text-xs text-muted">
						<time datetime={event.created_at ?? undefined}
							>{formatWibDateTime(event.created_at)}</time
						>{event.actor ? `, ${event.actor.name}` : ''}
					</p>
					{#if event.note}<ReportedText text={event.note} />{/if}
				</li>
			{/each}
		</ol>
	{/if}
	<form class="flex flex-col gap-1.5" onsubmit={save} novalidate>
		<label for="report-note" class="text-sm font-medium text-foreground">Catatan admin</label>
		<textarea
			id="report-note"
			bind:this={field}
			bind:value={note}
			rows="2"
			readonly={saving}
			aria-invalid={problem ? 'true' : undefined}
			aria-describedby={problem ? 'report-note-problem' : undefined}
			class="control-input resize-y"></textarea>
		{#if problem}
			<p id="report-note-problem" role="alert" class="text-sm text-error-dark">{problem}</p>
		{/if}
		<Button type="submit" variant="secondary" class="mt-1 self-start" disabled={saving}>
			{saving ? 'Menambahkan...' : 'Tambah catatan'}
		</Button>
	</form>
</section>
