import { describe, expect, it } from 'vitest';
import { apiErrorFromResponse, NetworkError } from '$lib/api/errors';
import { parseAbuseReport } from '$lib/api/resources/admin/abuse-reports';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import {
	abuseReportsEnabled,
	canDisableDomain,
	describeAbuseProblem,
	eventTitle,
	isUrgentReport,
	lockRequested,
	isReportSearch,
	openableUrl,
	queueStatusParams,
	reportedUrlProblem,
	reportTitle,
	showHiddenCharacters
} from './abuse';
import { actionRequest, describeAction, type ReportAction } from './abuse-actions';
import { createRequestKey } from './idempotency';
import { deriveAbuseReportSteps, deriveAdminProjectSteps } from './panel';

const detail = (name: string) => parseAbuseReport(getAbuseFixture(name).body);
const problem = (name: string, safeToRepeat = false) =>
	describeAbuseProblem(errorFromAbuseFixture(name), { safeToRepeat });

describe('abuse reports', () => {
	it('is hidden while off, unknown, or not read yet', () => {
		expect(abuseReportsEnabled({ abuse_reports: { enabled: true, max_appeal_length: 1 } })).toBe(
			true
		);
		expect(abuseReportsEnabled({ abuse_reports: { enabled: false, max_appeal_length: 1 } })).toBe(
			false
		);
		expect(abuseReportsEnabled({})).toBe(false);
		expect(abuseReportsEnabled(undefined)).toBe(false);
	});

	it('names a report by its number, never its address or reporter', () => {
		expect(reportTitle(detail('report').report)).toBe('Laporan LP-7KQ2M9XWTB');
		expect(reportTitle(detail('appeal-report').report)).toMatch(/^Banding LP-/);
	});

	it('is urgent by the rule of platform:health', () => {
		expect(isUrgentReport(detail('report').report)).toBe(true);
		expect(isUrgentReport(detail('report-triaged').report)).toBe(false);
		expect(isUrgentReport(detail('report-unmatched').report)).toBe(false);
		// Appeals and every detector finding, whatever their category, until someone takes them.
		expect(isUrgentReport(detail('appeal-report').report)).toBe(true);
		expect(isUrgentReport(detail('appeal-report-upheld').report)).toBe(false);
		expect(isUrgentReport(detail('detector-cpu').report)).toBe(true);
		expect(isUrgentReport(detail('detector-triaged').report)).toBe(false);
		// New again with its assignee, after it got worse.
		expect(isUrgentReport(detail('detector-scan-severe').report)).toBe(true);
	});

	it.each([
		['', { open: '1' }],
		['closed', { open: '0' }],
		['all', {}],
		['triaging', { status: 'triaging' }]
	])('asks the API for status "%s"', (status, params) => {
		expect(queueStatusParams(status)).toEqual(params);
	});

	it('knows an email address, which must not become part of the URL', () => {
		expect(isReportSearch('rani@example.test')).toBe(false);
		expect(isReportSearch('Rani Pelapor')).toBe(false);
		expect(isReportSearch(' LP-7KQ2M9XWTB ')).toBe(true);
	});
});

describe('hostile addresses', () => {
	it.each([
		'javascript:alert(1)',
		'data:text/html,<script>1</script>',
		'vbscript:x',
		'blob:https://x.test/1',
		'bukan alamat',
		'',
		null
	])('never opens %s', (raw) => {
		expect(openableUrl(raw)).toBeNull();
	});

	it('opens http and https', () => {
		expect(openableUrl('https://bank.test/login')).toBe('https://bank.test/login');
		expect(openableUrl('http://bank.test')).toBe('http://bank.test/');
	});

	it('writes out characters that would redraw the text around them', () => {
		expect(showHiddenCharacters('bank\u202Emoc.test\u200B')).toBe('bank[U+202E]moc.test[U+200B]');
		expect(showHiddenCharacters('biasa saja')).toBe('biasa saja');
	});

	it('checks an address the way the API completes it', () => {
		expect(reportedUrlProblem('bank-masuk.sakala.app/login')).toBeNull();
		expect(reportedUrlProblem('https://bank.test')).toBeNull();
		expect(reportedUrlProblem('ftp://bank.test')).toMatch(/alamat web/);
		expect(reportedUrlProblem('localhost')).toMatch(/alamat web/);
		expect(reportedUrlProblem(`https://bank.test/${'a'.repeat(2048)}`)).toMatch(/2048/);
	});
});

describe('what a refusal means', () => {
	it.each([
		['refused-closed', /sudah ditutup dengan status "Selesai"/],
		['refused-not-matched', /belum terhubung/],
		['refused-match-changed', /proyek lain/],
		['refused-is-appeal', /Ini banding/],
		['refused-not-appeal', /bukan banding/],
		['refused-domain-state', /menjadi "Nonaktif"/],
		['refused-bucket-state', /masih berjalan di node/],
		['list-off', /dimatikan di server/]
	])('%s is stale, says why, and that nothing ran', (name, text) => {
		const { kind, message } = problem(name);
		expect(kind).toBe('stale');
		expect(message).toMatch(text);
		expect(message).toMatch(/Tidak ada yang dijalankan/);
	});

	it('sends a text that names the reporter back to the field', () => {
		expect(problem('refused-names-reporter')).toMatchObject({ kind: 'text' });
	});

	it('says a 409 without a code in the API words', () => {
		expect(problem('refused-already-suspended')).toEqual({
			kind: 'other',
			message: 'Proyek ini sudah ditangguhkan.'
		});
	});

	it.each([new NetworkError(), apiErrorFromResponse(502), new Error('shape')])(
		'does not claim that nothing happened without an answer (%s)',
		(error) => {
			const unsafe = describeAbuseProblem(error, { safeToRepeat: false });
			expect(unsafe.kind).toBe('unsure');
			expect(unsafe.message).toMatch(/Cek riwayat/);
			expect(describeAbuseProblem(error, { safeToRepeat: true }).message).toMatch(/dua kali/);
		}
	);
});

