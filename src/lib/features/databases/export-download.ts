import { takeDatabaseExportLink } from '$lib/api/resources/database-exports';

export type ExportTarget = { workspaceId: string; databaseId: string; exportId: string };

/**
 * Asks for the file's address and sends the browser there in the same step. The address is never
 * returned: it works without signing in, so no caller, cache, or log gets to hold it.
 *
 * The storage answers with an attachment, so the page stays and nothing is added to its history. The
 * API looks the file up before it gives a link, so an error page from the storage is unlikely but
 * still possible, for example when it stops answering in between. The browser then leaves the Console
 * for that page. A hidden frame would avoid that, but needs a wider CSP and puts the link in the DOM.
 */
export async function downloadDatabaseExport(
	{ workspaceId, databaseId, exportId }: ExportTarget,
	open: (url: string) => void = (url) => window.location.assign(url)
): Promise<void> {
	open(await takeDatabaseExportLink(workspaceId, databaseId, exportId));
}
