import type { components } from '$lib/api/generated/schema';
import type { Project } from './type';

type ServingMode = components['schemas']['ServingMode'];

/**
 * How the node serves the active deployment (`ProjectResource.serving_mode`, sakala-api #257).
 * `files`: the node's router serves the static site from a folder, without a container, so the
 * project never sleeps and has nothing to wake, restart, measure, or log (docs/API_CONVENTIONS.md
 * "Situs Statis tanpa Container").
 */
export const SERVING_MODES = {
	container: 'container',
	files: 'files'
} as const satisfies Record<ServingMode, ServingMode>;

/**
 * Whether the node serves the project as static files, read from what the node reported for the
 * active deployment. `null` (no active deployment) and an API from before static files both mean
 * no: until a deployment says so, a project is treated as a container.
 */
export function servesFiles(project: Partial<Pick<Project, 'serving_mode'>>): boolean {
	return project.serving_mode === SERVING_MODES.files;
}

/** One voice for every place that says why a static site has no container. */
export const STATIC_FILES_COPY = {
	/** The header fact, in place of the port. */
	headerLabel: 'Cara disajikan',
	headerFact: 'Disajikan sebagai file statis, tidak pernah tidur',
	/** `STATIC_FILES_NEVER_SLEEP`, a wake refused by the API. */
	neverSleeps:
		'Situs statis ini disajikan langsung tanpa container, jadi tidak pernah tidur dan tidak perlu dibangunkan.',
	/** `STATIC_FILES_NO_CONTAINER`, a restart refused by the API. */
	noContainer:
		'Situs statis ini disajikan langsung tanpa container, jadi tidak ada yang bisa di-restart. Redeploy kalau ingin memperbarui situsnya.',
	/** The Restart item in the Redeploy menu, shown but not offered. */
	restartUnavailable: 'Situs statis tidak punya container untuk di-restart.',
	/** Under Replika in the settings. */
	replicas: 'Tidak dipakai: situs statis disajikan langsung tanpa container.',
	/** Replika as a fact, for a viewer of the settings. */
	replicasValue: 'Tidak dipakai untuk situs statis',
	metricsTitle: 'Situs statis tidak punya metrik',
	metricsDescription:
		'Situs ini disajikan langsung sebagai file, tanpa container, jadi memori, CPU, restart, dan uptime tidak diukur.',
	logsTitle: 'Situs statis tidak punya log runtime',
	logsDescription:
		'Situs ini disajikan langsung sebagai file, tanpa proses yang berjalan. Log build ada di Riwayat.',
	/** Uptime `not_monitored_reason: static_files`. */
	uptimeNotMonitored: 'Situs statis disajikan langsung tanpa container, jadi tidak diperiksa.',
	/** Run now refused with `reason: static_files`. */
	scheduleRefused:
		'Proyek ini disajikan sebagai situs statis tanpa container, jadi tidak ada container untuk menjalankan job.',
	/** The app block on the Ringkasan canvas. */
	topologyFact: 'File statis',
	topologyDetail:
		'Router node menyajikan file situs ini langsung, tanpa container, jadi situs ini tidak pernah tidur.'
} as const;
