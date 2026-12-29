import { describe, expect, it } from 'vitest';
import { ApiError, apiErrorFromResponse } from '$lib/api/errors';
import { parseDatabaseExportState } from '$lib/api/resources/database-exports';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import { errorFromExportFixture, getExportFixture } from '$lib/testing/database-export-fixtures';
import { databaseAccess } from './access';
import {
	EXPORT_COPY,
	EXPORT_BLOCKED_POLL_MS,
	EXPORT_POLL_MS,
	databaseExportView,
	databaseExportsEnabled,
	exportActor,
	exportErrorMessage,
	exportLimitLines,
	lastExportText,
	linksClosed,
	resolveExportPollInterval,
	shownRefusal,
	showsDatabaseExport
} from './exports';

const state = (name: string) => parseDatabaseExportState(getExportFixture(name).body);
const limits = (database_exports?: { enabled: boolean }) =>
	({ database_exports }) as unknown as PilotLimits;
const NOW = new Date('2026-12-29T02:05:00Z');

describe('whether the section shows', () => {
	it('stays hidden until the limits say so, and for an API without the field', () => {
		expect(databaseExportsEnabled(undefined)).toBe(false);
		expect(databaseExportsEnabled(limits())).toBe(false);
		expect(databaseExportsEnabled(limits({ enabled: false }))).toBe(false);
		expect(databaseExportsEnabled(limits({ enabled: true }))).toBe(true);
	});

	it.each([
		['owner', false, true],
		['member', false, true],
		['viewer', false, false],
		[null, false, false],
		// The API answers an admin whatever their role.
		['viewer', true, true],
		[null, true, true]
	] as const)('role %s, admin %s: %s', (role, admin, shown) => {
		const access = databaseAccess(role, admin);
		expect(showsDatabaseExport(limits({ enabled: true }), access, { status: 'ready' })).toBe(shown);
		expect(showsDatabaseExport(limits(), access, { status: 'ready' })).toBe(false);
	});

	it.each([
		['locked', true],
		['provisioning', false],
		['failed', false],
		['deleting', false]
	])('a %s database: %s', (status, shown) => {
		const owner = databaseAccess('owner', false);
		expect(showsDatabaseExport(limits({ enabled: true }), owner, { status })).toBe(shown);
	});
});

describe('polling', () => {
	it('runs only while an export waits or runs', () => {
		expect(resolveExportPollInterval(state('status-queued'), null)).toBe(EXPORT_POLL_MS);
		expect(resolveExportPollInterval(state('status-running'), null)).toBe(EXPORT_POLL_MS);
		for (const name of ['none', 'ready', 'failed', 'deleted', 'expired']) {
			expect(resolveExportPollInterval(state(`status-${name}`), null)).toBe(false);
		}
		expect(resolveExportPollInterval(undefined, new Error('offline'))).toBe(false);
	});

	it('looks now and then whether the export of another database is done', () => {
		const blocked = { ...state('status-queued'), export: null };
		expect(resolveExportPollInterval(blocked, null)).toBe(EXPORT_BLOCKED_POLL_MS);
		expect(resolveExportPollInterval(blocked, apiErrorFromResponse(404))).toBe(false);
	});

	it.each(['status-ready-limit', 'status-credentials-new', 'status-owner-new'])(
		'%s: reads once more after the refusal has run out',
		(name) => {
			const refused = state(name);
			const retryAt = Date.parse(refused.refusal!.retry_at!);
			expect(resolveExportPollInterval(refused, null, retryAt - 3_600_000)).toBe(3_605_000);
			expect(resolveExportPollInterval(refused, null, retryAt + 5_000)).toBe(false);
		}
	);

	it('ends on a refusal and waits out a rate limit', () => {
		const running = state('status-running');
		expect(resolveExportPollInterval(running, apiErrorFromResponse(404))).toBe(false);
		expect(resolveExportPollInterval(running, apiErrorFromResponse(403))).toBe(false);
		expect(
			resolveExportPollInterval(running, apiErrorFromResponse(429, { retryAfterSeconds: 60 }))
		).toBe(60_000);
		expect(resolveExportPollInterval(running, apiErrorFromResponse(503))).toBe(EXPORT_POLL_MS);
	});
});

