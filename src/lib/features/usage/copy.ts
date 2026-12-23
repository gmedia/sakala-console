/** The words of the Pemakaian page (docs/UI_GUIDELINES.md, text budget). */
export const USAGE_COPY = {
	title: 'Pemakaian',
	/** Next to "Pemakaian" in the workspace's own navigation. */
	members: 'Anggota',
	nav: 'Bagian workspace',
	quotas: {
		title: 'Batas workspace',
		loading: 'Memuat batas workspace',
		error: 'Batas workspace belum bisa dimuat.',
		how: 'cara batas dihitung',
		howText: [
			'Batas berlaku untuk seluruh workspace dan dipakai bersama semua anggotanya.',
			'Replika dan worker masing-masing dihitung sebagai satu container berjalan. Proyek yang tidur tidak dihitung.',
			'Jatah bucket dan Valkey dihitung dari ukuran yang dipesan saat membuatnya, bukan dari isinya.'
		],
		raise: 'Butuh batas lebih besar? Admin Sakala bisa menaikkannya.',
		raiseLink: 'Kirim permintaan',
		profile: (name: string) => `Profil batas: ${name}`,
		defaultProfile: 'Batas bawaan',
		seatBuilds: 'Kelas punya batas build sendiri yang dihitung terpisah.',
		raiseSeat: 'Batas ruang kelas mengikuti kelasnya. Kalau butuh lebih, hubungi pengajar.',
		raiseSeatStaff: 'Batas ruang ini mengikuti pengaturan kelas.',
		raiseViewer: 'Kamu pengamat di sini, jadi minta pemilik atau anggota workspace merapikannya.'
	},
	history: {
		title: 'Pemakaian per hari',
		period: 'Rentang waktu',
		loading: 'Memuat pemakaian per hari',
		error: 'Pemakaian per hari belum bisa dimuat. Data yang sudah tercatat tidak hilang.',
		how: 'cara pemakaian dihitung',
		howText: [
			'Satu container yang menyala seharian dihitung 24 jam. Dua replika yang menyala seharian dihitung 48 jam.',
			'Proyek yang tidur, dan situs statis yang disajikan tanpa container, tidak menambah jam container.',
			'Satu hari dimulai pukul 00.00 WIB. Angkanya dihitung setelah hari itu selesai.'
		],
		nothingYet: 'Belum ada hari yang selesai dihitung',
		nothingYetText:
			'Pemakaian dihitung setiap malam sekitar pukul 00.30 WIB, jadi angka pertama muncul besok.',
		nothingYetOverdue: 'Hitungannya tertunda, dan menyusul di malam berikutnya.',
		nothingKnown: 'Tidak ada data di rentang ini',
		nothingKnownText:
			'Pencatatan terhenti selama rentang ini, jadi pemakaiannya tidak diketahui. Itu tidak berarti nol.',
		noneSeen:
			'Tidak ada yang tercatat menyala, tetapi sebagian jamnya tidak terpantau. Itu tidak berarti nol.',
		unused: 'Tidak ada container, job, atau build yang berjalan di hari-hari yang tercatat.',
		notes: 'Yang perlu diketahui dari angka ini',
		totals: 'Total di rentang ini',
		totalsTime: {
			web: 'Container web',
			worker: 'Container worker',
			jobs: 'Job terjadwal',
			builds: 'Build'
		}
	},
	charts: {
		containers: {
			title: 'Container menyala',
			series: { web: 'Web', worker: 'Worker' }
		},
		work: { title: 'Job dan build', series: { jobs: 'Job', builds: 'Build' } },
		builds: { title: 'Build' },
		database: { title: 'Isi database', none: 'Tidak ada database' },
		bucket: { title: 'Isi bucket', none: 'Tidak ada bucket' },
		valkey: { title: 'Memori Valkey terpakai', none: 'Tidak ada Valkey' },
		table: 'Lihat sebagai tabel',
		dayColumn: 'Hari',
		sizeColumn: 'Paling besar',
		timeColumn: 'Lama',
		remarkColumn: 'Keterangan'
	},
	projects: {
		title: 'Per proyek',
		description: 'Jumlah semua hari yang tercatat di rentang ini.',
		empty: 'Tidak ada proyek yang berjalan di hari-hari yang tercatat.',
		containers: 'Container',
		workers: 'termasuk worker',
		jobs: 'Job',
		builds: 'Build',
		noContainer: 'tidak ada yang berjalan',
		incomplete: (days: string) => `Kurang lengkap di ${days} hari, jadi bisa lebih besar.`,
		deleted: 'Dihapus',
		gone: 'Proyek tanpa nama',
		goneNote:
			'Proyek tanpa nama sudah dihapus permanen atau pindah ke workspace lain. Pemakaiannya selama di sini tetap dihitung.',
		storageNote:
			'Isi database, bucket, dan Valkey tidak dibagi per proyek, karena dimiliki workspace.',
		showAll: (count: string) => `Tampilkan semua ${count} proyek`,
		cut: (shown: string, all: string) =>
			`Hanya ${shown} proyek dengan jam container terbanyak yang ditampilkan, dari ${all}. Total di atas menghitung semuanya.`
	},
	retry: 'Coba lagi',
	retrying: 'Memuat...'
} as const;
