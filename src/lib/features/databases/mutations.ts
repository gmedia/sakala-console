import { createMutation, useQueryClient, type QueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	deleteDatabaseExport,
	requestDatabaseExport,
	type DatabaseExport,
	type DatabaseExportState
} from '$lib/api/resources/database-exports';
import {
	attachDatabase,
	createDatabase,
	deleteDatabase,
	detachDatabase,
	getDatabaseCredentials,
	installDatabaseExtension,
	renameDatabase,
	rotateDatabasePassword,
	type CreateDatabasePayload,
	type CreateProjectDatabasePayload,
	type Database,
	type DatabaseExtension
} from '$lib/api/resources/databases';

import { parseStepUpRequest } from '$lib/api/resources/two-factor';
import { downloadDatabaseExport, type ExportTarget } from './export-download';

type Target = { workspaceId: string; databaseId: string };

/** The answer is the database as it is now, so the detail shows it without another read. */
function storeDatabase(client: QueryClient, workspaceId: string, database: Database) {
	client.setQueryData(queryKeys.workspaces.database(workspaceId, database.id), database);
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.databases(workspaceId) });
}

/** Counts and storage come from pilot-limits, and project resources name the attached database. */
function refreshAround(client: QueryClient, workspaceId: string) {
	void client.invalidateQueries({ queryKey: queryKeys.workspaces.databases(workspaceId) });
	void client.invalidateQueries({ queryKey: queryKeys.pilotLimits });
	void client.invalidateQueries({ queryKey: queryKeys.projects.all });
}

export function createCreateDatabaseMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			workspaceId,
			payload
		}: {
			workspaceId: string;
			payload: CreateDatabasePayload | CreateProjectDatabasePayload;
		}) => createDatabase(workspaceId, payload),
		onSuccess: (database, { workspaceId }) => {
			client.setQueryData(queryKeys.workspaces.database(workspaceId, database.id), database);
			refreshAround(client, workspaceId);
		}
	}));
}

export function createRenameDatabaseMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId, name }: Target & { name: string }) =>
			renameDatabase(workspaceId, databaseId, name),
		onSuccess: (database, { workspaceId }) => {
			storeDatabase(client, workspaceId, database);
			void client.invalidateQueries({ queryKey: queryKeys.projects.all });
		}
	}));
}

export function createDeleteDatabaseMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId }: Target) => deleteDatabase(workspaceId, databaseId),
		onSuccess: (database, { workspaceId }) => {
			client.setQueryData(queryKeys.workspaces.database(workspaceId, database.id), database);
			refreshAround(client, workspaceId);
		}
	}));
}

export function createAttachDatabaseMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId, projectId }: Target & { projectId: string }) =>
			attachDatabase(workspaceId, databaseId, projectId),
		onSuccess: (_attachment, { workspaceId }) => refreshAround(client, workspaceId)
	}));
}

export function createDetachDatabaseMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId, projectId }: Target & { projectId: string }) =>
			detachDatabase(workspaceId, databaseId, projectId),
		// A 404 means it was detached already, so the list is stale either way.
		onSettled: (_result, _error, { workspaceId }) => refreshAround(client, workspaceId)
	}));
}

export function createRotatePasswordMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			workspaceId,
			databaseId,
			redeployAttached
		}: Target & { redeployAttached: boolean }) =>
			rotateDatabasePassword(workspaceId, databaseId, { redeploy_attached: redeployAttached }),
		onSuccess: (database, { workspaceId }) => storeDatabase(client, workspaceId, database)
	}));
}

export function createInstallExtensionMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			workspaceId,
			databaseId,
			extension
		}: Target & { extension: DatabaseExtension }) =>
			installDatabaseExtension(workspaceId, databaseId, extension),
		onSuccess: (database, { workspaceId }) => storeDatabase(client, workspaceId, database)
	}));
}

/**
 * A mutation, not a query: every read is audited, so it runs only when someone presses Tampilkan,
 * and the password never enters the query cache.
 */
export function createRevealCredentialsMutation() {
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId }: Target) =>
			getDatabaseCredentials(workspaceId, databaseId)
	}));
}

/**
 * Shows the export the API answered with, then reads the workspace's databases again: another
 * database may just have lost its file, and only a fresh read says what may be asked for next.
 */
async function storeExport(
	client: QueryClient,
	{ workspaceId, databaseId }: Target,
	answer: DatabaseExport
) {
	client.setQueryData<DatabaseExportState>(
		queryKeys.workspaces.databaseExport(workspaceId, databaseId),
		(state) => state && { ...state, export: answer }
	);
	await client.invalidateQueries({ queryKey: queryKeys.workspaces.databases(workspaceId) });
}

/** Reads the export again, unless the API only asked for a confirmation: then nothing changed. */
async function refreshExport(
	client: QueryClient,
	{ workspaceId, databaseId }: Target,
	error: unknown
) {
	if (parseStepUpRequest(error)) return;
	await client.invalidateQueries({
		queryKey: queryKeys.workspaces.databaseExport(workspaceId, databaseId)
	});
}

export function createRequestDatabaseExportMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId }: Target) =>
			requestDatabaseExport(workspaceId, databaseId),
		onSuccess: (answer, target) => storeExport(client, target, answer),
		onError: (error, target) => refreshExport(client, target, error)
	}));
}

/** Sends the browser to the file. The result is empty: the link never reaches the mutation cache. */
export function createDownloadDatabaseExportMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (target: ExportTarget) => downloadDatabaseExport(target),
		gcTime: 0,
		// Who took the last link, or why there is no file any more.
		onSettled: (_result, error, target) => refreshExport(client, target, error)
	}));
}

export function createDeleteDatabaseExportMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ workspaceId, databaseId, exportId }: ExportTarget) =>
			deleteDatabaseExport(workspaceId, databaseId, exportId),
		onSuccess: (answer, target) => storeExport(client, target, answer),
		onError: (error, target) => refreshExport(client, target, error)
	}));
}
