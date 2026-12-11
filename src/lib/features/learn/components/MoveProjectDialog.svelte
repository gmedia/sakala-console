<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import type { Project } from '$lib/features/projects/type';
	import { useActiveWorkspace } from '$lib/features/workspaces/access.svelte';
	import { MOVE_COPY, moveRefusal, type MoveRefusal } from '../lifecycle';
	import { createMoveProjectMutation } from '../mutations';

	/**
	 * Moving a project out of a class seat into the participant's own personal workspace (design §8).
	 * Everything moves or nothing does; the dialog says what goes with it before, and every limit
	 * that does not fit after a refusal.
	 */
	type Props = {
		open: boolean;
		project: Pick<Project, 'id' | 'name' | 'databases' | 'buckets' | 'valkeys'> & {
			public_url?: string | null;
		};
		returnFocus?: () => HTMLElement | null | undefined;
	};

	let { open = $bindable(), project, returnFocus }: Props = $props();

	const workspaces = useActiveWorkspace();
	const personal = $derived(workspaces.workspaces.find((item) => item.type === 'personal') ?? null);
	const mutation = createMoveProjectMutation();
	let refusal = $state<MoveRefusal | null>(null);

	const attached = $derived(
		[
			...(project.databases ?? []).map((item) => `database ${item.name}`),
			...(project.buckets ?? []).map((item) => `bucket ${item.name}`),
			...(project.valkeys ?? []).map((item) => `Valkey ${item.name}`)
		].join(', ')
	);

	$effect(() => {
		if (open) refusal = null;
	});

	async function move() {
		refusal = null;
		try {
			await mutation.mutateAsync({ projectId: project.id });
			open = false;
			toast.success(MOVE_COPY.done(project.name ?? 'Proyek ini'));
			// The project now lives in the personal workspace, so the Console follows it there.
			if (personal) workspaces.select(personal.id);
		} catch (error) {
			refusal = moveRefusal(error);
		}
	}
</script>

<Dialog
	bind:open
	title={`Pindahkan ${project.name ?? 'proyek ini'}?`}
	confirmLabel={mutation.isPending ? MOVE_COPY.busy : MOVE_COPY.short}
	loading={mutation.isPending}
	{returnFocus}
	onConfirm={move}
>
	<div class="flex flex-col gap-3 text-sm text-foreground" data-testid="move-project-dialog">
		<p>
			Proyek pindah ke {personal ? `workspace pribadimu, ${personal.name}` : 'workspace pribadimu'},
			dan tidak bisa dikembalikan ke ruang kelas.
		</p>
		<ul class="list-disc space-y-1 pl-5" data-testid="move-project-what">
			<li>Ikut pindah: deployment, variabel, proses, jadwal, dan custom domain.</li>
			{#if attached}
				<li>Juga yang terpasang: {attached}.</li>
			{/if}
			<li>Alamatnya tetap{project.public_url ? ` ${project.public_url}` : ''}.</li>
			<li>
				Penugasan yang menautkan proyek ini dilepas. Pengajar tetap melihat yang sudah kamu
				kumpulkan.
			</li>
		</ul>
		{#if refusal}
			<div
				role="alert"
				class="flex flex-col gap-2 rounded-control border border-error/20 bg-error/10 px-3 py-2"
				data-testid="move-project-error"
			>
				<p>{refusal.message}</p>
				{#if refusal.items.length > 0}
					<ul class="list-disc space-y-0.5 pl-5" data-testid="move-project-limits">
						{#each refusal.items as item (item.key)}
							<li><span class="font-medium">{item.label}</span>: {item.detail}</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	</div>
</Dialog>
