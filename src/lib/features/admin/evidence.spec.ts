import { describe, expect, it } from 'vitest';
import { parseAbuseReport } from '$lib/api/resources/admin/abuse-reports';
import { getAbuseFixture } from '$lib/testing/abuse-fixtures';
import {
	chartMeasure,
	countsAcrossContainers,
	describeRule,
	describeVisitors,
	evidenceChart,
	measureLabel,
	portLabel,
	readEvidence,
	type Evidence
} from './evidence';

const raw = (name: string) => parseAbuseReport(getAbuseFixture(name).body).evidence;
const read = (value: Record<string, unknown>) => readEvidence(value) as Evidence;

describe('evidence as the API sends it', () => {
	it.each([
		['detector-scan-suspect', 'distinct_dst_ips', 100, 550],
		['detector-scan-severe', 'off_web_pairs', 300, 594],
		['detector-fanout', 'distinct_dst_ips', 50, 84],
		['detector-cpu', 'cpu_percent_of_limit', 85, 100]
	])('%s draws the measure furthest over its limit', (name, measure, limit, highest) => {
		const chart = evidenceChart(read(raw(name)));
		expect(chart).toMatchObject({ measure, limit, highest: { value: highest } });
		expect(new Set(chart?.columns.map((column) => column.length)).size).toBe(1);
	});

	it('says every rule in words, with the limits that applied', () => {
		expect(describeRule(read(raw('detector-scan-severe'))).meaning).toContain(
			'minimal 300 pasangan alamat dan port berbeda di luar port web dan DNS dalam satu menit selama 3 menit berturut-turut'
		);
		expect(describeRule(read(raw('detector-scan-suspect'))).meaning).toMatch(
			/minimal 200 pasangan alamat dan port atau minimal 100 alamat berbeda per menit, pada 2 dari 5 menit terakhir\. Satu menit saja juga cukup kalau ada minimal 300 pasangan/
		);
		expect(describeRule(read(raw('detector-fanout'))).meaning).toContain('minimal 50 alamat');
		expect(describeRule(read(raw('detector-cpu'))).meaning).toContain('minimal 85% dari batas');
	});

	it('names what the same numbers can come from', () => {
		expect(describeRule(read(raw('detector-cpu'))).caveat).toContain('render video');
		expect(describeRule(read(raw('detector-scan-suspect'))).caveat).toContain('Pemeriksa tautan');
	});

	it('draws the off-web pairs of the one fast minute that was enough for scan_suspect', () => {
		const evidence = read({
			...raw('detector-scan-suspect'),
			minutes: [
				{
					ended_at: '2026-12-24T01:01:00Z',
					distinct_dst_ips: 1,
					distinct_dst_pairs: 550,
					off_web_pairs: 900
				}
			]
		});
		expect(evidenceChart(evidence)).toMatchObject({
			measure: 'off_web_pairs',
			limit: 300,
			highest: { value: 900 }
		});
	});

	it('marks a minute that was only partly seen', () => {
		const { minutes } = read(raw('detector-scan-suspect'));
		expect(minutes.map((minute) => minute.gaps)).toEqual([
			[],
			['diamati 38 detik', '12 event hilang']
		]);
	});

	it('knows when one destination may be counted twice', () => {
		const one = read(raw('detector-fanout'));
		const two = read({ minutes: [{ ended_at: '2026-12-24T01:01:00Z', containers: 2 }] });
		expect(countsAcrossContainers(one, 'distinct_dst_ips')).toBe(false);
		expect(countsAcrossContainers(two, 'distinct_dst_ips')).toBe(true);
		expect(countsAcrossContainers(two, 'off_web_pairs')).toBe(false);
	});

	it('reads visitors by what the container does', () => {
		const cpu = read(raw('detector-cpu'));
		expect(describeVisitors(cpu)).toBe('Tidak ada pengunjung selama jam itu.');
		expect(describeVisitors({ ...cpu, hadRequests: true })).toContain('Ada pengunjung');
		expect(
			describeVisitors({
				...cpu,
				container: { process: 'render', replica: 0, cpuLimitMillis: 500 }
			})
		).toContain('wajar untuk worker');
		expect(describeVisitors(read(raw('detector-fanout')))).toBeNull();
	});
});

describe('evidence that is empty, partial, or from a newer API', () => {
	it('is nothing for a report from a person', () => {
		expect(readEvidence(raw('report'))).toBeNull();
	});

	it('keeps what it can read and drops what it cannot', () => {
		const evidence = read({
			rule: 7,
			thresholds: null,
			peak: { new_conns: 'banyak', distinct_dst_ips: 12 },
			top_dst_ports: [null, { port: 'x' }, { port: 22 }],
			container: [],
			had_requests: 'ya',
			minutes: [null, {}, { ended_at: 'kemarin' }, { ended_at: '2026-12-24T01:01:00Z' }]
		});
		expect(evidence).toMatchObject({
			rule: null,
			thresholds: {},
			requiredMinutes: null,
			peak: { distinct_dst_ips: 12 },
			ports: [{ protocol: '?', port: 22, connections: null }],
			container: null,
			hadRequests: null
		});
		expect(evidence.minutes).toHaveLength(1);
		expect(evidenceChart(evidence)).toBeNull();
		expect(describeRule(evidence).label).toBe('Aturan tidak tercatat');
	});

	it.each(['scan_severe', 'scan_suspect', 'fanout_sustained', 'cpu_sustained'])(
		'says %s without numbers when its limits are missing',
		(rule) => {
			expect(describeRule(read({ rule })).meaning).not.toMatch(/undefined|null|NaN|\d/);
		}
	);

	it('shows an unknown rule and measure as themselves, and still draws them', () => {
		const evidence = read({
			rule: 'mail_burst',
			thresholds: { sent_mails: 100, minutes: 5 },
			peak: { sent_mails: 900 },
			minutes: [{ ended_at: '2026-12-24T01:01:00Z', sent_mails: 900 }],
			domains: ['a.example']
		});
		expect(describeRule(evidence).label).toBe('mail_burst');
		expect(chartMeasure(evidence)).toBe('sent_mails');
		expect(measureLabel('sent_mails')).toBe('sent_mails');
		expect(evidenceChart(evidence)?.columns).toEqual([
			[1798074000, 1798074060],
			[null, 900],
			[100, 100]
		]);
		expect(evidence.other).toEqual([['domains', ['a.example']]]);
	});

	it('draws without a limit, and puts minutes in order', () => {
		const evidence = read({
			minutes: [
				{ ended_at: '2026-12-24T01:02:00Z', new_conns: 5 },
				{ ended_at: '2026-12-24T01:01:00Z', new_conns: 9 }
			]
		});
		expect(evidenceChart(evidence)).toMatchObject({
			measure: 'new_conns',
			limit: null,
			highest: { value: 9 }
		});
		expect(evidenceChart(evidence)?.columns[1]).toEqual([null, 9, 5]);
	});

	it('names common ports and only those', () => {
		expect(portLabel({ protocol: 'tcp', port: 22 })).toBe('22/tcp (SSH)');
		expect(portLabel({ protocol: 'udp', port: 50001 })).toBe('50001/udp');
	});
});
