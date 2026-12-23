<script lang="ts">
	import type { AbuseReport } from '$lib/api/resources/admin/abuse-reports';
	import { createAbuseReportsQuery } from '../../queries';
	import {
		abuseCategoryLabel,
		abuseStatus,
		isAppealReport,
		isReportSearch,
		showHiddenCharacters
	} from '../../abuse';
	import { formatWibDateTime } from '../../format';
	import SearchPicker, { type PickerItem } from './SearchPicker.svelte';

	type Props = {
		id: string;
		legend: string;
		/** The report being marked, which cannot be its own original. */
		report: AbuseReport;
		selected: PickerItem | null;
		onSelect: (item: PickerItem) => void;
		error?: string | null;
	};

	let { id, legend, report, selected, onSelect, error = null }: Props = $props();

	const RESULTS = 25;
	let search = $state('');
	const term = $derived(search.trim());
	const blocked = $derived(!isReportSearch(term));

	// Without a search it lists the likely originals: the same project, or the same host.
	const query = createAbuseReportsQuery(
		() => {
			if (term) return { search: term, per_page: RESULTS };
			if (report.project) return { project_id: report.project.id, per_page: RESULTS };
			return report.target_host
				? { search: report.target_host, per_page: RESULTS }
				: { per_page: RESULTS };
		},
		() => !blocked
	);

	// The API refuses these three; leaving them out says so before anyone picks one.
	const candidates = $derived(
		(blocked ? [] : (query.data?.data ?? [])).filter(
			(item) => item.id !== report.id && !isAppealReport(item) && item.status !== 'duplicate'
		)
	);
	const items = $derived(
		candidates.map((item) => ({
			id: item.id,
			label: `${item.reference} · ${abuseCategoryLabel(item.category)}`,
			detail: [
				item.target_host ? showHiddenCharacters(item.target_host) : item.project?.name,
				abuseStatus(item.status).label,
				formatWibDateTime(item.created_at)
			]
				.filter(Boolean)
				.join(' · ')
		}))
	);
	const note = $derived.by(() => {
		if (blocked) return 'Cari dengan nomor laporan atau host, bukan email.';
		if (query.isError) return 'Pencarian gagal. Ubah kata kuncinya untuk mencoba lagi.';
		if (query.isSuccess && items.length === 0) return 'Tidak ada laporan lain yang cocok.';
		return null;
	});
</script>

<SearchPicker
	{id}
	{legend}
	searchLabel="Cari nomor laporan atau host"
	{search}
	onSearch={(value) => (search = value)}
	{items}
	{selected}
	{onSelect}
	loading={!blocked && query.isFetching}
	{note}
	{error}
/>
