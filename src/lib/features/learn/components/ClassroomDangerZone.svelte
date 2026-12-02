<script lang="ts">
	// classroomsHref() resolves the link.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { goto } from '$app/navigation';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { toast } from 'svelte-sonner';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { createDeleteClassroomMutation, createEndClassroomMutation } from '../mutations';
	import { END_COPY, purgeDateIfEndedNow, scheduleErrorMessage, scheduleState } from '../lifecycle';
	import { learnErrorMessage, notEmptyReason } from '../presentation';
	import { classroomsHref } from '../routes';

	/**
	 * Last on the page, for its teachers: ending the class now while it runs, then deleting it. Only
	 * an empty class is deleted.
	 */
	type Props = { classroom: Classroom };

	let { classroom }: Props = $props();

	const deleteMutation = createDeleteClassroomMutation();
	const blocked = $derived(
		classroom.participants_count > 0 ? notEmptyReason(classroom.participants_count) : null
	);

	const canEnd = $derived(scheduleState(classroom).canEnd);
	const endMutation = createEndClassroomMutation();
	let endOpen = $state(false);
	let endTrigger = $state<HTMLElement | null>(null);
	let endError = $state<string | null>(null);
	// The purge date as it would be if ended now, fixed when the dialog opens.
	let endPurgeAt = $state('');

	function askEnd() {
		endError = null;
		endPurgeAt = purgeDateIfEndedNow(classroom);
		endOpen = true;
	}

	async function end() {
		endError = null;
		try {
			await endMutation.mutateAsync({ classroomId: classroom.id });
			endOpen = false;
			toast.success(END_COPY.done(classroom.name));
		} catch (failure) {
			endError = scheduleErrorMessage(failure, 'Kelas belum diakhiri. Coba lagi.');
		}
	}

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);
	let error = $state<string | null>(null);

	async function remove() {
		error = null;
		try {
			await deleteMutation.mutateAsync(classroom);
			open = false;
			toast.success(`Kelas ${classroom.name} dihapus.`);
			await goto(classroomsHref());
		} catch (failure) {
			error = learnErrorMessage(failure, 'delete', 'Kelas belum terhapus. Coba lagi.');
		}
	}
</script>

<section
	class="flex min-w-0 flex-col gap-3 rounded-card border border-error/30 bg-surface p-4 sm:p-5"
	aria-labelledby="classroom-danger-title"
	data-testid="classroom-danger-zone"
>
	<h2 id="classroom-danger-title" class="sr-only">Zona berbahaya</h2>
	{#if canEnd}
		<div
			class="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border pb-3"
		>
			<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
				<h3 class="text-base text-error-dark">{END_COPY.title}</h3>
				<p class="text-sm text-foreground">{END_COPY.body}</p>
			</div>
			<Button
				variant="danger"
				size="sm"
				bind:ref={endTrigger}
				onclick={askEnd}
				data-testid="end-classroom"
			>
				{END_COPY.action}
			</Button>
		</div>
	{/if}
	<div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
		<div class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
			<h3 class="text-base text-error-dark">Hapus kelas</h3>
			<p class="text-sm text-foreground">Kelas dan tautannya dihapus, tidak bisa dibatalkan.</p>
		</div>
		<Button
			variant="danger"
			size="sm"
			bind:ref={trigger}
			disabled={Boolean(blocked)}
			aria-describedby={blocked ? 'classroom-delete-blocked' : undefined}
			onclick={() => {
				error = null;
				open = true;
			}}
			data-testid="delete-classroom"
		>
			<Trash size={16} aria-hidden="true" />
			Hapus kelas
		</Button>
	</div>
	{#if blocked}
		<p
			id="classroom-delete-blocked"
			class="text-sm text-foreground"
			data-testid="classroom-delete-blocked"
		>
			{blocked}
		</p>
	{/if}
</section>

<Dialog
	bind:open
	title={`Hapus ${classroom.name}?`}
	confirmLabel={deleteMutation.isPending ? 'Menghapus...' : 'Hapus kelas'}
	variant="destructive"
	loading={deleteMutation.isPending}
	returnFocus={() => trigger}
	onConfirm={remove}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="delete-classroom-dialog">
		<p>Kelas dan tautannya dihapus. Batas kelas workspace ini bertambah satu lagi.</p>
		{#if classroom.invitations_count > 0}
			<p data-testid="delete-classroom-invitations">
				{classroom.invitations_count} undangan yang belum diterima ikut dihapus, dan tautan di emailnya
				tidak berlaku lagi.
			</p>
		{/if}
		{#if error}
			<p role="alert" class="rounded-control border border-error/20 bg-error/10 px-3 py-2">
				{error}
			</p>
		{/if}
	</div>
</Dialog>

<Dialog
	bind:open={endOpen}
	title={`Akhiri ${classroom.name} sekarang?`}
	confirmLabel={endMutation.isPending ? END_COPY.busy : END_COPY.action}
	variant="destructive"
	loading={endMutation.isPending}
	returnFocus={() => endTrigger}
	onConfirm={end}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="end-classroom-dialog">
		<ul class="list-disc space-y-1 pl-5">
			{#each END_COPY.consequences(endPurgeAt || purgeDateIfEndedNow(classroom)) as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
		<p>{END_COPY.reopen}</p>
		{#if endError}
			<p role="alert" class="rounded-control border border-error/20 bg-error/10 px-3 py-2">
				{endError}
			</p>
		{/if}
	</div>
</Dialog>
