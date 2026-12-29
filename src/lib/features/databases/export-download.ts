import { takeDatabaseExportLink } from '$lib/api/resources/database-exports';

export type ExportTarget = { workspaceId: string; databaseId: string; exportId: string };

/**
 * Asks for the file's address and sends the browser there in the same step. The storage answers
 * with an attachment, so the page stays and nothing is added to its history. The address is never
 * returned: it works without signing in, so no caller, cache, or log gets to hold it.
 */
export async function downloadDatabaseExport(
	{ workspaceId, databaseId, exportId }: ExportTarget,
	open: (url: string) => void = (url) => window.location.assign(url)
): Promise<void> {
	open(await takeDatabaseExportLink(workspaceId, databaseId, exportId));
}
