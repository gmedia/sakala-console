<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { ApiError } from '$lib/api/errors';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ErrorBlock from '$lib/components/feedback/ErrorBlock.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import Button from '$lib/components/ui/Button.svelte';
	import { LEARN_COPY, learnErrorMessage } from '../presentation';
	import { createClassroomQuery } from '../queries';

	/**
	 * Every page of one class reads the class first: loading, "not yours" (403), gone (404), or a
	 * failed read are said the same way on each, and the page only renders once the class is there.
	 */
	type Props = {
		classroomId: string;
		children: Snippet<[Classroom]>;
		/**
		 * What a participant sees instead. The class itself answers 403 to them (it is for staff), so
		 * on a 403 this renders, and it asks its own participant endpoint.
		 */
		participant?: Snippet;
	};

	let { classroomId, children, participant }: Props = $props();

	const query = createClassroomQuery(() => classroomId);
	const classroom = $derived(query.data);
	const forbidden = $derived(query.error instanceof ApiError && query.error.isForbidden);
	const missing = $derived(query.error instanceof ApiError && query.error.status === 404);
</script>

{#if query.isPending}
	<div class="flex flex-col gap-4" role="status" aria-label="Memuat kelas">
		<div class="skeleton h-10 w-1/3"></div>
		<div class="skeleton h-40 w-full"></div>
	</div>
{:else if forbidden && participant}
	{@render participant()}
{:else if forbidden || missing}
	<EmptyState
		icon={ClassroomIcon}
		tone="muted"
		title={forbidden ? 'Kelas ini bukan untukmu' : 'Kelas tidak ditemukan'}
		description={forbidden
			? LEARN_COPY.notStaff
			: 'Kelas ini mungkin sudah dihapus, atau fitur Kelas sedang dimatikan.'}
	>
		{#snippet action()}
			<Button href={resolve('/kelas')} variant="secondary">Semua kelas</Button>
		{/snippet}
	</EmptyState>
{:else if query.isError || !classroom}
	<ErrorBlock
		title="Kelas belum bisa dimuat"
		description={learnErrorMessage(
			query.error,
			'load',
			'Kelas belum bisa dimuat. Muat ulang halaman.'
		)}
		onRetry={() => query.refetch()}
	/>
{:else}
	{@render children(classroom)}
{/if}
