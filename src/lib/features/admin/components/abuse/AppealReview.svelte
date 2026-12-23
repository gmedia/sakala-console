<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import WarningIcon from 'phosphor-svelte/lib/WarningIcon';
	import type { AbuseAppeal, AbuseReportDetail } from '$lib/api/resources/admin/abuse-reports';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { formatWibDateTime } from '../../format';
	import type { ReportAction } from '../../abuse-actions';
	import ReportedText from './ReportedText.svelte';

	type Props = {
		detail: AbuseReportDetail;
		appeal: AbuseAppeal;
		/** Null once decided. */
		onAction: ((action: ReportAction) => void) | null;
	};
	let { detail, appeal, onAction }: Props = $props();

	const currentUser = useCurrentUser();
	const ownAppeal = $derived(
		appeal.appellant !== null && appeal.appellant.id === currentUser.data?.id
	);
	const conflict = $derived(
		[
			appeal.suspended_by_you ? 'yang menangguhkan proyek ini' : null,
			ownAppeal ? 'yang mengajukan banding ini' : null
		]
			.filter(Boolean)
			.join(' dan ')
	);

	function decide(kind: 'lift' | 'uphold') {
		onAction?.({
			kind,
			reference: detail.report.reference,
			project: detail.report.project,
			ownSuspension: appeal.suspended_by_you
		});
	}
</script>

<div class="grid min-w-0 gap-4 sm:grid-cols-2">
	<section aria-labelledby="appeal-suspension" class="surface-card flex min-w-0 flex-col gap-2 p-4">
		<h2 id="appeal-suspension" class="text-base">Penangguhan</h2>
		{#if appeal.suspension}
			<ReportedText
				text={appeal.suspension.reason ?? 'Alasannya tidak tercatat.'}
				testid="appeal-suspension-reason"
			/>
			<p class="text-xs text-muted">
				{formatWibDateTime(appeal.suspension.suspended_at)}{appeal.suspension.automatic
					? ', otomatis oleh detektor'
					: appeal.suspension.suspended_by
						? `, oleh ${appeal.suspension.suspended_by.name}`
						: ''}
			</p>
		{:else}
			<p class="text-sm text-muted">Penangguhannya tidak tercatat.</p>
		{/if}
	</section>
	<section aria-labelledby="appeal-message" class="surface-card flex min-w-0 flex-col gap-2 p-4">
		<h2 id="appeal-message" class="text-base">Banding</h2>
		<ReportedText
			text={detail.description ?? 'Isinya sudah dihapus bersama akunnya.'}
			testid="appeal-message-text"
		/>
		<p class="text-xs text-muted">
			{formatWibDateTime(detail.report.created_at)}{appeal.appellant
				? `, oleh ${appeal.appellant.name}`
				: ''}
		</p>
	</section>
</div>

{#if onAction}
	<section aria-labelledby="appeal-decision" class="surface-card flex min-w-0 flex-col gap-3 p-4">
		<h2 id="appeal-decision" class="text-base">Keputusan</h2>
		{#if conflict}
			<div
				class="flex items-start gap-2 rounded-control border border-warning/30 bg-accent-soft px-3 py-2 text-sm text-foreground"
				data-testid="appeal-conflict"
			>
				<WarningIcon size={18} class="mt-0.5 shrink-0 text-warning-dark" aria-hidden="true" />
				<p>
					<strong class="font-semibold">Kamu {conflict}.</strong>
					Sebaiknya admin lain yang memutuskan. Kalau tidak ada, kamu tetap bisa, dan audit log mencatatnya.
				</p>
			</div>
		{/if}
		<!-- Neither answer is dressed as the expected one. -->
		<div class="flex flex-col gap-2 sm:flex-row">
			<Button variant="secondary" onclick={() => decide('lift')}>Buka penangguhan</Button>
			<Button variant="secondary" onclick={() => decide('uphold')}>Kuatkan penangguhan</Button>
		</div>
	</section>
{/if}
