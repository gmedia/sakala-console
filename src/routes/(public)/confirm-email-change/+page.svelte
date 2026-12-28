<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import { page } from '$app/state';
	import { confirmEmailChange } from '$lib/api/resources/email-links';
	import EmailLinkConfirm from '$lib/features/auth/components/EmailLinkConfirm.svelte';
	import type { EmailLinkStatus } from '$lib/features/auth/email-link-status';
	import { pageTitle } from '$lib/utils/page-title';

	// Where the API sends the browser of an email link (sakala-api, EmailLinkConfirmation).
	const search = page.url.search;

	/** Replaces this entry, so the signed query leaves the address bar once it has been used. */
	function showResult(status: EmailLinkStatus) {
		return goto(`${resolve('/email-changed')}?status=${status}` as ResolvedPathname, {
			replaceState: true
		});
	}

	async function confirm() {
		await confirmEmailChange(search);
		await showResult('success');
	}
</script>

<svelte:head>
	<title>{pageTitle('Konfirmasi email baru')}</title>
	<!-- The address holds a signed link; never send it as a referrer. -->
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<EmailLinkConfirm
	title="Konfirmasi email baru kamu"
	description="Setelah tombolnya ditekan, akun Sakala kamu memakai alamat yang menerima email ini."
	confirmLabel="Pakai email baru ini"
	pendingLabel="Mengganti email..."
	{confirm}
	onInvalid={() => showResult('error')}
>
	{#snippet notice()}
		<p class="text-center text-sm text-foreground">
			Bukan kamu yang meminta ganti email? Tutup halaman ini, dan tidak ada yang berubah.
		</p>
	{/snippet}
</EmailLinkConfirm>
