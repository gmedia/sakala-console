import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	errorFromExportFixture,
	exportFixtureNames,
	getExportFixture
} from '$lib/testing/database-export-fixtures';
import { apiRequest } from '../client';
import { DATABASE_EXPORT_ERROR_CODES } from '../errors';
import {
	deleteDatabaseExport,
	getDatabaseExportState,
	parseDatabaseExport,
	parseDatabaseExportLink,
	parseDatabaseExportState,
	requestDatabaseExport,
	takeDatabaseExportLink
} from './database-exports';
import { parseStepUpRequest } from './two-factor';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));

const request = vi.mocked(apiRequest);
const PATH = '/api/v1/app/workspaces/ws-1/databases/db-1/exports';

beforeEach(() => void request.mockReset());

function parserFor(name: string) {
	if (name === 'link') return parseDatabaseExportLink;
	return name.startsWith('status-') ? parseDatabaseExportState : parseDatabaseExport;
}

describe('captured export responses', () => {
	const successes = exportFixtureNames().filter((name) => getExportFixture(name).status < 300);

	it.each(successes)('%s parses without losing a field', (name) => {
		const { body } = getExportFixture(name);
		expect(parserFor(name)(body)).toEqual((body as { data: unknown }).data);
	});

	it.each(['request-reauth', 'link-reauth'])('%s asks for a confirmation', (name) => {
		expect(parseStepUpRequest(errorFromExportFixture(name))?.methods).toEqual(['password']);
	});

	it.each([
		['request-limit', DATABASE_EXPORT_ERROR_CODES.limitReached],
		['request-in-progress', DATABASE_EXPORT_ERROR_CODES.inProgress],
		['link-suspended', DATABASE_EXPORT_ERROR_CODES.suspended],
		['link-credentials-new', DATABASE_EXPORT_ERROR_CODES.credentialsNew],
		['link-owner-new', DATABASE_EXPORT_ERROR_CODES.ownerNew],
		['link-storage-unavailable', DATABASE_EXPORT_ERROR_CODES.storageUnavailable],
		['link-gone', 'DATABASE_EXPORT_GONE'],
		['link-not-ready', 'DATABASE_EXPORT_NOT_READY']
	])('%s keeps its code and the words of the API', (name, code) => {
		const error = errorFromExportFixture(name);
		expect(error.code).toBe(code);
		expect(error.message).toBe((getExportFixture(name).body as { message: string }).message);
	});
});

describe('the export endpoints', () => {
	it('reads, asks, and deletes at the documented addresses', async () => {
		request.mockResolvedValueOnce(getExportFixture('status-none').body);
		await getDatabaseExportState('ws-1', 'db-1');
		request.mockResolvedValueOnce(getExportFixture('request').body);
		await requestDatabaseExport('ws-1', 'db-1');
		request.mockResolvedValueOnce(getExportFixture('delete').body);
		await deleteDatabaseExport('ws-1', 'db-1', 'ex-1');

		expect(request.mock.calls).toEqual([
			[PATH],
			[PATH, { method: 'POST' }],
			[`${PATH}/ex-1`, { method: 'DELETE' }]
		]);
	});

	it('takes a link without letting the browser store the answer', async () => {
		request.mockResolvedValueOnce(getExportFixture('link').body);
		await expect(takeDatabaseExportLink('ws-1', 'db-1', 'ex-1')).resolves.toMatch(/^https:/);
		expect(request).toHaveBeenCalledWith(`${PATH}/ex-1/link`, {
			method: 'POST',
			cache: 'no-store'
		});
	});

	it('refuses an address that is not http, and does not repeat it in the error', () => {
		const { data } = getExportFixture('link').body as { data: Record<string, unknown> };
		const parse = () =>
			parseDatabaseExportLink({ data: { ...data, url: 'javascript:alert("rahasia")' } });
		expect(parse).toThrow();
		try {
			parse();
		} catch (error) {
			expect(String(error)).not.toContain('rahasia');
		}
	});
});