describe('timeline and resources', () => {
	it('names what an event happened to', () => {
		const full = detail('report-valkey-locked');
		expect(full.events.map((event) => eventTitle(event, full))).toEqual([
			'Laporan masuk',
			'Laporan ditangani',
			'Catatan',
			`Custom domain dinonaktifkan: ${full.domains[0].hostname}`,
			'Penguncian bucket diminta: unggahan',
			'Penguncian Valkey diminta: sesi'
		]);
		expect(eventTitle({ ...full.events[0], type: 'merged' }, full)).toBe('merged');
	});

	it('names what a detector did', () => {
		const full = detail('detector-scan-severe');
		expect(full.events.map((event) => eventTitle(event, full))).toEqual([
			'Ditemukan detektor: Dugaan pemindaian',
			'Laporan ditangani',
			'Temuannya memburuk: Pemindaian ke luar port web',
			'Proyek ditangguhkan otomatis: cek-tautan'
		]);
		expect(eventTitle({ ...full.events[0], metadata: {} }, full)).toBe('Ditemukan detektor');
	});

	it('knows a lock that was asked for while the node still reports ready', () => {
		const full = detail('report-bucket-locked');
		expect(lockRequested(full, 'bucket', full.buckets[0].id)).toBe(true);
		expect(lockRequested(full, 'valkey', full.valkeys[0].id)).toBe(false);
	});

	it('leaves a domain alone that an admin turned off or another project took', () => {
		expect(canDisableDomain({ status: 'verified', admin_disabled: false })).toBe(true);
		expect(canDisableDomain({ status: 'disabled', admin_disabled: true })).toBe(false);
		expect(canDisableDomain({ status: 'released', admin_disabled: false })).toBe(false);
	});
});

describe('actions', () => {
	const report = detail('report');
	const project = report.report.project!;
	const template = report.reason_template;
	const actions: ReportAction[] = [
		{ kind: 'suspend-project', project, template },
		{ kind: 'suspend-owner', owner: report.owners[0], template },
		{ kind: 'disable-domain', domain: report.domains[0], template },
		{ kind: 'lock-bucket', bucket: report.buckets[0], template },
		{ kind: 'lock-valkey', valkey: report.valkeys[0], template },
		{ kind: 'resolve', reference: 'LP-A' },
		{ kind: 'dismiss', reference: 'LP-A' },
		{ kind: 'duplicate', reference: 'LP-A' },
		{ kind: 'lift', reference: 'LP-A', project, ownSuspension: true },
		{ kind: 'uphold', reference: 'LP-A', project, ownSuspension: false }
	];

	it.each(actions.map((action) => [action.kind, action] as const))(
		'%s names its target and never the reporter',
		(_kind, action) => {
			const view = describeAction(action);
			expect(view.subject).not.toBe('');
			expect(view.consequence).not.toBe('');
			expect(JSON.stringify(view)).not.toMatch(/Rani|rani\.pelapor/);
		}
	);

	it('counts only the projects that are not suspended yet', () => {
		expect(describeAction(actions[1]).title).toBe('Tangguhkan 2 proyek?');
	});

	it('repeats in the dialog that the decider is the one who suspended', () => {
		expect(describeAction(actions[8]).consequence).toMatch(/Kamu sendiri yang menangguhkan/);
		expect(describeAction(actions[9]).consequence).not.toMatch(/Kamu sendiri/);
	});

	it('sends the project of the page, not of a later refetch', () => {
		const request = actionRequest(
			actions[0] as Extract<ReportAction, { kind: 'suspend-project' }>,
			'x',
			{
				key: () => 'k',
				duplicateOf: null
			}
		);
		expect(request).toEqual({
			action: 'suspend-project',
			project_id: project.id,
			reason: 'x',
			idempotencyKey: 'k'
		});
	});
});

describe('request keys', () => {
	it('keeps the key for the same body and changes it with the body', () => {
		let count = 0;
		const key = createRequestKey(() => `k${++count}`);
		expect(key({ reason: 'a' })).toBe('k1');
		expect(key({ reason: 'a' })).toBe('k1');
		expect(key({ reason: 'b' })).toBe('k2');
	});
});

describe('steps', () => {
	it('leads to every report about the project, only where the feature is on', () => {
		const steps = deriveAbuseReportSteps(detail('report').report);
		expect(steps[0].href).toMatch(/\/admin\/abuse\?project_id=.+&status=all$/);
		expect(deriveAbuseReportSteps(detail('report-unmatched').report).map((s) => s.id)).toEqual([
			'audit'
		]);
		const project = { deployments_count: 0, project: { id: 'p', slug: 's' } };
		expect(deriveAdminProjectSteps(project).map((step) => step.id)).toEqual(['audit']);
		expect(deriveAdminProjectSteps(project, true).map((step) => step.id)).toEqual([
			'reports',
			'audit'
		]);
	});
});
