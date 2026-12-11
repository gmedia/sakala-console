<script lang="ts">
	// Links come from routes.ts, which resolves them.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import CheckCircle from 'phosphor-svelte/lib/CheckCircle';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import type { Assignment, AssignmentProgress } from '$lib/api/resources/assignments';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { cn } from '$lib/utils/cn';
	import { formatRelativeTime } from '$lib/utils/date';
	import {
		checkResultText,
		deploymentStatusLabel,
		deriveParticipantSteps,
		dueView,
		formatDueAt,
		shortSha,
		CLASS_ENDED_NOTE,
		submitState
	} from '../assignments';
	import { projectHref } from '../routes';
	import AssignmentStatusBadge from './AssignmentStatusBadge.svelte';
	import DeploymentQueuePosition from '$lib/features/deployments/components/DeploymentQueuePosition.svelte';

	/**
	 * The participant's numbered steps (design §6 and §7): make the repository from the template,
	 * link a project, deploy and see the check, then submit. A finished step shrinks to one line, so
	 * the step that matters now is the one with room. "Kumpulkan" stays open when the check failed,
	 * with one sentence saying so.
	 */
	type ProjectOption = { id: string; name: string };
	type Props = {
		assignment: Assignment;
		progress: AssignmentProgress;
		/** Projects of the participant's class seat; null while unknown. */
		projects: ProjectOption[] | null;
		/** Opens the project wizard with the class seat selected. */
		onNewProject: () => void;
		onLink: (projectId: string) => void;
		onSubmit: () => void;
		linking?: boolean;
		submitting?: boolean;
		linkError?: string | null;
		submitError?: string | null;
		now?: number;
		/** The class ended: linking and submitting are closed, said once in each step. */
		ended?: boolean;
	};

	let {
		assignment,
		progress,
		projects,
		onNewProject,
		onLink,
		onSubmit,
		linking = false,
		submitting = false,
		linkError = null,
		submitError = null,
		now = Date.now(),
		ended = false
	}: Props = $props();

	const steps = $derived(deriveParticipantSteps(assignment, progress));
	const submit = $derived(submitState(assignment, progress, now, ended));
	const due = $derived(dueView(assignment.due_at, now));
	const linkedId = $derived(progress.project?.id ?? null);

	// "Ganti proyek" is open for the project linked when it was pressed; a new link folds it again.
	let changingFrom = $state<string | null>(null);
	const changing = $derived(changingFrom !== null && changingFrom === linkedId);
	let chosen = $state('');
	const choices = $derived((projects ?? []).filter((item) => item.id !== linkedId));
	const showPicker = $derived(!progress.project || changing);

	function link(event: SubmitEvent) {
		event.preventDefault();
		const id = chosen || choices[0]?.id;
		if (id) onLink(id);
	}
</script>

