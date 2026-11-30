<script lang="ts">
	import Copy from 'phosphor-svelte/lib/Copy';
	import LinkIcon from 'phosphor-svelte/lib/Link';
	import { toast } from 'svelte-sonner';
	import { ApiError, LEARN_ERROR_CODES } from '$lib/api/errors';
	import type { Classroom } from '$lib/api/resources/classrooms';
	import { publicConfig } from '$lib/config/public';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { copyWithToast } from '$lib/utils/clipboard';
	import { formatDate } from '$lib/utils/date';
	import { createCreateJoinLinkMutation, createRevokeJoinLinkMutation } from '../mutations';
	import { classroomPhase, isTeacher, joinUrl, learnErrorMessage } from '../presentation';
	import { createClassroomJoinLinkQuery } from '../queries';

	type Props = {
		classroom: Classroom;
		anchor: string;
		/** 2 where the card sits right under the page heading, 3 under a section heading. */
		headingLevel?: 2 | 3;
	};

	let { classroom, anchor, headingLevel = 3 }: Props = $props();

	const teacher = $derived(isTeacher(classroom));
	const ended = $derived(classroomPhase(classroom) !== 'active');
	const hasLink = $derived(Boolean(classroom.join_link_expires_at));

	// Teachers read the link again to copy it; mentors only see when it expires.
	const linkQuery = createClassroomJoinLinkQuery(
		() => classroom.id,
		() => teacher && hasLink && !ended
	);
	const createLink = createCreateJoinLinkMutation();
	const revokeLink = createRevokeJoinLinkMutation();

	const url = $derived(linkQuery.data ? joinUrl(linkQuery.data.token, publicConfig.appUrl) : null);
	// The API keeps the token encrypted with its APP_KEY; after a key change it cannot be read back.
	const unreadable = $derived(
		linkQuery.error instanceof ApiError &&
			linkQuery.error.code === LEARN_ERROR_CODES.joinLinkMissing
	);

	let replaceOpen = $state(false);
	let revokeOpen = $state(false);
	let actionError = $state<string | null>(null);

	async function make() {
		actionError = null;
		try {
			await createLink.mutateAsync(classroom);
			replaceOpen = false;
			toast.success(
				hasLink ? 'Tautan kelas diganti. Tautan lama tidak berlaku lagi.' : 'Tautan kelas dibuat.'
			);
		} catch (error) {
			replaceOpen = false;
			actionError = learnErrorMessage(error, 'link', 'Tautan belum dibuat. Coba lagi.');
		}
	}

	async function revoke() {
		actionError = null;
		try {
			await revokeLink.mutateAsync(classroom);
			revokeOpen = false;
			toast.success('Tautan kelas dicabut.');
		} catch (error) {
			revokeOpen = false;
			actionError = learnErrorMessage(error, 'link', 'Tautan belum dicabut. Coba lagi.');
		}
	}

	function copy() {
		if (!url) return;
		void copyWithToast(url, {
			success: 'Tautan kelas disalin.',
			failure: 'Browser menolak akses clipboard. Salin tautannya secara manual.'
		});
	}
</script>

<section
	id={anchor}
	class="surface-card flex scroll-mt-6 flex-col gap-4 p-4 sm:p-6"
	aria-labelledby="join-link-heading"
	data-testid="join-link-card"
>
	<div class="flex flex-col gap-1">
		<svelte:element
			this={`h${headingLevel}`}
			id="join-link-heading"
			class="flex items-center gap-2 text-base font-semibold text-foreground"
		>
			<LinkIcon size={18} aria-hidden="true" />
			Tautan kelas
		</svelte:element>
		<p class="text-sm text-foreground/70">Peserta bergabung lewat tautan ini setelah masuk.</p>
	</div>

	{#if ended}
		<p class="text-sm text-foreground" data-testid="join-link-ended">
			Kelas sudah selesai, jadi tautan baru tidak bisa dibuat.
		</p>
	{:else if !teacher}
		<p class="text-sm text-foreground" data-testid="join-link-staff-note">
			{#if classroom.join_link_expires_at}
				Berlaku sampai {formatDate(classroom.join_link_expires_at)}. Hanya pengajar yang bisa
				menyalinnya.
			{:else}
				Belum ada tautan. Pengajar kelas yang membuatnya.
			{/if}
		</p>
	{:else if !hasLink}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm text-foreground" data-testid="join-link-none">Belum ada tautan.</p>
			<Button
				onclick={make}
				disabled={createLink.isPending}
				aria-busy={createLink.isPending}
				data-testid="create-join-link"
			>
				Buat tautan kelas
			</Button>
		</div>
	{:else}
		{#if linkQuery.isPending}
			<div class="skeleton h-11 w-full" role="status" aria-label="Memuat tautan kelas"></div>
		{:else if url}
			<div class="flex flex-col gap-1.5">
				<label for="join-link-url" class="text-sm font-medium text-foreground">Alamat tautan</label>
				<div class="flex min-w-0 gap-2">
					<input
						id="join-link-url"
						readonly
						value={url}
						class="control-input min-w-0 flex-1 font-mono text-xs"
						onfocus={(event) => event.currentTarget.select()}
						data-testid="join-link-url"
					/>
					<Button variant="secondary" onclick={copy} data-testid="copy-join-link">
						<Copy size={16} aria-hidden="true" />
						Salin
					</Button>
				</div>
			</div>
		{:else if unreadable}
			<p class="text-sm text-foreground" data-testid="join-link-unreadable">
				Tautan ini masih berlaku tetapi tidak bisa disalin lagi. Ganti tautan untuk mendapat yang
				baru.
			</p>
		{:else if linkQuery.isError}
			<p class="text-sm text-foreground" role="alert">
				{learnErrorMessage(
					linkQuery.error,
					'link',
					'Tautan belum bisa dimuat. Muat ulang halaman.'
				)}
			</p>
		{/if}

		<div class="flex flex-wrap items-center justify-between gap-3">
			{#if classroom.join_link_expires_at}
				<p class="text-sm text-foreground" data-testid="join-link-expiry">
					Berlaku sampai {formatDate(classroom.join_link_expires_at)}
				</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="secondary"
					size="sm"
					onclick={() => (replaceOpen = true)}
					data-testid="replace-join-link"
				>
					Ganti tautan
				</Button>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => (revokeOpen = true)}
					data-testid="revoke-join-link"
				>
					Cabut
				</Button>
			</div>
		</div>
	{/if}

	{#if actionError}
		<p
			role="alert"
			class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
			data-testid="join-link-error"
		>
			{actionError}
		</p>
	{/if}
</section>

<Dialog
	bind:open={replaceOpen}
	title="Ganti tautan kelas?"
	description="Tautan lama langsung berhenti berlaku. Peserta yang sudah bergabung tidak terpengaruh."
	confirmLabel={createLink.isPending ? 'Mengganti...' : 'Ganti tautan'}
	loading={createLink.isPending}
	onConfirm={make}
/>

<Dialog
	bind:open={revokeOpen}
	title="Cabut tautan kelas?"
	description="Tidak ada yang bisa bergabung sampai kamu membuat tautan baru. Peserta yang sudah bergabung tidak terpengaruh."
	confirmLabel={revokeLink.isPending ? 'Mencabut...' : 'Cabut tautan'}
	variant="destructive"
	loading={revokeLink.isPending}
	onConfirm={revoke}
/>
