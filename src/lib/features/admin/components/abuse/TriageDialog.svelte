<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Button from '$lib/components/ui/Button.svelte';
	import { getFieldError } from '$lib/api/errors';
	import type {
		AbuseCategory,
		AbuseReport,
		AbuseSeverity,
		AbuseTriage
	} from '$lib/api/resources/admin/abuse-reports';
	import {
		ABUSE_CATEGORY_OPTIONS,
		ABUSE_NOTE_MAX,
		ABUSE_SEVERITY_OPTIONS,
		describeAbuseProblem,
		isAppealReport,
		isDetectorReport
	} from '../../abuse';
	import { createAbuseReportMutation } from '../../mutations';
	import ReasonDialog from '../ReasonDialog.svelte';
	import ProjectPicker from './ProjectPicker.svelte';
	import type { PickerItem } from './SearchPicker.svelte';

	type Props = { report: AbuseReport; onReload: () => void };
	let { report, onReload }: Props = $props();

	const mutation = createAbuseReportMutation();

	/** The report as it was when the dialog opened; only what differs from it is sent. */
	let target = $state.raw<AbuseReport | null>(null);
	let category = $state('');
	let severity = $state('');
	let project = $state.raw<PickerItem | null>(null);
	let error = $state.raw<unknown>(null);

	export function open() {
		target = report;
		category = report.category;
		severity = report.severity ?? '';
		project = report.project
			? { id: report.project.id, label: report.project.name, detail: report.project.slug }
			: null;
		error = null;
	}

	// A detector knows its project and kind, and an appeal belongs to its suspension: the API
	// refuses to change either.
	const fixed = $derived(target ? isAppealReport(target) || isDetectorReport(target) : false);
	const problem = $derived(error ? describeAbuseProblem(error, { safeToRepeat: true }) : null);
	const projectError = $derived(getFieldError(error, 'project_id') ?? null);
	const isStale = $derived(problem?.kind === 'stale');
	const onNote = $derived(Boolean(getFieldError(error, 'note')));

	/** `bank-masuk` of `bank-masuk.sakala.app`: usually the project's slug. */
	const guess = $derived(target?.project ? '' : (target?.target_host?.split('.')[0] ?? ''));

	async function confirm(note: string) {
		if (!target) return;
		const triage: AbuseTriage = {
			...(!fixed && category !== target.category ? { category: category as AbuseCategory } : {}),
			...(severity && severity !== target.severity ? { severity: severity as AbuseSeverity } : {}),
			...(!fixed && project && project.id !== target.project?.id ? { project_id: project.id } : {}),
			...(note ? { note } : {})
		};
		error = null;
		try {
			await mutation.mutateAsync({ id: target.id, action: 'triage', ...triage });
			toast.success('Triase disimpan. Laporan ini sekarang kamu tangani.');
			target = null;
		} catch (caught) {
			error = caught;
		}
	}
</script>

{#snippet stale()}
	<div class="flex flex-col items-start gap-3">
		<p role="alert" class="text-sm text-error-dark">{problem?.message}</p>
		<Button
			variant="secondary"
			onclick={() => {
				target = null;
				onReload();
			}}>Muat ulang laporan</Button
		>
	</div>
{/snippet}

{#if target}
	<ReasonDialog
		open={true}
		id="report-triage"
		title="Ubah triase"
		subject={target.reference}
		consequence="Menyimpan juga menjadikanmu penanggung jawabnya."
		confirmLabel="Simpan"
		reasonHint="Hanya admin yang membacanya, di riwayat laporan ini."
		text={{ name: 'note', label: 'Catatan', max: ABUSE_NOTE_MAX, required: false, empty: '' }}
		readFirst
		error={isStale || projectError ? null : error}
		errorText={problem && !isStale && !projectError && !onNote ? problem.message : null}
		unavailable={isStale ? stale : undefined}
		onConfirm={confirm}
		onCancel={() => (target = null)}
	>
		{#snippet fields()}
			{#if target && !fixed}
				<ProjectPicker
					id="triage-project"
					legend="Proyek yang dilaporkan"
					selected={project}
					onSelect={(item) => (project = item)}
					initialSearch={guess}
					error={projectError}
				/>
				<div class="space-y-1.5">
					<label for="triage-category" class="block text-sm font-medium text-foreground"
						>Kategori</label
					>
					<select
						id="triage-category"
						class="control-input cursor-pointer pr-9"
						bind:value={category}
					>
						{#each ABUSE_CATEGORY_OPTIONS as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				</div>
			{/if}
			<div class="space-y-1.5">
				<label for="triage-severity" class="block text-sm font-medium text-foreground"
					>Keparahan</label
				>
				<select
					id="triage-severity"
					class="control-input cursor-pointer pr-9"
					bind:value={severity}
				>
					{#if !target?.severity}<option value="">Belum dinilai</option>{/if}
					{#each ABUSE_SEVERITY_OPTIONS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</div>
		{/snippet}
	</ReasonDialog>
{/if}
