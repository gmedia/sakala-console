<script lang="ts">
	import Badge from '$lib/components/ui/Badge.svelte';
	import type { AbuseReport } from '$lib/api/resources/admin/abuse-reports';
	import {
		abuseSeverityLabel,
		abuseStatus,
		appealDecision,
		isAppealReport,
		isUrgentReport
	} from '../../abuse';

	type Props = { report: AbuseReport; decision?: string | null };
	let { report, decision = null }: Props = $props();

	const status = $derived(decision ? appealDecision(decision) : abuseStatus(report.status));
</script>

{#if isUrgentReport(report)}<Badge tone="error">Mendesak</Badge>{/if}
{#if isAppealReport(report)}<Badge tone="warning">Banding</Badge>{/if}
<Badge tone={status.tone}>{status.label}</Badge>
{#if report.severity}
	<Badge tone={report.severity === 'high' ? 'error' : 'neutral'}
		>Keparahan: {abuseSeverityLabel(report.severity)}</Badge
	>
{/if}
