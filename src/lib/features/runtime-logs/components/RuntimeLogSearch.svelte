<script lang="ts">
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import Info from 'phosphor-svelte/lib/Info';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import Terminal from 'phosphor-svelte/lib/Terminal';
	import { ErrorIcon, ReloadIcon } from '$lib/components/icons';
	import EmptyState from '$lib/components/feedback/EmptyState.svelte';
	import ListPageLayout from '$lib/components/layout/templates/ListPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { RUNTIME_LOG_STREAMS } from '$lib/api/resources/runtime-logs';
	import type { ParamPatch } from '$lib/features/admin/url-state';
	import LogLineBody from '$lib/features/deployments/components/LogLineBody.svelte';
	import { classifyLogLines } from '$lib/features/deployments/log-classification';
	import { WEB_PROCESS } from '$lib/features/workloads/rules';
	import { formatClockTime } from '$lib/utils/date';
	import { cn } from '$lib/utils/cn';
	import {
		RUNTIME_LOG_COPY as COPY,
		RUNTIME_LOG_MAX_PAGES,
		budgetNotice,
		displayRuntimeMessage,
		formatSince,
		groupRuntimeLinesByDay,
		runtimeLineHref,
		runtimeLogFailure
	} from '../presentation';
	import { createRuntimeLogsQuery } from '../queries';
	import {
		CLEAR_FILTERS_PATCH,
		RUNTIME_LOG_PARAMS,
		RUNTIME_LOG_QUERY_MAX_LENGTH,
		RUNTIME_LOG_WINDOWS,
		hasNarrowingFilters,
		runtimeLogWindowOption,
		suggestedWindow,
		windowPatch,
		type RuntimeLogFilters,
		type RuntimeLogWindow
	} from '../search-params';

	type Props = {
		projectId: string;
		/** Read from the query string by the route. */
		filters: RuntimeLogFilters;
		/** Writes a change to the query string; the route owns the address. */
		onUpdate: (patch: ParamPatch) => void;
		/** The project's worker names, for the process filter. Empty: only web runs, no filter. */
		workers?: readonly string[];
	};

	let { projectId, filters, onUpdate, workers = [] }: Props = $props();

	/** The window select's value for a start that came from a link. */
	const SINCE_OPTION = 'since';
	const uid = $props.id();

	const query = createRuntimeLogsQuery(
		() => projectId,
		() => filters,
		() => true
	);

	const pages = $derived(query.data?.pages ?? []);
	const firstPage = $derived(pages[0]);
	const lines = $derived(
		pages
			.flatMap((page) => page.data)
			.map((line) => ({ ...line, message: displayRuntimeMessage(line.message) }))
	);
	// No failure window: a runtime line is never "the line that broke the build". Warnings still show.
	const levels = $derived(classifyLogLines(lines, null));
	const levelById = $derived(new Map(lines.map((line, index) => [line.id, levels[index]])));
	const days = $derived(groupRuntimeLinesByDay(lines, new Date(query.dataUpdatedAt || Date.now())));
	const notice = $derived(firstPage ? budgetNotice(firstPage.meta.today) : null);
	const failure = $derived(
		query.isError && !query.isFetchNextPageError ? runtimeLogFailure(query.error) : null
	);
	const olderFailure = $derived(query.isFetchNextPageError ? runtimeLogFailure(query.error) : null);
	const capped = $derived(
		pages.length >= RUNTIME_LOG_MAX_PAGES && Boolean(pages.at(-1)?.meta.next_cursor)
	);
	const narrowed = $derived(hasNarrowingFilters(filters));
	const windowOption = $derived(runtimeLogWindowOption(filters.window));
	const widest = RUNTIME_LOG_WINDOWS[RUNTIME_LOG_WINDOWS.length - 1];
	const suggestion = $derived(
		failure?.kind === 'too_broad' && failure.suggestedHours !== null
			? suggestedWindow(failure.suggestedHours, filters)
			: null
	);
	const processOptions = $derived.by(() => {
		const names = [WEB_PROCESS, ...workers];
		if (filters.process && !names.includes(filters.process)) names.push(filters.process);
		return names;
	});
	const showProcessFilter = $derived(workers.length > 0 || filters.process !== '');

	// The box follows the address: Back, or a shared link, puts the search's own words back.
	let draft = $derived(filters.query);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const next = draft.trim();
		if (next === filters.query) {
			void query.refetch();
			return;
		}
		onUpdate({ [RUNTIME_LOG_PARAMS.query]: next || null });
	}

	function pickWindow(value: string) {
		if (value === SINCE_OPTION) return;
		onUpdate(windowPatch(value as RuntimeLogWindow));
	}

	let countNote = $state<HTMLElement>();
	let olderButton = $state<HTMLElement | null>();

	/**
	 * The button goes away with the last page or at the cap, and focus would fall to the page. It
	 * lands on the line count instead, which says how many lines there are now; with more pages it
	 * stays on the button.
	 */
	async function loadOlder() {
		await query.fetchNextPage();
		await tick();
		if (document.activeElement !== document.body) return;
		(query.hasNextPage ? olderButton : countNote)?.focus();
	}

	function windowLabel(value: RuntimeLogWindow) {
		return RUNTIME_LOG_WINDOWS.find((option) => option.value === value)?.label ?? value;
	}
