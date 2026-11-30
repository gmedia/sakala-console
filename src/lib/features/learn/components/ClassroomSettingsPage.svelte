<script lang="ts">
	import type { Classroom } from '$lib/api/resources/classrooms';
	import FormPageLayout from '$lib/components/layout/templates/FormPageLayout.svelte';
	import { isTeacher } from '../presentation';
	import ClassroomDangerZone from './ClassroomDangerZone.svelte';
	import ClassroomStaffCard from './ClassroomStaffCard.svelte';

	/**
	 * The class's settings (design §7): its staff, then deleting the class last, for teachers. A
	 * mentor reads the staff without any button.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();
</script>

{#snippet danger()}
	<ClassroomDangerZone {classroom} />
{/snippet}

<FormPageLayout after={isTeacher(classroom) ? danger : undefined}>
	<ClassroomStaffCard {classroom} />
</FormPageLayout>
