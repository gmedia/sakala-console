<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { ApiError } from '$lib/api/errors';
	import type { Workspace } from '$lib/api/resources/workspaces';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { useActiveWorkspace } from '../access.svelte';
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

	const workspaces = useActiveWorkspace();
	const leaveMutation = createLeaveWorkspaceMutation(async () => {
		// The project list follows the active workspace, so it must not open on the one just left.
		const personal = workspaces.workspaces.find((item) => item.type === 'personal');
		if (personal) workspaces.select(personal.id);
		await goto(resolve('/projects'), { replaceState: true });
	});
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
			await leaveMutation.mutateAsync(id);
			open = false;
			toast.success(`Kamu sudah keluar dari ${name}.`);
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