</script>

{#snippet toolbar()}
	<p class="text-xs text-muted" data-testid="runtime-log-retention">
		{COPY.retention(firstPage?.meta.retention_days ?? widest.hours / 24)}
	</p>
	<Button
		variant="secondary"
		size="sm"
		onclick={() => query.refetch()}
		disabled={query.isFetching}
		aria-label={COPY.reload}
	>
		<ReloadIcon
			size={16}
			class={query.isRefetching ? 'animate-spin motion-reduce:animate-none' : ''}
			aria-hidden="true"
		/>
		<span class="max-sm:sr-only">{COPY.reload}</span>
	</Button>
{/snippet}

{#snippet controls()}
	<div class="flex w-full flex-col gap-3 lg:flex-row lg:items-end">
		<form role="search" class="flex min-w-0 flex-1 items-end gap-2" onsubmit={submit}>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<label for="{uid}-q" class="text-xs font-medium text-muted">{COPY.searchLabel}</label>
				<div class="relative">
					<MagnifyingGlass
						size={16}
						class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
						aria-hidden="true"
					/>
					<input
						id="{uid}-q"
						bind:value={draft}
						type="search"
						autocomplete="off"
						spellcheck="false"
						maxlength={RUNTIME_LOG_QUERY_MAX_LENGTH}
						placeholder={COPY.searchPlaceholder}
						class="control-input w-full pl-9 font-mono"
					/>
				</div>
			</div>
			<Button type="submit" size="lg">
				{COPY.searchButton}
			</Button>
		</form>

		<div class="grid grid-cols-2 gap-2 sm:flex sm:items-end">
			<div class="flex min-w-0 flex-col gap-1">
				<label for="{uid}-window" class="text-xs font-medium text-muted">{COPY.windowLabel}</label>
				<select
					id="{uid}-window"
					class="control-input sm:w-36"
					value={filters.since ? SINCE_OPTION : filters.window}
					onchange={(event) => pickWindow(event.currentTarget.value)}
				>
					{#if filters.since}
						<option value={SINCE_OPTION}>{COPY.sinceLink(formatSince(filters.since))}</option>
					{/if}
					{#each RUNTIME_LOG_WINDOWS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</div>
			<div class="flex min-w-0 flex-col gap-1">
				<label for="{uid}-stream" class="text-xs font-medium text-muted">{COPY.streamLabel}</label>
				<select
					id="{uid}-stream"
					class="control-input font-mono sm:w-36"
					value={filters.stream}
					onchange={(event) =>
						onUpdate({ [RUNTIME_LOG_PARAMS.stream]: event.currentTarget.value || null })}
				>
					<option value="">{COPY.allStreams}</option>
					{#each RUNTIME_LOG_STREAMS as stream (stream)}
						<option value={stream}>{stream}</option>
					{/each}
				</select>
			</div>
			{#if showProcessFilter}
				<div class="col-span-2 flex min-w-0 flex-col gap-1">
					<label for="{uid}-process" class="text-xs font-medium text-muted"
						>{COPY.processLabel}</label
					>
					<select
						id="{uid}-process"
						class="control-input font-mono sm:w-40"
						value={filters.process}
						onchange={(event) =>
							onUpdate({ [RUNTIME_LOG_PARAMS.process]: event.currentTarget.value || null })}
					>
						<option value="">{COPY.allProcesses}</option>
						{#each processOptions as name (name)}
							<option value={name}>{name}</option>
						{/each}
					</select>
				</div>
			{/if}
		</div>
	</div>
{/snippet}

<ListPageLayout {toolbar} {controls}>
	{#if notice}
		<div
			role="status"
			class={cn(
				'flex items-start gap-3 rounded-card border p-4',
				notice.tone === 'warning'
					? 'border-warning/40 bg-accent-soft text-foreground'
					: 'border-border bg-surface text-foreground'
			)}
			data-testid="runtime-log-budget"
		>
			{#if notice.tone === 'warning'}
				<ErrorIcon size={20} class="mt-px shrink-0 text-warning" aria-hidden="true" />
			{:else}
				<Info size={20} class="mt-px shrink-0 text-muted" aria-hidden="true" />
			{/if}
			<div class="min-w-0">
				<p class="text-sm font-semibold">{notice.title}</p>
				<p class="text-sm text-muted">{notice.detail}</p>
			</div>
		</div>
	{/if}

	{#if failure?.kind === 'unavailable'}
		<EmptyState
			icon={Terminal}
			tone="muted"
			title={COPY.unavailableTitle}
			description={COPY.unavailableDescription}
		>
			{#snippet action()}
				<a
					href={resolve('/(app)/projects/[id]/deployments', { id: projectId })}
					class="font-semibold text-primary-dark underline-offset-2 hover:underline"
					>{COPY.openHistory}</a
				>
			{/snippet}
		</EmptyState>
	{:else if failure}
		<div
			role="alert"
			class="flex items-start gap-3 rounded-card border border-error/20 bg-error/5 p-4"
			data-testid="runtime-log-error"
		>
			<ErrorIcon size={24} class="shrink-0 text-error" aria-hidden="true" />
			<div class="flex min-w-0 flex-1 flex-col items-start gap-3">
				<div>
					{#if failure.kind === 'too_broad'}
						<p class="text-sm font-semibold text-foreground">{COPY.tooBroadTitle}</p>
						<p class="text-sm text-foreground">{failure.message}</p>
					{:else if failure.kind === 'invalid'}
						<p class="text-sm font-semibold text-foreground">{COPY.invalidTitle}</p>
						<p class="text-sm text-foreground">{failure.message}</p>
					{:else}
						<p class="text-sm font-medium text-foreground">{failure.message}</p>
					{/if}
				</div>
				{#if failure.kind === 'too_broad' && suggestion}
					<Button variant="secondary" onclick={() => onUpdate(windowPatch(suggestion))}>
						{COPY.narrowTo(windowLabel(suggestion))}
					</Button>
				{:else if failure.kind === 'invalid'}
					<Button variant="secondary" onclick={() => onUpdate(CLEAR_FILTERS_PATCH)}>
						{COPY.resetSearch}
					</Button>
				{:else if failure.kind !== 'too_broad'}
					<Button variant="secondary" onclick={() => query.refetch()} disabled={query.isFetching}>
						{COPY.retry}
					</Button>
				{/if}
			</div>
		</div>
	{:else if query.isPending}
		<div class="rounded-card bg-terminal p-4" role="status">
			<span class="sr-only">{COPY.loading}</span>
			<div class="flex flex-col gap-2" aria-hidden="true">
				{#each [1, 2, 3, 4, 5, 6] as item (item)}
					<div
						class="rounded h-4 w-full max-w-[40rem] animate-pulse bg-white/10 motion-reduce:animate-none"
					></div>
				{/each}
			</div>
		</div>
	{:else if lines.length === 0}
		<EmptyState
			icon={Terminal}
			tone="muted"
			title={narrowed
				? COPY.noMatchTitle
				: filters.since
					? COPY.emptySinceTitle
					: COPY.emptyTitle(windowOption.phrase)}
			description={narrowed ? COPY.noMatchDescription : COPY.emptyDescription}
		>
			{#snippet action()}
				<div class="flex flex-wrap justify-center gap-2">
					{#if filters.window !== widest.value || filters.since}
						<Button variant="secondary" onclick={() => onUpdate(windowPatch(widest.value))}>
							{COPY.widen}
						</Button>
					{/if}
					{#if narrowed}
						<Button variant="secondary" onclick={() => onUpdate(CLEAR_FILTERS_PATCH)}>
							{COPY.clearFilters}
						</Button>
					{/if}
				</div>
			{/snippet}
		</EmptyState>
	{:else}
		<section
			aria-labelledby="{uid}-title"
			class="overflow-hidden rounded-card bg-terminal font-mono text-xs leading-5 sm:text-sm sm:leading-6"
		>
			<div
				class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 px-3 py-2 font-sans sm:px-4"
			>
				<h2 id="{uid}-title" class="font-sans text-sm text-terminal-text">{COPY.title}</h2>
				<p
					bind:this={countNote}
					role="status"
					tabindex="-1"
					class="rounded-control text-xs text-terminal-muted focus-visible:outline-white"
					data-testid="runtime-log-count"
				>
					{COPY.lineCount(lines.length)}{query.hasNextPage ? ` · ${COPY.more}` : ''}
				</p>
			</div>

			<div class="py-2" aria-busy={query.isFetching}>
				{#each days as day (day.key)}
					<h3
						class="mt-2 border-y border-white/10 bg-white/5 px-3 py-1 font-sans text-xs font-semibold text-terminal-text first:mt-0 sm:px-4"
					>
						{day.label}
					</h3>
					{#each day.lines as line (line.id)}
						{@const level = levelById.get(line.id) ?? 'normal'}
						<div
							data-stream={line.stream}
							data-level={level}
							data-testid="runtime-log-line"
							class={cn(
								'grid grid-cols-[8ch_1.25rem_minmax(0,1fr)] gap-x-2 border-l-2 border-transparent pr-3 pl-1 hover:bg-white/5 sm:grid-cols-[8ch_4ch_6ch_minmax(0,1fr)] sm:gap-x-3 sm:pr-4 sm:pl-2',
								level === 'error' && 'border-terminal-error'
							)}
						>
							<!-- eslint-disable svelte/no-navigation-without-resolve -- runtimeLineHref() resolves, then adds #L -->
							<a
								href={runtimeLineHref(projectId, line)}
								class="inline-block min-h-6 text-terminal-muted tabular-nums no-underline hover:text-terminal-text hover:underline focus-visible:outline-white"
								>{formatClockTime(line.recorded_at)}<span class="sr-only"
									>, {COPY.lineLink(line.sequence, line.deployment_sequence)}</span
								></a
							>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
							<span class="hidden text-terminal-muted tabular-nums sm:block" aria-hidden="true">
								{COPY.deploymentLabel(line.deployment_sequence)}
							</span>
							<LogLineBody
								{level}
								stream={line.stream}
								process={line.process}
								message={line.message}
							/>
						</div>
					{/each}
				{/each}
			</div>

			{#if query.hasNextPage || olderFailure || capped}
				<div
					class="flex flex-col items-center gap-2 border-t border-white/10 px-3 py-3 text-center font-sans sm:px-4"
				>
					{#if olderFailure}
						<p role="alert" class="text-xs text-terminal-error">
							{olderFailure.kind === 'unavailable' ? COPY.failed : olderFailure.message}
						</p>
					{/if}
					{#if capped}
						<p class="text-xs text-terminal-muted">{COPY.pageCap}</p>
					{:else}
						<Button
							variant="terminal"
							size="sm"
							bind:ref={olderButton}
							onclick={loadOlder}
							disabled={query.isFetchingNextPage}
						>
							{#if query.isFetchingNextPage}
								<CircleNotch
									size={14}
									weight="bold"
									class="animate-spin motion-reduce:animate-none"
									aria-hidden="true"
								/>
								{COPY.loadingOlder}
							{:else}
								<CaretDown size={14} weight="bold" aria-hidden="true" />
								{COPY.loadOlder}
							{/if}
						</Button>
					{/if}
				</div>
			{/if}
		</section>
	{/if}
</ListPageLayout>