<ol class="flex flex-col gap-3" aria-label="Langkah penugasan" data-testid="participant-steps">
	{#each steps as step (step.id)}
		{@const done = step.state === 'done'}
		<li
			class={cn(
				'surface-card flex min-w-0 gap-3 p-4 sm:gap-4 sm:p-5',
				step.state === 'current' && 'border-primary'
			)}
			data-testid={`step-${step.id}`}
			data-state={step.state}
			aria-current={step.state === 'current' ? 'step' : undefined}
		>
			<span
				class={cn(
					'flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums',
					done
						? 'border-success/30 bg-success/10 text-success'
						: step.state === 'current'
							? 'border-primary bg-primary text-white'
							: 'border-border bg-background-soft text-muted'
				)}
				aria-hidden="true"
			>
				{#if done}<CheckCircle size={16} weight="bold" />{:else}{step.number}{/if}
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-2">
				<h3 class="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
					<span class="sr-only">Langkah {step.number}:</span>
					{step.title}
					{#if done}<Badge tone="success">Selesai</Badge>{/if}
				</h3>

				{#if step.id === 'template'}
					{#if !done}
						<p class="text-sm text-foreground">
							Buat repository-mu dari <span class="font-mono">{assignment.template_repository}</span
							> di GitHub, lalu buat proyek dari repository itu.
						</p>
						{#if assignment.template_generate_url}
							<div>
								<Button
									externalHref={assignment.template_generate_url}
									variant={step.state === 'current' ? 'primary' : 'secondary'}
									size="sm"
									data-testid="open-template"
								>
									Buka template di GitHub<span class="sr-only">&nbsp;(tab baru)</span>
								</Button>
							</div>
						{/if}
					{/if}
				{:else if step.id === 'project'}
					{#if progress.project}
						<p
							class="flex flex-wrap items-center gap-x-2 text-sm text-foreground"
							data-testid="linked-project"
						>
							<a
								href={projectHref(progress.project.id)}
								class="inline-flex min-h-6 items-center font-medium underline underline-offset-2 hover:text-primary-dark"
								>{progress.project.name}</a
							>
							<span class="wrap-anywhere text-muted"
								><BreakableUrl
									text={progress.project.public_url.replace(/^https?:\/\//, '')}
								/></span
							>
							{#if !changing && !ended}
								<Button
									variant="ghost"
									size="sm"
									onclick={() => (changingFrom = linkedId)}
									data-testid="change-project"
								>
									Ganti proyek
								</Button>
							{/if}
						</p>
					{/if}
					{#if showPicker && ended}
						<p class="text-sm text-muted" id="link-closed-note" data-testid="link-closed-note">
							{CLASS_ENDED_NOTE}
						</p>
					{/if}
					{#if showPicker}
						{#if progress.project && progress.submitted}
							<p class="text-sm text-warning" data-testid="change-clears-submission">
								Mengganti proyek mengosongkan pengumpulan. Tekan Kumpulkan lagi setelahnya.
							</p>
						{/if}
						{#if projects === null}
							<div
								class="skeleton h-10 w-full max-w-md"
								role="status"
								aria-label="Memuat proyek"
							></div>
						{:else if choices.length > 0}
							<form class="flex flex-wrap items-end gap-2" onsubmit={link}>
								<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
									<label for="link-project" class="text-xs font-medium text-muted">
										Proyek di ruang kelas
									</label>
									<select
										id="link-project"
										class="control-input w-full cursor-pointer pr-9"
										bind:value={chosen}
										data-testid="link-project-select"
									>
										{#each choices as option (option.id)}
											<option value={option.id}>{option.name}</option>
										{/each}
									</select>
								</div>
								<Button
									type="submit"
									size="md"
									disabled={linking || ended}
									aria-busy={linking}
									aria-describedby={ended ? 'link-closed-note' : undefined}
									data-testid="link-project"
								>
									{#if linking}
										<CircleNotch
											size={16}
											weight="bold"
											class="animate-spin motion-reduce:animate-none"
											aria-hidden="true"
										/>
									{/if}
									Tautkan
								</Button>
							</form>
						{:else if !progress.project}
							<p class="text-sm text-muted">Ruang kelasmu belum punya proyek.</p>
						{/if}
						<div class="flex flex-wrap gap-2">
							<Button
								variant={choices.length === 0 && !progress.project ? 'primary' : 'secondary'}
								size="sm"
								onclick={onNewProject}
								disabled={ended}
								aria-describedby={ended ? 'link-closed-note' : undefined}
								data-testid="new-project"
							>
								Buat proyek baru
							</Button>
							{#if changing}
								<Button variant="ghost" size="sm" onclick={() => (changingFrom = null)}
									>Batal</Button
								>
							{/if}
						</div>
					{/if}
					{#if linkError}
						<p
							role="alert"
							class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
							data-testid="link-error"
						>
							{linkError}
						</p>
					{/if}
				{:else if step.id === 'deploy'}
					{#if progress.project}
						<div class="flex flex-wrap items-center gap-2" data-testid="deploy-status">
							<AssignmentStatusBadge {progress} />
							{#if progress.latest_deployment?.status === 'queued'}
								<DeploymentQueuePosition
									projectId={progress.project.id}
									deploymentId={progress.latest_deployment.id}
								/>
							{/if}
							{#if progress.last_check}
								<span class="text-sm text-foreground" data-testid="last-check">
									{checkResultText(progress.last_check, assignment.check_path)}
								</span>
							{/if}
						</div>
						<p class="text-xs text-muted">
							{#if progress.latest_deployment}
								Deployment #{progress.latest_deployment.sequence}
								{deploymentStatusLabel(
									progress.latest_deployment.status
								).toLowerCase()}{#if progress.latest_deployment.created_at}, {formatRelativeTime(
										progress.latest_deployment.created_at
									).toLowerCase()}{/if}.
							{:else}
								Belum di-deploy. Deploy dari halaman proyeknya.
							{/if}
							Cek membuka
							<span class="font-mono">{progress.check_url ?? assignment.check_path}</span> setelah setiap
							deploy berhasil.
						</p>
					{:else}
						<p class="text-sm text-muted">
							Setelah proyek tertaut dan di-deploy, Sakala membuka <span class="font-mono"
								>{assignment.check_path}</span
							> dan menampilkan jawabannya di sini.
						</p>
					{/if}
				{:else if step.id === 'submit'}
					<p class="flex flex-wrap items-center gap-2 text-sm text-foreground">
						<span>Tenggat {formatDueAt(assignment.due_at)}</span>
						<Badge tone={due.tone}>{due.label}</Badge>
						{#if !assignment.allows_late}
							<Badge tone="neutral">Tanpa terlambat</Badge>
						{/if}
					</p>
					{#if progress.submitted && progress.submitted_at}
						<p
							class="flex flex-wrap items-center gap-2 text-sm text-foreground"
							data-testid="submitted-info"
						>
							<span>
								Dikumpulkan <time datetime={progress.submitted_at}
									>{formatDueAt(progress.submitted_at)}</time
								>
								{#if progress.submitted_commit_sha}
									· commit <span class="font-mono">{shortSha(progress.submitted_commit_sha)}</span>
								{:else}
									· commit menyusul setelah build mulai
								{/if}
							</span>
							{#if progress.late}<Badge tone="warning">Terlambat</Badge>{/if}
						</p>
					{/if}
					{#if submit.note}
						<p
							class={cn('text-sm', submit.warn ? 'text-warning' : 'text-muted')}
							id="submit-note"
							data-testid="submit-note"
						>
							{submit.note}
						</p>
					{/if}
					<div>
						<Button
							variant={progress.submitted ? 'secondary' : 'primary'}
							disabled={!submit.enabled || submitting}
							aria-describedby={submit.note ? 'submit-note' : undefined}
							aria-busy={submitting}
							onclick={onSubmit}
							data-testid="submit-assignment"
						>
							{#if submitting}
								<CircleNotch
									size={16}
									weight="bold"
									class="animate-spin motion-reduce:animate-none"
									aria-hidden="true"
								/>
							{/if}
							{progress.submitted ? 'Kumpulkan lagi' : 'Kumpulkan'}
						</Button>
					</div>
					{#if submitError}
						<p
							role="alert"
							class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
							data-testid="submit-error"
						>
							{submitError}
						</p>
					{/if}
				{/if}
			</div>
		</li>
	{/each}
</ol>
