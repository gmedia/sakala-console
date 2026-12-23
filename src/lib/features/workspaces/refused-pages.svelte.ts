import { SvelteMap } from 'svelte/reactivity';
import type { Workspace } from '$lib/api/resources/workspaces';

/**
 * Which workspace refused a project's or class's page, by the ID in its address. Its own module, so
 * turning two-factor authentication on can forget them (`openWorkspacesAfterEnrolment`).
 */
export const refusedPages = new SvelteMap<string, Pick<Workspace, 'id' | 'name'>>();
