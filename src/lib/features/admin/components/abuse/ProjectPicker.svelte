<script lang="ts">
	import { untrack } from 'svelte';
	import type { AdminProject } from '$lib/api/resources/admin/projects';
	import { createAdminProjectsQuery } from '../../queries';
	import { projectStatus } from '../../format';
	import SearchPicker, { type PickerItem } from './SearchPicker.svelte';

	type Props = {
		id: string;
		legend: string;
		selected: PickerItem | null;
		onSelect: (item: PickerItem) => void;
		/** A guess to start with, such as the first label of the reported host. */
		initialSearch?: string;
		error?: string | null;
	};

	let { id, legend, selected, onSelect, initialSearch = '', error = null }: Props = $props();

	/** One letter matches almost everything. */
	const MIN_SEARCH = 2;
	const RESULTS = 8;

	// Where the search starts; typing takes over from there.
	let search = $state(untrack(() => initialSearch));
	const term = $derived(search.trim());
	const query = createAdminProjectsQuery(
		() => ({ search: term, per_page: RESULTS }),
		() => term.length >= MIN_SEARCH
	);

	const toItem = (project: AdminProject): PickerItem => ({
		id: project.id,
		label: project.name,
		detail: [project.slug, project.workspace?.name, projectStatus(project.status).label]
			.filter(Boolean)
			.join(' · ')
	});
	const searched = $derived(term.length >= MIN_SEARCH);
	const items = $derived(searched ? (query.data?.data ?? []).map(toItem) : []);
	const note = $derived.by(() => {
		if (!searched) return 'Tulis nama, slug, atau owner/repo.';
		if (query.isError) return 'Pencarian gagal. Ubah kata kuncinya untuk mencoba lagi.';
		return query.isSuccess && items.length === 0 ? 'Tidak ada proyek yang cocok.' : null;
	});
</script>

<SearchPicker
	{id}
	{legend}
	searchLabel="Cari proyek"
	{search}
	onSearch={(value) => (search = value)}
	{items}
	{selected}
	{onSelect}
	loading={searched && query.isFetching}
	{note}
	{error}
/>
