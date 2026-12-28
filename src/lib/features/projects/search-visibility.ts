import type { Project } from './type';

/**
 * Whether search engines are asked to leave the site out (sakala-api `search_hidden`, docs/
 * API_CONVENTIONS.md "Mesin pencari"). The setting is offered only while the project's node can do
 * it: an older agent, and an API from before the setting, both read as no.
 */
export function canHideFromSearch(
	project: Partial<Pick<Project, 'search_hiding_supported'>>
): boolean {
	return project.search_hiding_supported === true;
}

export function isSearchHidden(project: Partial<Pick<Project, 'search_hidden'>>): boolean {
	return project.search_hidden === true;
}

export const SEARCH_HIDDEN_COPY = {
	label: 'Sembunyikan dari mesin pencari',
	hint: 'Minta Google dan lainnya tidak menampilkan situs ini.',
	/** The row's name behind "Pelajari", and its explanation. */
	learnTerm: 'Mesin pencari',
	help: 'Berlaku untuk alamat Sakala dan semua custom domain proyek ini, tanpa deploy ulang. Mesin pencari baru tahu saat mengunjungi situsmu lagi, dan itu bisa berminggu-minggu sampai berbulan-bulan. Jangan blokir halamannya di robots.txt, karena permintaan ini jadi tidak terbaca. Orang yang tahu alamatnya tetap bisa membuka situsmu.',
	/** Added for a project in a class seat, which starts hidden. */
	classSeat: 'Proyek di ruang kelas tersembunyi sejak dibuat. Kamu boleh mematikannya.',
	hiddenFact: 'Disembunyikan',
	shownFact: 'Boleh ditampilkan'
} as const;
