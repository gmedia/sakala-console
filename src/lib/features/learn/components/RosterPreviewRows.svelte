<script lang="ts">
	import type { RosterPreviewRow } from '$lib/api/resources/classroom-roster';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import { rosterIssueMessage, visibleText } from '../roster';

	/**
	 * Rows of one outcome of a CSV preview, numbered like the spreadsheet so the teacher finds them.
	 * A table from 40rem of room up; narrower, each row is a small card with its labels written in.
	 */
	type Props = {
		rows: RosterPreviewRow[];
		/** Every row of the file, to name the other line of a duplicate. */
		allRows: RosterPreviewRow[];
		caption: string;
		/** The NIM under each name, for a class that asks for one. */
		showStudentNumber: boolean;
		/** Skipped and invalid rows say why; ready ones have nothing to say. */
		showIssues: boolean;
		testId?: string;
	};

	let { rows, allRows, caption, showStudentNumber, showIssues, testId }: Props = $props();

	const cell = 'block @2xl:table-cell @2xl:px-3 @2xl:py-2.5 @2xl:align-top';
	const label = 'mr-1 text-xs text-muted @2xl:hidden';
</script>

<div class="@container min-w-0 rounded-control border border-border">
	<!--
		The roles repeat what the elements say on purpose: once a narrow container turns the rows into
		cards with `display: block`, Safari stops treating them as a table unless the roles are explicit.
	-->
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<table role="table" class="block w-full text-left text-sm @2xl:table" data-testid={testId}>
		<caption class="sr-only">{caption}</caption>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<thead role="rowgroup" class="@max-2xl:sr-only @2xl:table-header-group">
			<!-- svelte-ignore a11y_no_redundant_roles -->
			<tr role="row" class="border-b border-border bg-background-soft">
				<th role="columnheader" scope="col" class="w-16 px-3 py-2 text-xs font-semibold text-muted"
					>Baris</th
				>
				<th role="columnheader" scope="col" class="px-3 py-2 text-xs font-semibold text-muted"
					>Nama</th
				>
				<th role="columnheader" scope="col" class="px-3 py-2 text-xs font-semibold text-muted"
					>Email</th
				>
				{#if showIssues}
					<th role="columnheader" scope="col" class="px-3 py-2 text-xs font-semibold text-muted"
						>Alasan</th
					>
				{/if}
			</tr>
		</thead>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<tbody role="rowgroup" class="block divide-y divide-border @2xl:table-row-group">
			{#each rows as row (row.line)}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr
					role="row"
					class="flex flex-col gap-1 px-3 py-3 @2xl:table-row @2xl:p-0"
					data-testid="roster-row"
					data-line={row.line}
				>
					<td role="cell" class="{cell} font-mono text-xs text-muted tabular-nums">
						<span class="font-sans @2xl:hidden" aria-hidden="true">Baris </span>{row.line}
					</td>
					<td role="cell" class="{cell} min-w-0 wrap-anywhere text-foreground @2xl:max-w-56">
						<span class={label} aria-hidden="true">Nama:</span>
						{#if row.name}<bdi>{visibleText(row.name)}</bdi>{:else}<span class="text-muted"
								>(kosong)</span
							>{/if}
						{#if showStudentNumber}
							<!-- The NIM rides under the name, so the table fits the reading width. -->
							<span class="block font-mono text-xs text-muted"
								>NIM {row.student_number ? visibleText(row.student_number) : '-'}</span
							>
						{/if}
					</td>
					<td role="cell" class="{cell} wrap-break-word text-foreground @2xl:min-w-[22ch]">
						<span class={label} aria-hidden="true">Email:</span>
						{#if row.email}<BreakableUrl text={visibleText(row.email)} />{:else}<span
								class="text-muted">(kosong)</span
							>{/if}
					</td>
					{#if showIssues}
						<td role="cell" class="{cell} min-w-0 @2xl:max-w-xs">
							<ul class="flex flex-col gap-0.5 text-sm text-foreground">
								{#each row.issues as issue (issue)}
									<li data-issue={issue}>{rosterIssueMessage(issue, row, allRows)}</li>
								{/each}
							</ul>
						</td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
