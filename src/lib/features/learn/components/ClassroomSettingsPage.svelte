<script lang="ts">
	import type { Classroom } from '$lib/api/resources/classrooms';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import { surveyOffered } from '../lifecycle';
	import { isTeacher } from '../presentation';
	import { createClassroomSurveyQuery } from '../queries';
	import ClassroomDangerZone from './ClassroomDangerZone.svelte';
	import ClassroomScheduleCard from './ClassroomScheduleCard.svelte';
	import ClassroomStaffCard from './ClassroomStaffCard.svelte';
	import ClassroomSurveyCard from './ClassroomSurveyCard.svelte';

	/**
	 * The class's settings (design §7): the survey once the class ended, its schedule, its staff,
	 * then ending and deleting the class last, for teachers. A mentor reads them without buttons.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const teacher = $derived(isTeacher(classroom));
	// Mentors get a plain 403 for the survey, so it is only asked for teachers.
	const surveyQuery = createClassroomSurveyQuery(
		() => classroom.id,
		() => teacher
	);
	const survey = $derived(surveyQuery.data);
</script>

{#snippet danger()}
	<ClassroomDangerZone {classroom} />
{/snippet}

<FormPageLayout after={teacher ? danger : undefined}>
	{#if survey && surveyOffered(survey)}
		<ClassroomSurveyCard classroomId={classroom.id} {survey} />
	{/if}
	<ClassroomScheduleCard {classroom} />
	<ClassroomStaffCard {classroom} />
</FormPageLayout>