describe('what the status says', () => {
	it.each([
		['status-none', null, EXPORT_COPY.noneForOwner],
		['status-too-large', null, EXPORT_COPY.none],
		['status-queued', 'Mengantre', EXPORT_COPY.queued],
		['status-running', 'Sedang dibuat', EXPORT_COPY.running]
	])('%s', (name, badge, text) => {
		const view = databaseExportView(state(name), NOW);
		expect(view.badge?.label ?? null).toBe(badge);
		expect(view.text).toBe(text);
	});

	it('names when a ready file goes', () => {
		expect(databaseExportView(state('status-ready'), NOW).text).toMatch(
			/^Siap diunduh sampai 30 Des 2026, \d\d\.00, lalu dihapus otomatis\.$/
		);
	});

	it.each([
		['status-failed', 'Gagal', /tabel yang sedang diubah/],
		['status-deleted', 'Dihapus', /Berkas ini sudah dihapus\./],
		['status-expired', 'Dihapus', /lebih dari 24 jam/]
	])('%s uses the words of the API', (name, badge, text) => {
		const view = databaseExportView(state(name), NOW);
		expect(view.badge?.label).toBe(badge);
		expect(view.text).toMatch(text);
	});

	it('does not call a file ready to download while downloads are closed', () => {
		expect(databaseExportView(state('status-suspended'), NOW).text).toMatch(/^Berkasnya tersimpan/);
	});

	it('shows a status it does not know as itself', () => {
		const ready = state('status-ready');
		const view = databaseExportView({ ...ready, export: { ...ready.export!, status: 'paused' } });
		expect(view).toMatchObject({ badge: { label: 'paused' }, text: EXPORT_COPY.unknown });
	});

	it('names an account that no longer exists', () => {
		expect(exportActor(null, NOW.toISOString(), NOW)).toMatch(/^Akun yang sudah dihapus, /);
	});
});

describe('the last export, before deleting the database', () => {
	it.each([
		['status-ready', /^Ekspor terakhir diminta \d\d\.00 \(siap\)\.$/],
		['status-failed', /^Ekspor terakhir diminta \d\d\.\d\d \(gagal\)\.$/],
		['status-none', /^Belum ada ekspor dalam 30 hari terakhir\.$/]
	])('%s', (name, text) => {
		expect(lastExportText(state(name), NOW)).toMatch(text);
	});
});

describe('refusals', () => {
	it('shows the reason of the API, except that this very export is still open', () => {
		expect(shownRefusal(state('status-ready-limit'))).toMatch(/3 kali dalam 24 jam terakhir/);
		expect(shownRefusal(state('status-too-large'))).toMatch(/1\.300 MB/);
		const queued = state('status-queued');
		expect(queued.refusal?.code).toBe('DATABASE_EXPORT_IN_PROGRESS');
		expect(shownRefusal(queued)).toBeNull();
	});

	it('closes links while exports are suspended or the account has to wait a day', () => {
		expect(linksClosed(state('status-suspended'))).toBe(true);
		expect(linksClosed(state('status-credentials-new'))).toBe(true);
		expect(linksClosed(state('status-owner-new'))).toBe(true);
		expect(linksClosed(state('status-ready-limit'))).toBe(false);
	});

	it('keeps the API text of a used up limit, and gives a bare refusal words', () => {
		expect(exportErrorMessage(errorFromExportFixture('request-limit'), 'x')).toMatch(
			/mencoba lagi mulai 30 Desember 2026/
		);
		expect(exportErrorMessage(errorFromExportFixture('request-member'), 'x')).toBe(
			EXPORT_COPY.ownerOnly
		);
		expect(exportErrorMessage(new ApiError('Not found', 404), 'x')).toBe('x');
	});
});

it('writes the limits from what the API sends', () => {
	expect(exportLimitLines(state('status-none').limits).join(' ')).toBe(
		'Database sampai 1 GB, dan berkas sampai 512 MB. Dalam 24 jam, paling banyak 3 ekspor per database dan 5 per workspace. Yang gagal di tengah jalan ikut dihitung. Satu workspace menyimpan satu berkas, dan berkasnya dihapus 24 jam setelah diminta.'
	);
});
