import { describe, expect, it } from 'vitest';
import {
	groupSecret,
	normalizeRecoveryCode,
	proofProblem,
	recoveryCodesFile,
	toProof
} from './codes';
import { formatWait, TWO_FACTOR_COPY as COPY } from './copy';

describe('typed codes', () => {
	it.each(['123456', '123 456', ' 123-456 ', '1 2 3 4 5 6'])('takes %j as an app code', (typed) => {
		expect(proofProblem('totp', typed)).toBeNull();
		expect(toProof('totp', typed)).toEqual({ code: '123456' });
	});

	it.each(['12345', '1234567', 'abcdef'])('explains %j before it costs an attempt', (typed) => {
		expect(proofProblem('totp', typed)).toBe(COPY.codeMalformed);
	});

	it.each(['7K2QM-X9D4T', '7k2qm x9d4t', '7k2qmx9d4t', ' 7K2QM - X9D4T '])(
		'takes %j as a recovery code',
		(typed) => {
			expect(proofProblem('recovery_code', typed)).toBeNull();
			expect(toProof('recovery_code', typed)).toEqual({ recovery_code: '7K2QM-X9D4T' });
		}
	);

	it('reads I, L, and O as the API does, and refuses what no code contains', () => {
		expect(normalizeRecoveryCode('ilo00-aaaaa')).toBe('11000-AAAAA');
		expect(proofProblem('recovery_code', 'UUUUU-UUUUU')).toBe(COPY.recoveryCodeMalformed);
		expect(proofProblem('recovery_code', '7K2QM')).toBe(COPY.recoveryCodeMalformed);
	});

	it('asks for the code when nothing was typed', () => {
		expect(proofProblem('totp', '  ')).toBe(COPY.codeMissing);
		expect(proofProblem('recovery_code', '-')).toBe(COPY.recoveryCodeMissing);
	});
});

it('groups the secret by four without changing it', () => {
	const grouped = groupSecret('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
	expect(grouped).toBe('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
});

it('names the account and lists one code per line in the file', () => {
	const file = recoveryCodesFile(['AAAAA-AAAAA', 'BBBBB-BBBBB'], 'rani@example.test');
	expect(file).toContain('Akun: rani@example.test\n');
	expect(file).toMatch(/\nAAAAA-AAAAA\nBBBBB-BBBBB\n$/);
	expect(recoveryCodesFile(['AAAAA-AAAAA'], undefined)).not.toContain('Akun');
});

it('rounds a wait up', () => {
	expect(formatWait(0.2)).toBe('1 detik');
	expect(formatWait(59)).toBe('59 detik');
	expect(formatWait(61)).toBe('2 menit');
});
