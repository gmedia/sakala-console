<script lang="ts" module>
	export type PickerItem = { id: string; label: string; detail?: string };
</script>

<script lang="ts">
	import SearchInput from '$lib/components/ui/SearchInput.svelte';

	type Props = {
		id: string;
		legend: string;
		searchLabel: string;
		search: string;
		onSearch: (value: string) => void;
		items: readonly PickerItem[];
		selected: PickerItem | null;
		onSelect: (item: PickerItem) => void;
		loading?: boolean;
		/** Said instead of the results: nothing found, or the search failed. */
		note?: string | null;
		error?: string | null;
	};

	let {
		id,
		legend,
		searchLabel,
		search,
		onSearch,
		items,
		selected,
		onSelect,
		loading = false,
		note = null,
		error = null
	}: Props = $props();

	let text = $state('');
	let lastSearch: string | undefined;
	$effect.pre(() => {
		if (search !== lastSearch) {
			lastSearch = search;
			text = search;
		}
	});

	// The choice stays in the list while another search runs, so it is never picked out of sight.
	const shown = $derived(
		selected && !items.some((item) => item.id === selected.id) ? [selected, ...items] : items
	);
</script>

<fieldset
	role="radiogroup"
	tabindex="-1"
	class="flex min-w-0 flex-col gap-2 rounded-control"
	aria-invalid={error ? 'true' : undefined}
	aria-describedby={error ? `${id}-error` : undefined}
	data-testid={id}
>
	<legend class="mb-1.5 text-sm font-medium text-foreground">{legend}</legend>
	<!-- Enter searches here; it must not send the form this sits in. -->
	<div
		class="contents"
		role="presentation"
		onkeydown={(event) =>
			event.key === 'Enter' &&
			event.target instanceof HTMLInputElement &&
			event.target.type !== 'radio' &&
			event.preventDefault()}
	>
		<SearchInput
			id={`${id}-search`}
			bind:value={text}
			placeholder={searchLabel}
			debounce={300}
			{onSearch}
		/>
	</div>
	{#if shown.length > 0}
		<div
			class="flex max-h-56 flex-col divide-y divide-border overflow-y-auto rounded-control border border-border"
		>
			{#each shown as item (item.id)}
				<label
					class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-background"
				>
					<input
						type="radio"
						name={id}
						class="size-5 shrink-0"
						value={item.id}
						checked={selected?.id === item.id}
						onchange={() => onSelect(item)}
					/>
					<span class="min-w-0">
						<span class="block font-medium wrap-anywhere text-foreground">{item.label}</span>
						{#if item.detail}
							<span class="block text-xs wrap-anywhere text-muted">{item.detail}</span>
						{/if}
					</span>
				</label>
			{/each}
		</div>
	{/if}
	<p class="text-xs text-muted" role="status">{loading ? 'Mencari...' : (note ?? '')}</p>
	{#if error}
		<p id={`${id}-error`} class="text-xs text-error-base">{error}</p>
	{/if}
</fieldset>
