<script lang="ts">
	import type { Component } from 'svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { BucketIcon, DomainIcon, ValkeyIcon } from '$lib/components/icons';
	import type { AbuseReportDetail } from '$lib/api/resources/admin/abuse-reports';
	import {
		canDisableDomain,
		canLock,
		domainStatusLabel,
		lockRequested,
		resourceStatusLabel
	} from '../../abuse';
	import type { ReportAction } from '../../abuse-actions';

	type Props = {
		detail: AbuseReportDetail;
		/** False once the report is closed: what is here is then only shown. */
		canAct: boolean;
		/** The disable endpoint answers 404 while custom domains are off on the server. */
		domainsEnabled: boolean;
		onAction: (action: ReportAction) => void;
	};
	let { detail, canAct, domainsEnabled, onAction }: Props = $props();

	type Row = {
		key: string;
		icon: Component<{ size?: number; class?: string; 'aria-hidden'?: 'true' }>;
		kind: string;
		name: string;
		status: string;
		requested: boolean;
		button: string;
		action: ReportAction | null;
	};

	const rows = $derived.by((): Row[] => {
		const template = detail.reason_template;
		return [
			...detail.domains.map((domain): Row => ({
				key: domain.id,
				icon: DomainIcon,
				kind: 'Domain',
				name: domain.hostname,
				status: domain.admin_disabled ? 'Dinonaktifkan admin' : domainStatusLabel(domain.status),
				requested: false,
				button: 'Nonaktifkan',
				action:
					canAct && domainsEnabled && canDisableDomain(domain)
						? { kind: 'disable-domain', domain, template }
						: null
			})),
			...detail.buckets.map((bucket): Row => ({
				key: bucket.id,
				icon: BucketIcon,
				kind: 'Bucket',
				name: bucket.name,
				status: resourceStatusLabel(bucket.status),
				requested: canLock(bucket) && lockRequested(detail, 'bucket', bucket.id),
				button: 'Kunci',
				action: canAct && canLock(bucket) ? { kind: 'lock-bucket', bucket, template } : null
			})),
			...detail.valkeys.map((valkey): Row => ({
				key: valkey.id,
				icon: ValkeyIcon,
				kind: 'Valkey',
				name: valkey.name,
				status: resourceStatusLabel(valkey.status),
				requested: canLock(valkey) && lockRequested(detail, 'valkey', valkey.id),
				button: 'Kunci',
				action: canAct && canLock(valkey) ? { kind: 'lock-valkey', valkey, template } : null
			}))
		];
	});
</script>

{#if rows.length > 0}
	<section
		aria-labelledby="report-resources"
		class="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5"
	>
		<h2 id="report-resources" class="text-base">Domain dan data</h2>
		<ul class="divide-y divide-border rounded-control border border-border">
			{#each rows as row (row.key)}
				{@const Icon = row.icon}
				<li
					class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
					data-testid="report-resource"
				>
					<span class="flex min-w-0 items-center gap-2">
						<Icon size={18} class="shrink-0 text-muted" aria-hidden="true" />
						<span class="min-w-0">
							<span class="block text-xs text-muted">{row.kind}</span>
							<span class="block wrap-anywhere text-foreground">{row.name}</span>
						</span>
					</span>
					<span class="flex flex-wrap items-center gap-2">
						<Badge tone="neutral">{row.status}</Badge>
						{#if row.requested}<Badge tone="queued">Kunci diminta</Badge>{/if}
						{#if row.action}
							{@const action = row.action}
							<Button
								variant="secondary"
								size="sm"
								onclick={() => onAction(action)}
								aria-label={`${row.button} ${row.kind.toLowerCase()} ${row.name}`}
							>
								{row.requested ? 'Minta lagi' : row.button}
							</Button>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}
