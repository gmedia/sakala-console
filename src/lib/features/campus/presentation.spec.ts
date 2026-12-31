import { describe, expect, it } from 'vitest';
import { NetworkError } from '$lib/api/errors';
import { parseCampusVerificationResponse } from '$lib/api/resources/institution-verification';
import { errorFromCampusFixture, getCampusFixture } from '$lib/testing/campus-fixtures';
import {
	campusErrorView,
	campusView,
	codeProblem,
	normalizeCode,
	pendingSentence,
	releaseCopy,
	suggestedCampusEmail,
	waitText
} from './presentation';

const status = (name: string) => parseCampusVerificationResponse(getCampusFixture(name).body);
const at = (iso: string) => new Date(iso).getTime();

describe('campus view', () => {
	it('offers the form with no badge before any verification', () => {
		expect(campusView(status('status-none'))).toMatchObject({
			state: 'none',
			badge: null,
			active: false,
			renewalDue: false
		});
	});

	it('says until when a verified claim holds, and asks to renew from 60 days before', () => {
		const verified = status('status-verified');
		const early = campusView(verified, at('2027-01-15T00:00:00Z'));
		expect(early).toMatchObject({ state: 'verified', active: true, renewalDue: false });
		expect(early.badge?.label).toBe('Terverifikasi');
		expect(early.sentence).toMatch(/^Berlaku sampai 30 November 2027\.$/);

		const late = campusView(verified, at('2027-10-15T00:00:00Z'));
		expect(late.renewalDue).toBe(true);
		expect(late.sentence).toBe(
			'Berakhir 30 November 2027. Verifikasi ulang supaya batasnya tetap berlaku.'
		);
	});

	it('asks to renew during grace, with the day the profile is released', () => {
		const view = campusView(status('status-grace'));
		expect(view).toMatchObject({ state: 'grace', active: true, renewalDue: true });
		expect(view.badge).toEqual({ label: 'Masa tenggang', tone: 'warning' });
		expect(view.sentence).toContain('29 November 2027');
	});

	it('says an ended claim ended, and names the admin and reason of a revoked one', () => {
		expect(campusView(status('status-expired'))).toMatchObject({
			state: 'expired',
			active: false,
			badge: { label: 'Berakhir' }
		});
		const revoked = campusView(status('status-revoked'));
		expect(revoked.badge).toEqual({ label: 'Dicabut', tone: 'error' });
		expect(revoked.sentence).toBe('Dicabut admin 30 November 2026: Akun dipakai bergantian.');
	});

	it('under an admin profile, never says the campus limits carry on', () => {
		const grace = campusView(status('status-grace-admin-profile'));
		expect(grace).toMatchObject({ state: 'grace', adminProfile: true, renewalDue: true });
		expect(grace.sentence).toBe('Email ini tetap tercatat di akunmu sampai 30 Desember 2026.');

		const late = campusView(status('status-verified-admin-profile'), at('2027-10-15T00:00:00Z'));
		expect(late.renewalDue).toBe(true);
		expect(late.sentence).toBe('Berakhir 30 November 2027.');
	});

	it('says releasing keeps the campus limits 30 days, or only the address under an admin profile', () => {
		expect(releaseCopy(status('status-verified'))).toEqual({
			body: 'Batas kampus tetap berlaku 30 hari, lalu dilepas.',
			dialogText:
				'Batas Kampus terverifikasi tetap berlaku 30 hari, lalu dilepas. Selama itu email ini tidak bisa dipakai akun lain.',
			released: 'Verifikasi kampus dilepas. Batasnya berlaku 30 hari lagi.'
		});
		const admin = releaseCopy(status('status-verified-admin-profile'));
		expect(admin.body).toBe(
			'Email ini tetap tercatat di akunmu 30 hari, dan batas dari admin tidak berubah.'
		);
		for (const text of Object.values(admin))
			expect(text).not.toMatch(/batas kampus|Kampus terverifikasi/i);
	});

	it('says the admin profile applies only when an admin profile wins', () => {
		expect(campusView(status('status-verified-admin-profile')).adminProfile).toBe(true);
		expect(campusView(status('status-verified')).adminProfile).toBe(false);
	});

	it('treats a status a newer API adds as no claim', () => {
		expect(campusView({ ...status('status-none'), status: 'suspended' }).state).toBe('none');
	});
});

