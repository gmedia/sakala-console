import { describe, expect, it } from 'vitest';
import { ApiError } from '$lib/api/errors';
import { parseProjectUptimeResponse, type UptimeIncident } from '$lib/api/resources/uptime';
import down from '../../../../tests/fixtures/log-uptime/uptime-down.json';
import unknown from '../../../../tests/fixtures/log-uptime/uptime-unknown.json';
import {
	downtimeLabel,
	failureLabel,
	incidentDurationSeconds,
	incidentOutcome,
	isUptimeOff,
	uptimeEnabled,
	uptimeSince,
	uptimeStatusView
} from './presentation';
import { resolveUptimePollInterval } from './queries';

const base = parseProjectUptimeResponse(unknown.body);

describe('uptimeStatusView', () => {
	it('gives every status a label in words, not only a colour', () => {
		expect(uptimeStatusView({ ...base, status: 'up' })).toMatchObject({
			label: 'Menjawab',
			tone: 'success'
		});
		expect(uptimeStatusView(parseProjectUptimeResponse(down.body))).toEqual({
			label: 'Tidak menjawab',
			tone: 'error',
			sentence: '14 pemeriksaan terakhir gagal: aplikasi menjawab dengan error 503.'
		});
		expect(uptimeStatusView(base).label).toBe('Menunggu pemeriksaan');
		expect(uptimeStatusView({ ...base, status: 'later' }).label).toBe('Status tidak dikenal');
	});

	it('says a down app that answered its last check is recovering, not "0 checks failed"', () => {
		const recovering = { ...parseProjectUptimeResponse(down.body), consecutive_failures: 0 };

		expect(uptimeStatusView(recovering)).toEqual({
			label: 'Tidak menjawab',
			tone: 'error',
			sentence:
				'Pemeriksaan terakhir berhasil. Dianggap menjawab lagi setelah 2 kali berhasil berturut-turut.'
		});
	});

	it('says why an app is not checked, for every reason the API sends', () => {
		const reasons = {
			sleeping: 'Aplikasi sedang tidur',
			stopped: 'Aplikasi tidak berjalan',
			deploying: 'Deployment sedang berjalan',
			suspended: 'Proyek ini ditangguhkan',
			static_files: 'Situs statis disajikan langsung tanpa container',
			node_unsupported: 'belum bisa memeriksa uptime',
			no_recent_checks: 'Hasil pemeriksaan terbaru belum masuk'
		};
		for (const [reason, words] of Object.entries(reasons)) {
			const view = uptimeStatusView({
				...base,
				status: 'not_monitored',
				not_monitored_reason: reason
			});
			expect(view.label).toBe('Tidak dipantau');
			expect(view.sentence).toContain(words);
		}
		expect(
			uptimeStatusView({ ...base, status: 'not_monitored', not_monitored_reason: 'later' }).sentence
		).toBe('Aplikasi ini sedang tidak diperiksa.');
	});
});

describe('uptimeSince', () => {
	it('dates an outage from its first failed check, not from when it was declared down', () => {
		const uptime = parseProjectUptimeResponse(down.body);

		expect(uptime.status_since).toBe('2026-12-05T07:48:00.000000Z');
		expect(uptimeSince(uptime)).toBe('2026-12-05T07:46:00.000000Z');
		expect(uptimeSince({ ...uptime, incidents: [] })).toBe(uptime.status_since);
	});

	it('uses the stored change for an app that answers, and nothing otherwise', () => {
		expect(uptimeSince({ ...base, status: 'up', status_since: '2026-12-04T09:12:00Z' })).toBe(
			'2026-12-04T09:12:00Z'
		);
		expect(
			uptimeSince({ ...base, status: 'not_monitored', status_since: '2026-12-04T09:12:00Z' })
		).toBeNull();
		expect(uptimeSince(base)).toBeNull();
	});
});

describe('incidents', () => {
	const incident: UptimeIncident = {
		id: 'i-1',
		deployment_id: null,
		started_at: '2026-12-05T07:00:00Z',
		ended_at: '2026-12-05T07:12:00Z',
		reason: 'timeout',
		status_code: null,
		ended_reason: 'recovered',
		notified: false
	};

	it('names the failure in a few words', () => {
		expect(failureLabel('http_5xx', 502)).toBe('Error 502');
		expect(failureLabel('http_5xx', null)).toBe('Menjawab dengan error');
		expect(failureLabel('timeout', null)).toBe('Tidak menjawab dalam 5 detik');
		expect(failureLabel('unresolved', null)).toBe('Container tidak ditemukan');
		expect(failureLabel('later', null)).toBe('Pemeriksaan gagal');
	});

	it('says how it ended, and how long it lasted, up to now while open', () => {
		expect(incidentOutcome(incident)).toBe('Pulih');
		expect(incidentOutcome({ ...incident, ended_reason: 'not_monitored' })).toBe(
			'Pemeriksaan berhenti'
		);
		expect(incidentOutcome({ ...incident, ended_at: null, ended_reason: null })).toBe(
			'Masih berlangsung'
		);
		expect(incidentDurationSeconds(incident, 0)).toBe(720);
		expect(
			incidentDurationSeconds({ ...incident, ended_at: null }, Date.parse('2026-12-05T07:05:00Z'))
		).toBe(300);
	});

	it('says a clean week in words', () => {
		expect(downtimeLabel(0)).toBe('Tidak pernah');
		expect(downtimeLabel(1200)).toBe('20 menit');
	});
});

describe('availability', () => {
	it('is on only when the limits say so, and a 404 stops the polling', () => {
		expect(uptimeEnabled(undefined)).toBe(false);
		expect(
			uptimeEnabled({ uptime: { enabled: true } } as Parameters<typeof uptimeEnabled>[0])
		).toBe(true);
		expect(isUptimeOff(new ApiError('', 404))).toBe(true);
		expect(resolveUptimePollInterval(new ApiError('', 404))).toBe(false);
		expect(resolveUptimePollInterval(null)).toBe(60_000);
		expect(
			resolveUptimePollInterval(new ApiError('', 429, {}, undefined, { retryAfterSeconds: 5 }))
		).toBe(5_000);
	});
});
