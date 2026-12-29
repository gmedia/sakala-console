import { describe, expect, it } from 'vitest';
import {
	EMAIL_CHANGED_CONTENT,
	EMAIL_VERIFIED_CONTENT,
	emailVerifiedContent,
	parseCampusSignupResult,
	parseEmailLinkStatus,
	type AuthStatusContent
} from './email-link-status';

/** Sentences in a text: a stop followed by more text starts the next one. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=\S)/).length;

describe('parseEmailLinkStatus', () => {
	it('accepts only what the API sends', () => {
		expect(parseEmailLinkStatus('success')).toBe('success');
		expect(parseEmailLinkStatus('error')).toBe('error');
	});

	it.each([null, '', 'SUCCESS', 'ok', '<script>'])('treats %s as unknown', (value) => {
		expect(parseEmailLinkStatus(value)).toBe('unknown');
	});
});

describe('the campus part of a verified email', () => {
	it('accepts only what the API answers', () => {
		expect(parseCampusSignupResult('verified')).toBe('verified');
		expect(parseCampusSignupResult('refused')).toBe('refused');
		for (const value of [null, '', '1', 'Verified']) {
			expect(parseCampusSignupResult(value)).toBeNull();
		}
	});

	it('is told only together with a success', () => {
		expect(emailVerifiedContent('success', 'verified').title).toBe(
			'Email dan kampus terverifikasi'
		);
		expect(emailVerifiedContent('success', 'refused').title).toBe(
			'Email terverifikasi, kampus belum'
		);
		expect(emailVerifiedContent('success', null)).toBe(EMAIL_VERIFIED_CONTENT.success);
		expect(emailVerifiedContent('error', 'verified')).toBe(EMAIL_VERIFIED_CONTENT.error);
		expect(emailVerifiedContent('unknown', 'verified')).toBe(EMAIL_VERIFIED_CONTENT.unknown);
	});
});

describe('the email link screens', () => {
	const screens: [string, AuthStatusContent][] = [
		['campus verified', emailVerifiedContent('success', 'verified')],
		['campus refused', emailVerifiedContent('success', 'refused')],
		...Object.entries(EMAIL_VERIFIED_CONTENT).map(
			([status, content]): [string, AuthStatusContent] => [`verified ${status}`, content]
		),
		...Object.entries(EMAIL_CHANGED_CONTENT).map(
			([status, content]): [string, AuthStatusContent] => [`changed ${status}`, content]
		)
	];

	it.each(screens)('say one sentence for %s (docs/UI_GUIDELINES.md)', (_name, content) => {
		expect(sentences(content.description)).toBe(1);
	});
});
