<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { ApiError } from '$lib/api/errors';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { createLeaveWorkspaceMutation } from '../mutations';
	import { workspaceErrorMessage } from '../presentation';

	type Props = {
		open: boolean;
		workspace: Pick<Workspace, 'id' | 'name'>;
		/** Said instead of the usual text when the only owner is refused. */
		lastOwnerMessage?: string;
		returnFocus?: () => HTMLElement | null | undefined;
	};

	let { open = $bindable(false), workspace, lastOwnerMessage, returnFocus }: Props = $props();

	const leaveMutation = createLeaveWorkspaceMutation();
	let errorMessage = $state<string | null>(null);
	let busy = false;

	$effect(() => {
		if (open) errorMessage = null;
	});

	async function handleLeave() {
		if (busy) return;
		busy = true;
		errorMessage = null;
		const { id, name } = workspace;
		try {
			// Forgets the workspace and makes the personal one active (see forget.ts), so the page this
			// was opened from has nothing left to show.
			await leaveMutation.mutateAsync(id);
			open = false;
			toast.success(`Kamu sudah keluar dari ${name}.`);
			void goto(resolve('/projects'), { replaceState: true });
		} catch (error) {
			errorMessage =
				lastOwnerMessage && error instanceof ApiError && error.code === 'LAST_WORKSPACE_OWNER'
					? lastOwnerMessage
					: workspaceErrorMessage(error, 'Kamu belum bisa keluar dari workspace ini.');
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	bind:open
	variant="destructive"
	title={`Keluar dari ${workspace.name}?`}
	confirmLabel={leaveMutation.isPending ? 'Keluar...' : 'Keluar'}
	cancelLabel="Tetap di sini"
	loading={leaveMutation.isPending}
	{returnFocus}
	onConfirm={handleLeave}
>
	<div class="flex flex-col gap-3 text-sm text-foreground">
		<p>
			Kamu langsung kehilangan akses ke proyek di workspace ini. Untuk kembali, kamu perlu undangan
			baru.
		</p>
		{#if errorMessage}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
			>
				{errorMessage}
			</p>
		{/if}
	</div>
</Dialog>
