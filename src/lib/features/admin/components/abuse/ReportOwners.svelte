<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { AbuseReportDetail, AbuseReportOwner } from '$lib/api/resources/admin/abuse-reports';
	import { ownerProjectsToSuspend, workspaceName } from '../../abuse';
	import { projectStatus } from '../../format';

	type Props = {
		detail: AbuseReportDetail;
		/** Left out while the report is closed or has nothing left to suspend. */
		onSuspendAll?: (owner: AbuseReportOwner) => void;
	};
	let { detail, onSuspendAll }: Props = $props();
</script>

<section
	aria-labelledby="report-owners"
	class="surface-card flex min-w-0 flex-col gap-4 p-4 sm:p-5"
>
	<h2 id="report-owners" class="text-base">
		{detail.owners.length > 1 ? 'Pemilik workspace' : 'Pemilik'}
	</h2>
	{#each detail.owners as owner (owner.id)}
		{@const active = ownerProjectsToSuspend(owner)}
		<!-- The reported project alone has its own button above. -->
		{@const offered = active.some((project) => project.id !== detail.report.project?.id)}
		<div class="flex min-w-0 flex-col gap-2" data-testid="report-owner">
			<a
				href={resolve(`/admin/users/${String(owner.id)}`)}
				class="inline-flex min-h-6 items-center self-start text-sm font-semibold wrap-anywhere text-primary-dark underline underline-offset-2"
				>{owner.name}{owner.username ? ` (@${owner.username})` : ''}</a
			>
			<ul class="divide-y divide-border rounded-control border border-border">
				{#each owner.projects as project (project.id)}
					{@const status = projectStatus(project.status)}
					<li class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
						<span class="min-w-0">
							<a
								href={resolve(`/admin/projects/${project.id}`)}
								class="inline-flex min-h-6 items-center wrap-anywhere underline underline-offset-2"
								>{project.name}</a
							>
							{#if project.id === detail.report.project?.id}
								<span class="text-xs text-muted">(yang dilaporkan)</span>
							{/if}
							{#if project.workspace}
								<span class="block text-xs wrap-anywhere text-muted"
									>{workspaceName(project.workspace)}</span
								>
							{/if}
						</span>
						<Badge tone={status.tone}>{status.label}</Badge>
					</li>
				{/each}
			</ul>
			{#if onSuspendAll && offered}
				<Button
					variant="secondary"
					class="self-start max-sm:w-full"
					onclick={() => onSuspendAll(owner)}
					aria-label={`Tangguhkan ${active.length} proyek milik ${owner.name}`}
				>
					Tangguhkan {active.length} proyek...
				</Button>
			{/if}
		</div>
	{/each}
</section>
