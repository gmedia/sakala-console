import { describe, expect, it, vi } from 'vitest';
import { parseAdminCampusClaims } from '$lib/api/resources/admin/institutions';
import { getCampusFixture } from '$lib/testing/campus-fixtures';
import {
	canRevokeClaim,
	claimDateText,
	claimDetail,
	claimStatusView,
	userClaimsHref
} from './campus';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

const claims = parseAdminCampusClaims(getCampusFixture('admin-verifications').body).data;
const byStatus = (status: string) => claims.find((claim) => claim.status === status)!;

describe('admin campus claims', () => {
	it('labels every status, and shows an unknown one as itself', () => {
		expect(claims.map((claim) => claimStatusView(claim.status).label)).toEqual([
			'Berakhir',
			'Dicabut',
			'Masa tenggang',
			'Menunggu kode',
			'Terverifikasi'
		]);
		expect(claimStatusView('frozen')).toEqual({ label: 'frozen', tone: 'neutral' });
	});

	it('offers Cabut only for a waiting code or a claim in force', () => {
		expect(claims.filter(canRevokeClaim).map((claim) => claim.status)).toEqual([
			'grace',
			'pending',
			'verified'
		]);
	});

	it('says why a revoked claim ended and whether it holds the address back', () => {
		const revoked = byStatus('revoked');
		expect(claimDetail(revoked)).toBe('Akun dipakai bergantian. Alamat ditahan untuk akun ini.');
		expect(
			claimDetail({ ...revoked, blocks_reclaim: false, reclaim_allowed_at: '2026-12-01T03:00:00Z' })
		).toBe('Akun dipakai bergantian. Klaim ulang diizinkan 1 Des 2026.');
		expect(claimDetail(byStatus('verified'))).toBeNull();
	});

	it('shows the date that matters for each status, in WIB', () => {
		expect(claimDateText(byStatus('verified'))).toBe('Sampai 30 Nov 2027');
		expect(claimDateText(byStatus('pending'))).toBe('Kode 30 Nov 2026');
		expect(claimDateText(byStatus('expired'))).toBe('Berakhir 28 Jul 2026');
	});

	it('links to the claims of one account', () => {
		expect(userClaimsHref(6)).toBe('/admin/institution-verifications?user_id=6');
	});
});
