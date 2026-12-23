import { describe, expect, it } from 'vitest';
import { NetworkError } from '$lib/api/errors';
import { parseProjectAppeals } from '$lib/api/resources/appeals';
import { errorFromAbuseFixture, getAbuseFixture } from '$lib/testing/abuse-fixtures';
import {
	appealProblem,
	appealState,
	currentAppeal,
	describeAppealRefusal,
	isAppealUnavailable,
	liftedNews,
	mayBeJustLifted
} from './presentation';
import { APPEAL_POLL_MS } from './presentation';
import { appealPollInterval } from './queries';

const appeals = (name: string) => parseProjectAppeals(getAbuseFixture(name).body);
const suspendedAt = (name: string) =>
	(getAbuseFixture(name).body as { data: { suspension: { suspended_at: string } } }).data.suspension
		.suspended_at;

describe('the appeal that counts', () => {
	it('is the one against the suspension in force', () => {
		const upheld = appeals('appeals-upheld');
		const at = suspendedAt('project-upheld');
		expect(currentAppeal(upheld, at)).toBe(upheld[0]);
		expect(currentAppeal(upheld, new Date(at).toISOString())).toBe(upheld[0]);
		expect(currentAppeal(upheld, '2027-01-01T00:00:00+00:00')).toBeNull();
		expect(currentAppeal(upheld, null)).toBeNull();
	});

	it('is an undecided one whatever its date', () => {
		const open = appeals('appeals-open');
		expect(currentAppeal(open, null)).toBe(open[0]);
	});

	it.each([
		['appeals-none', 'none'],
		['appeals-open', 'waiting'],
		['appeals-upheld', 'upheld'],
		['appeals-after-lift', 'lifted']
	])('%s reads as %s', (name, state) => {
		expect(appealState(appeals(name)[0] ?? null)).toBe(state);
	});
});

describe('a lifted suspension', () => {
	const lifted = appeals('appeals-after-lift');
	const decided = Date.parse(lifted[0].decided_at!);
	const project = { status: 'active', runtime_status: 'stopped', latest_deployment: null };

	it('is news until a newer deployment, two weeks, or another suspension', () => {
		expect(liftedNews(lifted, project, decided + 1000)).toBe(lifted[0]);
		const deployed = { created_at: new Date(decided + 500).toISOString() };
		expect(
			liftedNews(lifted, { ...project, latest_deployment: deployed }, decided + 1000)
		).toBeNull();
		expect(liftedNews(lifted, project, decided + 15 * 86_400_000)).toBeNull();
		expect(liftedNews(lifted, { ...project, status: 'suspended' }, decided + 1000)).toBeNull();
		expect(liftedNews(appeals('appeals-upheld'), project, decided + 1000)).toBeNull();
	});

	it('is only looked for where nothing runs', () => {
		expect(mayBeJustLifted(project)).toBe(true);
		expect(mayBeJustLifted({ ...project, runtime_status: 'running' })).toBe(false);
	});
});

describe('sending', () => {
	it('checks the message against the limit of the server', () => {
		expect(appealProblem('  ', 10)).toMatch(/Tulis dulu/);
		expect(appealProblem('a'.repeat(11), 10)).toMatch(/10 karakter/);
		expect(appealProblem('halo', 10)).toBeNull();
	});

	it.each([
		['appeal-already-open', 'open'],
		['appeal-not-available', 'gone'],
		['appeals-forbidden', 'gone'],
		['appeals-off', 'gone'],
		['appeal-rate-limited', 'other']
	])('%s reads as %s', (name, kind) => {
		expect(describeAppealRefusal(errorFromAbuseFixture(name)).kind).toBe(kind);
	});

	it('does not know whether a message without an answer arrived', () => {
		expect(describeAppealRefusal(new NetworkError()).kind).toBe('unsure');
	});
});

describe('reading', () => {
	it('asks again only while a decision is due', () => {
		expect(appealPollInterval(appeals('appeals-open'))).toBe(APPEAL_POLL_MS);
		expect(appealPollInterval(appeals('appeals-upheld'))).toBe(false);
		expect(appealPollInterval(undefined, errorFromAbuseFixture('appeal-rate-limited'))).toBe(
			1_800_000
		);
	});

	it('takes a refusal to read as "not here"', () => {
		expect(isAppealUnavailable(errorFromAbuseFixture('appeals-forbidden'))).toBe(true);
		expect(isAppealUnavailable(errorFromAbuseFixture('appeals-off'))).toBe(true);
		expect(isAppealUnavailable(new NetworkError())).toBe(false);
	});
});
