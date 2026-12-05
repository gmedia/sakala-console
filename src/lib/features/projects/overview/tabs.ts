import { MONITORING_COPY } from '../monitoring/format';
import { RUNTIME_LOG_COPY } from '$lib/features/runtime-logs/presentation';

export type ProjectTab =
	'overview' | 'deployments' | 'monitoring' | 'logs' | 'environments' | 'settings';

/** Short, so all of them fit a 320 px screen with the tight spacing below 640 px. */
export const PROJECT_TAB_LABELS: Record<ProjectTab, string> = {
	overview: 'Ringkasan',
	deployments: 'Riwayat',
	monitoring: MONITORING_COPY.tab,
	logs: RUNTIME_LOG_COPY.tab,
	environments: 'Variabel',
	settings: 'Pengaturan'
};

/**
 * Tab order: the overview first, as the project's default page at `/projects/{id}`. Log sits next to
 * Metrik, both about the running app; it shows only where the installation searches runtime logs.
 */
export const PROJECT_TABS: readonly ProjectTab[] = [
	'overview',
	'deployments',
	'monitoring',
	'logs',
	'environments',
	'settings'
];

/** The tabs a project shows: Log only with runtime log search on (`visibleProjectTabs`). */
export function visibleProjectTabs(runtimeLogSearch: boolean): readonly ProjectTab[] {
	return runtimeLogSearch ? PROJECT_TABS : PROJECT_TABS.filter((tab) => tab !== 'logs');
}

/**
 * The tab a path belongs to. The overview is the project's own address; every other tab owns its
 * segment and anything below it, so a deployment's page keeps Riwayat marked.
 */
export function activeProjectTab(pathname: string, projectId: string): ProjectTab | null {
	const base = `/projects/${projectId}`;
	const path = pathname.replace(/\/+$/, '');
	if (path === base) return 'overview';
	if (!path.startsWith(`${base}/`)) return null;
	const segment = path.slice(base.length + 1).split('/')[0];
	return PROJECT_TABS.find((tab) => tab !== 'overview' && tab === segment) ?? null;
}
