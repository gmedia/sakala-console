<script lang="ts">
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import PanelNextSteps from '$lib/components/panel/PanelNextSteps.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { formatDate } from '$lib/utils/date';
	import { classroomStageBadges, surveyOffered } from '../lifecycle';
	import { ROLE_LABELS, deriveClassroomSteps, isTeacher } from '../presentation';
	import { createClassroomQuery, createClassroomSurveyQuery } from '../queries';
	import { seatUsage } from '../roster';
	import {
		JOIN_LINK_ANCHOR,
		classroomImportHref,
		classroomParticipantsHref,
		classroomSettingsHref
	} from '../routes';
	import ClassroomGate from './ClassroomGate.svelte';
	import ParticipantClassroomPage from './ParticipantClassroomPage.svelte';
	import SeatUsageMeter from './SeatUsageMeter.svelte';

	/**
	 * The class's Ringkasan: its facts and its places. The link and the roster live on Peserta, the
	 * staff and deleting on Pengaturan, assignments on Penugasan. A participant, whom the class
	 * itself refuses, gets their own assignments here instead.
	 */
	type Props = { classroomId: string };

	let { classroomId }: Props = $props();

	// Shares the gate's query; only for the survey step, which is for teachers of an ended class.
	const classroomQuery = createClassroomQuery(() => classroomId);
	const surveyQuery = createClassroomSurveyQuery(
		() => classroomId,
		() => isTeacher(classroomQuery.data)
	);
	const surveyStep = $derived(
		surveyQuery.data && surveyOffered(surveyQuery.data) && !surveyQuery.data.answered
	);
</script>

<ClassroomGate {classroomId}>
	{#snippet participant()}
		<ParticipantClassroomPage {classroomId} />
	{/snippet}
	{#snippet children(classroom)}
		{@const participantsHref = classroomParticipantsHref(classroom.id)}
		{@const steps = [
			...deriveClassroomSteps(classroom, {
				joinLink: `${participantsHref}#${JOIN_LINK_ANCHOR}`,
				importRoster: classroomImportHref(classroom.id)
			}),
			...(surveyStep
				? [
						{
							id: 'survey',
							label: 'Isi survei pengajar',
							href: `${classroomSettingsHref(classroom.id)}#survei`
						}
					]
				: [])
		]}
		{#snippet panel()}
			<PanelNextSteps {steps} />
		{/snippet}
		<!-- The form template: the class and its places left, the next step right. -->
		<FormPageLayout panelLabel="Langkah kelas" panel={steps.length > 0 ? panel : undefined}>
			<section class="flex min-w-0 flex-col gap-2" aria-labelledby="classroom-title">
				<h2
					id="classroom-title"
					class="min-w-0 font-display text-2xl font-semibold wrap-anywhere text-foreground"
				>
					{classroom.name}
				</h2>
				<ul
					class="flex flex-wrap items-center gap-1.5"
					aria-label="Fakta kelas"
					data-testid="classroom-facts"
				>
					{#each classroomStageBadges(classroom) as badge (badge.key)}
						<li><Badge tone={badge.tone}>{badge.label}</Badge></li>
					{/each}
					<li><Badge tone="neutral">Selesai {formatDate(classroom.ends_at)}</Badge></li>
					<li><Badge tone="neutral">Arsip {classroom.archive_days} hari</Badge></li>
					{#if classroom.asks_student_number}
						<li><Badge tone="neutral">NIM diminta</Badge></li>
					{/if}
					{#if classroom.role}
						<li>
							<Badge tone="running">
								<span class="sr-only">Peranmu:</span>
								{ROLE_LABELS[classroom.role] ?? classroom.role}
							</Badge>
						</li>
					{/if}
				</ul>
			</section>

			<section
				class="surface-card flex flex-col gap-4 p-4 sm:p-6"
				aria-labelledby="participants-heading"
				data-testid="participants-card"
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h3 id="participants-heading" class="text-base font-semibold text-foreground">Peserta</h3>
					<Button href={participantsHref} variant="secondary" size="sm">Lihat peserta</Button>
				</div>
				<SeatUsageMeter
					usage={seatUsage(classroom)}
					expiredHref={`${participantsHref}?status=expired`}
				/>
			</section>
		</FormPageLayout>
	{/snippet}
</ClassroomGate>
