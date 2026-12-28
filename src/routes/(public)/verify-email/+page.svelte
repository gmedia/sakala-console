<script lang="ts">
	import WarningIcon from 'phosphor-svelte/lib/WarningIcon';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import { page } from '$app/state';
	import { confirmEmailVerification } from '$lib/api/resources/email-links';
	import EmailLinkConfirm from '$lib/features/auth/components/EmailLinkConfirm.svelte';
	import { startsCampusVerification } from '$lib/features/auth/email-link-confirm';
	import { pageTitle } from '$lib/utils/page-title';

	// Where the API sends the browser of an email link (sakala-api, EmailLinkConfirmation).
	const search = page.url.search;
	const campus = startsCampusVerification(page.url.searchParams);

	/** Replaces this entry, so the signed query leaves the address bar once it has been used. */
	function showResult(query: string) {
		return goto(`${resolve('/email-verified')}?${query}` as ResolvedPathname, {
			replaceState: true
		});
	}

	async function confirm() {
		const result = await confirmEmailVerification(search);
		await showResult(result ? `status=success&campus=${result}` : 'status=success');
	}
</script>

<svelte:head>
	<title>{pageTitle('Verifikasi email')}</title>
	<!-- The address holds a signed link; never send it as a referrer. -->
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<EmailLinkConfirm
	title="Verifikasi email kamu"
	description="Tekan tombolnya untuk memverifikasi email ini, lalu kamu bisa masuk ke Sakala."
	confirmLabel={campus ? 'Verifikasi email dan kampus' : 'Verifikasi email'}
	pendingLabel="Memverifikasi..."
	{confirm}
	onInvalid={() => showResult('status=error')}
>
	{#snippet notice()}
		{#if campus}
			<div
				class="flex items-start gap-3 rounded-control border border-warning/40 bg-accent-soft p-4 text-sm text-foreground"
			>
				<WarningIcon size={20} class="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
				<div class="min-w-0 space-y-2">
					<p class="font-semibold">Tombol ini juga menyalakan verifikasi kampus</p>
					<p>
						Berlaku untuk workspace pribadi akun yang mendaftar, dan bisa dilepas kapan saja di
						Pengaturan, tab Kampus.
					</p>
					<p>
						<strong class="font-semibold">Bukan kamu yang mendaftar? Tutup halaman ini.</strong>
						Kalau tombolnya ditekan, akun orang lain memakai alamat kampusmu.
					</p>
				</div>
			</div>
		{:else}
			<p class="text-center text-sm text-foreground">
				Bukan kamu yang mendaftar di Sakala? Tutup halaman ini, dan tidak ada yang berubah.
			</p>
		{/if}
	{/snippet}
</EmailLinkConfirm>
