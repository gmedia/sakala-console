<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '$lib/components/ui/Button.svelte';
	import AuthSplitLayout from '$lib/features/auth/components/AuthSplitLayout.svelte';
	import { adminEnrolmentHref } from '$lib/features/two-factor/admin-return';
	import { pageTitle } from '$lib/utils/page-title';
	import { ADMIN_TWO_FACTOR_COPY as COPY } from '../two-factor-copy';

	type Props = {
		/**
		 * Reads the status again, for someone who turned it on in another tab or on another device.
		 * Resolves to whether it could be read; when it is on, this page is gone by then.
		 */
		onCheck: () => Promise<boolean>;
	};

	let { onCheck }: Props = $props();

	const enrolmentHref = $derived(
		adminEnrolmentHref(page.url.pathname + page.url.search) as '/settings'
	);
	let checking = $state(false);
	let outcome = $state('');

	// It can replace an open admin page, and the element that had focus with it.
	$effect(() => {
		if (document.activeElement === document.body) {
			document.getElementById('main-content')?.focus();
		}
	});

	async function check() {
		if (checking) return;
		checking = true;
		outcome = '';
		outcome = (await onCheck()) ? COPY.gateStillOff : COPY.gateCheckFailed;
		checking = false;
	}
</script>

<svelte:head><title>{pageTitle(COPY.gateTitle, 'Admin')}</title></svelte:head>

<AuthSplitLayout title={COPY.gateTitle} description={COPY.gateLead}>
	<div class="flex flex-col gap-6" data-testid="admin-two-factor-gate">
		<p class="text-sm text-foreground">{COPY.gateBody}</p>
		<Button size="lg" class="w-full" href={enrolmentHref}>
			{COPY.gateAction}
		</Button>
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
			<a
				href={resolve('/projects')}
				class="inline-flex min-h-6 items-center font-medium text-primary-dark underline underline-offset-2"
			>
				{COPY.gateLeave}
			</a>
			<!-- Not `disabled`, which would drop keyboard focus while it checks. -->
			<Button variant="link" aria-disabled={checking} onclick={check}>
				{checking ? COPY.gateChecking : COPY.gateCheck}
			</Button>
		</div>
		<p class="text-sm text-foreground empty:hidden" role="status">
			{outcome}
		</p>
	</div>
</AuthSplitLayout>
