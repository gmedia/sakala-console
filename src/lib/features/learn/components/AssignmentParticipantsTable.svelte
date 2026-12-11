<script lang="ts">
	// Row links come from routes.ts, which resolves them.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { AssignmentParticipant } from '$lib/api/resources/assignments';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { formatDateTime, formatRelativeTime } from '$lib/utils/date';
	import { deploymentStatusLabel, participantDisplayName } from '../assignments';
	import AssignmentStatusBadge from './AssignmentStatusBadge.svelte';

	/**
	 * The participants of one assignment for staff (design §7): name, NIM, status, the project's
	 * address, the latest deployment, and the submission. A table from 56rem of room up; narrower,
	 * each row becomes a card with its labels written in, and explicit roles keep it a table.
	 */
	type Props = {
		rows: AssignmentParticipant[];
		/** The NIM column, only for a class that asks for one. */
		showStudentNumber: boolean;
		/** The detail page of one participant. */
		hrefOf: (row: AssignmentParticipant) => string;
		/** "Periksa ulang" for one participant; staff only. */
		onRecheck?: (row: AssignmentParticipant) => void;
		/** The row with a request on its way. */
		busyId?: string | null;
		/** A newer page is on its way while this one stays on screen. */
		fetching?: boolean;
	};

	let {
		rows,
		showStudentNumber,
		hrefOf,
		onRecheck,
		busyId = null,
		fetching = false
	}: Props = $props();

	const cell = 'block @4xl:table-cell @4xl:px-3 @4xl:py-3 @4xl:align-top';
	const label = 'mr-1 text-xs text-muted @4xl:hidden';
	const head = 'px-3 py-3 text-xs font-semibold text-muted';
</script>

<div
	class="surface-card @container min-w-0 overflow-hidden transition-opacity {fetching
		? 'opacity-70'
		: ''}"
	aria-busy={fetching}
>
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<table
		role="table"
		class="block w-full text-left text-sm @4xl:table"
		data-testid="assignment-participants-table"
	>
		<caption class="sr-only">Peserta penugasan ini</caption>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<thead role="rowgroup" class="@max-4xl:sr-only @4xl:table-header-group">
			<!-- svelte-ignore a11y_no_redundant_roles -->
			<tr role="row" class="border-b border-border">
				<th role="columnheader" scope="col" class={head}>Nama</th>
				{#if showStudentNumber}
					<th role="columnheader" scope="col" class={head}>NIM</th>
				{/if}
				<th role="columnheader" scope="col" class={head}>Status</th>
				<th role="columnheader" scope="col" class={head}>URL proyek</th>
				<th role="columnheader" scope="col" class={head}>Deployment terakhir</th>
				<th role="columnheader" scope="col" class={head}>Dikumpulkan</th>
				<th role="columnheader" scope="col" class={head}>Terlambat</th>
				{#if onRecheck}
					<th role="columnheader" scope="col" class="px-3 py-3">
						<span class="sr-only">Aksi</span>
					</th>
				{/if}
			</tr>
		</thead>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<tbody role="rowgroup" class="block divide-y divide-border @4xl:table-row-group">
			{#each rows as row (row.enrollment_id)}
				{@const name = participantDisplayName(row)}
				{@const progress = row.progress}
				{@const deployment = progress.latest_deployment}
				{@const busy = busyId === row.enrollment_id}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr
					role="row"
					class="flex flex-col gap-2 px-4 py-4 @4xl:table-row @4xl:p-0"
					data-testid="assignment-participant-row"
					data-status={progress.status}
				>
					<td role="cell" class="{cell} min-w-0">
						<a
							href={hrefOf(row)}
							class="font-medium wrap-anywhere text-foreground underline-offset-2 hover:text-primary-dark hover:underline"
						>
							<bdi>{name}</bdi>
						</a>
						{#if row.account}
							<p class="text-xs wrap-anywhere text-muted">@{row.account.username}</p>
						{/if}
					</td>
					{#if showStudentNumber}
						<td role="cell" class="{cell} whitespace-nowrap">
							<span class={label} aria-hidden="true">NIM:</span>
							<span class="font-mono text-xs text-foreground tabular-nums"
								>{row.student_number ?? '-'}</span
							>
						</td>
					{/if}
					<td role="cell" class={cell}>
						<AssignmentStatusBadge {progress} />
					</td>
					<td role="cell" class="{cell} wrap-break-word @4xl:min-w-[18ch]">
						<span class={label} aria-hidden="true">URL:</span>
						{#if progress.project}
							<a
								href={progress.project.public_url}
								target="_blank"
								rel="external noopener noreferrer"
								class="text-foreground underline underline-offset-2 hover:text-primary-dark"
								><BreakableUrl
									text={progress.project.public_url.replace(/^https?:\/\//, '')}
								/><span class="sr-only">&nbsp;(tab baru)</span></a
							>
						{:else if progress.status === 'moved'}
							<span class="text-muted">Dipindahkan peserta</span>
						{:else}
							<span class="text-muted">Belum ada proyek</span>
						{/if}
					</td>
					<td role="cell" class="{cell} whitespace-nowrap">
						<span class={label} aria-hidden="true">Deployment:</span>
						{#if deployment}
							<span class="text-foreground">{deploymentStatusLabel(deployment.status)}</span>
							{#if deployment.created_at}
								<time
									class="text-xs text-muted @4xl:block"
									datetime={deployment.created_at}
									title={formatDateTime(deployment.created_at)}
									>{formatRelativeTime(deployment.created_at)}</time
								>
							{/if}
						{:else}
							<span class="text-muted">-</span>
						{/if}
					</td>
					<td role="cell" class={cell}>
						<span class={label} aria-hidden="true">Dikumpulkan:</span>
						{#if progress.submitted}
							<Badge tone="success">Dikumpulkan</Badge>
						{:else}
							<span class="text-muted">Belum</span>
						{/if}
					</td>
					<td role="cell" class={cell}>
						<span class={label} aria-hidden="true">Terlambat:</span>
						{#if progress.late}
							<Badge tone="warning">Terlambat</Badge>
						{:else}
							<span class="text-muted">-</span>
						{/if}
					</td>
					{#if onRecheck}
						<td role="cell" class="{cell} @4xl:text-right">
							<Button
								variant="secondary"
								size="sm"
								disabled={busy || !progress.project}
								aria-busy={busy}
								aria-label={`Periksa ulang ${name}`}
								onclick={() => onRecheck(row)}
								class="whitespace-nowrap"
								data-testid="recheck-participant"
							>
								{busy ? 'Meminta...' : 'Periksa ulang'}
							</Button>
						</td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
