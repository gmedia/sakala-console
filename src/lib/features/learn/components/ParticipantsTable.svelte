<script lang="ts">
	import type { ClassroomParticipant } from '$lib/api/resources/classroom-roster';
	import Badge from '$lib/components/ui/Badge.svelte';
	import BreakableUrl from '$lib/components/ui/BreakableUrl.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		ROSTER_COPY,
		isOpenInvitation,
		participantAccount,
		participantName,
		participantNote,
		participantStatusView
	} from '../roster';
	import { REMOVE_COPY } from '../lifecycle';

	/**
	 * The roster. A real table from 48rem of room up; narrower, each row becomes a card with its
	 * labels written in, and explicit roles keep it a table for screen readers either way.
	 */
	type Props = {
		rows: ClassroomParticipant[];
		/** The NIM column, only for a class that asks for one. */
		showStudentNumber: boolean;
		/** Teachers of a class still running: send again and revoke. */
		canManage: boolean;
		/** The row with a request on its way; its buttons wait. */
		busyId?: string | null;
		/** A newer page is on its way while this one stays on screen. */
		fetching?: boolean;
		onResend?: (row: ClassroomParticipant) => void;
		onRevoke?: (row: ClassroomParticipant, trigger: HTMLElement) => void;
		onOpenSeat?: (row: ClassroomParticipant) => void;
		/** Teachers until the class's data is gone: take an active participant out. */
		canRemove?: boolean;
		onRemove?: (row: ClassroomParticipant, trigger: HTMLElement) => void;
	};

	let {
		rows,
		showStudentNumber,
		canManage,
		busyId = null,
		fetching = false,
		onResend,
		onRevoke,
		onOpenSeat,
		canRemove = false,
		onRemove
	}: Props = $props();

	const cell = 'block @3xl:table-cell @3xl:px-3 @3xl:py-3 @3xl:align-top';
	const label = 'mr-1 text-xs text-muted @3xl:hidden';
</script>

<div
	class="surface-card @container min-w-0 overflow-hidden transition-opacity {fetching
		? 'opacity-70'
		: ''}"
	aria-busy={fetching}
>
	<!--
		The roles repeat what the elements say on purpose: once a narrow container turns the rows into
		cards with `display: block`, Safari stops treating them as a table unless the roles are explicit.
	-->
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<table
		role="table"
		class="block w-full text-left text-sm @3xl:table"
		data-testid="participants-table"
	>
		<caption class="sr-only">Daftar peserta kelas</caption>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<thead role="rowgroup" class="@max-3xl:sr-only @3xl:table-header-group">
			<!-- svelte-ignore a11y_no_redundant_roles -->
			<tr role="row" class="border-b border-border">
				<th role="columnheader" scope="col" class="px-3 py-3 text-xs font-semibold text-muted"
					>Nama</th
				>
				<th role="columnheader" scope="col" class="px-3 py-3 text-xs font-semibold text-muted"
					>Status</th
				>
				<th role="columnheader" scope="col" class="px-3 py-3 text-xs font-semibold text-muted"
					>Email undangan</th
				>
				{#if showStudentNumber}
					<th role="columnheader" scope="col" class="px-3 py-3 text-xs font-semibold text-muted"
						>NIM</th
					>
				{/if}
				<th role="columnheader" scope="col" class="px-3 py-3 text-xs font-semibold text-muted"
					>Akun yang menerima</th
				>
				<th role="columnheader" scope="col" class="px-3 py-3">
					<span class="sr-only">Aksi</span>
				</th>
			</tr>
		</thead>
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<tbody role="rowgroup" class="block divide-y divide-border @3xl:table-row-group">
			{#each rows as row (row.id)}
				{@const status = participantStatusView(row.status)}
				{@const name = participantName(row)}
				{@const note = participantNote(row)}
				{@const account = participantAccount(row)}
				{@const busy = busyId === row.id}
				{@const manageable = canManage && isOpenInvitation(row)}
				{@const openable =
					(row.status === 'active' || row.status === 'removed') &&
					Boolean(row.seat_workspace_id) &&
					Boolean(onOpenSeat)}
				{@const removable = canRemove && row.status === 'active' && Boolean(onRemove)}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr
					role="row"
					class="flex flex-col gap-2 px-4 py-4 @3xl:table-row @3xl:p-0"
					data-testid="participant-row"
					data-status={row.status}
				>
					<td role="cell" class="{cell} min-w-0">
						<p
							class="font-medium wrap-anywhere {row.status === 'ended'
								? 'text-muted'
								: 'text-foreground'}"
						>
							<bdi>{name}</bdi>
						</p>
						{#if note}
							<p class="text-xs text-muted">{note}</p>
						{/if}
					</td>
					<td role="cell" class={cell}>
						<Badge tone={status.tone}>{status.label}</Badge>
					</td>
					<td role="cell" class="{cell} wrap-break-word">
						<span class={label} aria-hidden="true">Email:</span>
						{#if row.invited_email}
							<span class="text-foreground @3xl:block @3xl:min-w-[26ch]"
								><BreakableUrl text={row.invited_email} /></span
							>
						{:else if row.source === 'link' && row.status !== 'ended'}
							<span class="text-muted">{ROSTER_COPY.noEmail}</span>
						{:else}
							<span class="text-muted">-</span>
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
					<td role="cell" class="{cell} min-w-0">
						<span class={label} aria-hidden="true">Akun:</span>
						{#if account}
							<span class="inline-flex flex-col @3xl:flex">
								{#if account.name}
									<span class="wrap-anywhere text-foreground"><bdi>{account.name}</bdi></span>
								{/if}
								<span class="text-xs wrap-anywhere text-muted">
									@{account.username}{account.github ? ` · GitHub ${account.github}` : ''}
								</span>
							</span>
						{:else if isOpenInvitation(row)}
							<span class="text-muted">Belum diterima</span>
						{:else}
							<span class="text-muted">-</span>
						{/if}
					</td>
					<!-- A card on a narrow screen leaves out an empty actions cell, not a gap. -->
					<td
						role="cell"
						class="{cell} @3xl:text-right {manageable || openable || removable
							? ''
							: '@max-3xl:hidden'}"
					>
						<div class="flex flex-wrap gap-2 @3xl:flex-nowrap @3xl:justify-end">
							{#if manageable}
								<Button
									variant="secondary"
									size="sm"
									disabled={busy}
									aria-busy={busy}
									aria-label={`Kirim ulang undangan untuk ${name}`}
									onclick={() => onResend?.(row)}
									class="whitespace-nowrap"
									data-testid="resend-invitation"
								>
									{busy ? 'Mengirim...' : 'Kirim ulang'}
								</Button>
								<Button
									variant="ghost"
									size="sm"
									disabled={busy}
									aria-label={`Cabut undangan untuk ${name}`}
									onclick={(event) => onRevoke?.(row, event.currentTarget)}
									data-testid="revoke-invitation"
								>
									Cabut
								</Button>
							{:else}
								{#if openable}
									<Button
										variant="secondary"
										size="sm"
										aria-label={`Buka ruang ${name}`}
										onclick={() => onOpenSeat?.(row)}
										class="whitespace-nowrap"
										data-testid="open-participant-seat"
									>
										Buka ruang
									</Button>
								{/if}
								{#if removable}
									<Button
										variant="ghost"
										size="sm"
										disabled={busy}
										aria-label={`${REMOVE_COPY.action} ${name} dari kelas`}
										onclick={(event) => onRemove?.(row, event.currentTarget)}
										data-testid="remove-participant"
									>
										{REMOVE_COPY.action}
									</Button>
								{/if}
							{/if}
						</div>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