describe('pending code', () => {
	const pending = status('status-pending').pending!;

	it('names the address and the time the code stops working', () => {
		const info = pendingSentence(pending, at('2026-11-30T03:10:00Z'));
		expect(info.expired).toBe(false);
		expect(info.text).toMatch(
			/^Kode dikirim ke rani\.putri@mhs\.uinsaizu\.ac\.id, berlaku sampai pukul \d{2}\.\d{2}\.$/
		);
	});

	it('asks for a new code once it expired', () => {
		expect(pendingSentence(pending, at('2026-11-30T03:31:00Z'))).toEqual({
			text: 'Kode untuk rani.putri@mhs.uinsaizu.ac.id sudah tidak berlaku. Kirim kode baru.',
			expired: true
		});
	});

	it('checks the code for six digits, ignoring spaces', () => {
		expect(normalizeCode(' 123 456 ')).toBe('123456');
		expect(codeProblem('123 456')).toBeNull();
		expect(codeProblem('')).toBe('Isi kode dari email kampusmu.');
		expect(codeProblem('12ab')).toBe('Kode terdiri dari 6 angka.');
		expect(codeProblem('1234567')).toBe('Kode terdiri dari 6 angka.');
	});
});

describe('campus refusals', () => {
	it.each([
		['request-not-eligible', 'email', 'Pakai email kampus yang berakhiran .ac.id'],
		['request-not-eligible-address', 'email', 'Tulis email kampusmu tanpa tanda kutip'],
		['request-blocked', 'email', 'Email dari domain ini belum diterima'],
		['request-revoked', 'email', 'Admin Sakala mencabut verifikasi email ini'],
		['request-invalid-email', 'email', 'Kolom email harus berupa alamat email'],
		['confirm-invalid', 'code', 'Kode salah atau sudah tidak berlaku'],
		['confirm-malformed', 'code', 'Kode terdiri dari 6 angka.'],
		['confirm-taken', 'form', 'Email kampus ini sudah dipakai akun lain'],
		['request-full', 'form', 'Kuota verifikasi kampus di Sakala sedang penuh'],
		['request-rate-limited', 'form', 'Terlalu banyak permintaan kode. Coba lagi dalam 40 menit.'],
		['request-account-unverified', 'form', 'Verifikasi email akunmu dulu'],
		['request-email-unavailable', 'form', 'Sakala sedang tidak bisa mengirim email'],
		['request-unavailable', 'form', 'Verifikasi kampus sedang tidak tersedia']
	])('%s shows under %s', (name, place, text) => {
		const view = campusErrorView(errorFromCampusFixture(name), 'cadangan');
		expect(view.place).toBe(place);
		expect(view.message).toContain(text);
	});

	it('asks for the .ac.id ending when an older API sends no reason', () => {
		const error = errorFromCampusFixture('request-not-eligible-address');
		delete error.details.reason;
		expect(campusErrorView(error, 'cadangan').message).toBe(
			'Pakai email kampus yang berakhiran .ac.id, misalnya nama@mhs.kampusmu.ac.id.'
		);
	});

	it('keeps connection failures to the shared message', () => {
		expect(campusErrorView(new NetworkError(), 'cadangan')).toEqual({
			place: 'form',
			message: 'Sakala API tidak dapat dijangkau.'
		});
		expect(campusErrorView(new TypeError('x'), 'cadangan').message).toBe('cadangan');
	});

	it('says a wait in minutes or hours, rounded up', () => {
		expect(waitText(20)).toBe('20 detik');
		expect(waitText(61)).toBe('2 menit');
		expect(waitText(2400)).toBe('40 menit');
		expect(waitText(3700)).toBe('1 jam 2 menit');
		expect(waitText(86_400)).toBe('24 jam');
	});
});

describe('suggested address', () => {
	it('suggests the account email only when it is a campus address', () => {
		expect(suggestedCampusEmail('dosen@kampus.ac.id')).toBe('dosen@kampus.ac.id');
		expect(suggestedCampusEmail('rani@gmail.com')).toBe('');
		expect(suggestedCampusEmail(undefined)).toBe('');
	});

	it('follows the API when it offers verification for the account email, whatever its ending', () => {
		const offer = { max_databases: 1, max_database_storage_mb: 256 };
		expect(suggestedCampusEmail('rani@kampus.example', offer)).toBe('rani@kampus.example');
		expect(suggestedCampusEmail(undefined, offer)).toBe('');
		expect(suggestedCampusEmail('rani@gmail.com', null)).toBe('');
	});
});
