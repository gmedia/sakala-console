<script lang="ts">
	import { useQueryClient } from '@tanstack/svelte-query';
	import { getErrorMessage } from '$lib/api/errors';
	import { queryKeys } from '$lib/api/query-keys';
	import Button from '$lib/components/ui/Button.svelte';
	import { settingsHref } from '$lib/features/settings/tabs';
	import { pageTitle } from '$lib/utils/page-title';
	import {
		CONSENT_REQUIRED_MESSAGE,
		isOutdatedLegalVersion,
		LEGAL_VERSIONS_UNAVAILABLE_MESSAGE,
		legalConsentError
	} from '../legal-consent';
	import { acceptedVersions, legalChanges } from '../legal-changes';
	import { useAcceptLegalDocuments, useLogout } from '../mutations';
	import { useAuthOptions, useLegalDocumentStates } from '../queries';
	import AuthSplitLayout from './AuthSplitLayout.svelte';
	import LegalChanges from './LegalChanges.svelte';
	import LegalConsentField from './LegalConsentField.svelte';

	const client = useQueryClient();
	const options = useAuthOptions();
	const documents = useLegalDocumentStates();
	const accept = useAcceptLegalDocuments();
	const logout = useLogout();

	// A failed read keeps its old data, which must not go on naming versions the API refused.
	const states = $derived(documents.isSuccess ? documents.data : []);
	const changes = $derived(legalChanges(states));
	const hasChanges = $derived(changes.waiting.length + changes.informed.length > 0);
	const legal = $derived(acceptedVersions(states) ?? options.data?.legal);
	// The summary is given up after a moment, and then this is the screen without it.
	const loading = $derived(documents.isPending || (!legal && options.isPending));

	const shownVersions = $derived(
		legal ? `${legal.terms_version} ${legal.acceptable_use_version}` : ''
	);
	// A tick is for the versions on screen: when others take their place, it is asked for again.
	let checked = $derived.by(() => {
		void shownVersions;
		return false;
	});
	let consentError = $state('');
	let generalError = $state('');

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		consentError = '';
		generalError = '';
		if (!legal) return;
		if (!checked) {
			consentError = CONSENT_REQUIRED_MESSAGE;
			return;
		}

		try {
			await accept.mutateAsync({
				accept_terms: true,
				terms_version: legal.terms_version,
				acceptable_use_version: legal.acceptable_use_version
			});
		} catch (error) {
			if (isOutdatedLegalVersion(error)) {
				checked = false;
				void client.invalidateQueries({ queryKey: queryKeys.auth.options });
				// Once given up it stays so, or the form would make way for the skeleton again.
				if (documents.isSuccess) {
					void client.invalidateQueries({ queryKey: queryKeys.auth.legalAcceptance });
				}
			}
			const fieldMessage = legalConsentError(error);
			if (fieldMessage) consentError = fieldMessage;
			else generalError = getErrorMessage(error, 'Persetujuan belum tersimpan. Coba lagi.');
		}
	}
</script>

<svelte:head>
	<title>{pageTitle('Persetujuan')}</title>
</svelte:head>

<!-- The consent field links the privacy notice, so the footer does not repeat it. -->
<AuthSplitLayout
	title="Satu langkah lagi"
	description={changes.waiting.length > 0
		? 'Dokumen Sakala diperbarui. Baca perubahannya, lalu setujui untuk melanjutkan.'
		: 'Sebelum memakai Sakala, baca dan setujui dokumen berikut.'}
	privacyLinkInBody={Boolean(legal) && !loading}
>
	<div class="space-y-6">
		{#if loading}
			<div class="skeleton h-32" role="status" aria-label="Memuat dokumen"></div>
		{:else if !legal}
			<div class="space-y-3" role="alert">
				<p class="text-sm text-foreground">{LEGAL_VERSIONS_UNAVAILABLE_MESSAGE}</p>
				<Button variant="secondary" disabled={options.isFetching} onclick={() => options.refetch()}>
					{options.isFetching ? 'Memuat...' : 'Coba lagi'}
				</Button>
			</div>
		{:else}
			{#if hasChanges}
				<LegalChanges {...changes} />
			{/if}
			<form class="space-y-6" onsubmit={handleSubmit} novalidate>
				<LegalConsentField
					id="legal-accept"
					bind:checked
					error={consentError}
					disabled={accept.isPending}
					onchange={() => (consentError = '')}
				/>

				{#if generalError}
					<p class="text-sm text-error-dark" role="alert">{generalError}</p>
				{/if}

				<Button type="submit" size="lg" class="w-full" disabled={accept.isPending}>
					{accept.isPending ? 'Menyimpan...' : 'Setuju dan lanjutkan'}
				</Button>
			</form>
		{/if}

		<!-- Nobody has to agree first in order to leave: the API keeps both of these open. -->
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, plus a query -->
			<a
				href={settingsHref('account')}
				class="inline-flex min-h-6 items-center font-medium text-primary-dark underline underline-offset-2"
			>
				Unduh data atau hapus akun
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<Button variant="link" disabled={logout.isPending} onclick={() => logout.mutate()}>
				Keluar
			</Button>
		</div>
	</div>
</AuthSplitLayout>
