import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiErrorFromResponse } from '$lib/api/errors';
import {
	createApiToken,
	listApiTokens,
	parseApiTokenList,
	parseIssuedApiToken,
	regenerateApiToken,
	revokeApiToken
} from '$lib/api/resources/api-tokens';
import { getCurrentUser } from '$lib/api/resources/auth';
import { getPilotLimits, parsePilotLimitsResponse } from '$lib/api/resources/pilot-limits';
import { listWorkspaces, type Workspace } from '$lib/api/resources/workspaces';
import { confirmIdentity } from '$lib/api/resources/two-factor';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { errorFromTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import created from '../../../../../tests/fixtures/api-tokens/create.json';
import limitRefusal from '../../../../../tests/fixtures/api-tokens/create-limit-exceeded.json';
import scopeRefusal from '../../../../../tests/fixtures/api-tokens/create-scope-not-allowed.json';
import validationRefusal from '../../../../../tests/fixtures/api-tokens/create-validation.json';
import listAtLimit from '../../../../../tests/fixtures/api-tokens/list-at-limit.json';
import listDemoted from '../../../../../tests/fixtures/api-tokens/list-demoted.json';
import listEmpty from '../../../../../tests/fixtures/api-tokens/list-empty.json';
import limitsOn from '../../../../../tests/fixtures/api-tokens/pilot-limits-on.json';
import regenerated from '../../../../../tests/fixtures/api-tokens/regenerate.json';
import ApiTokensTab from './ApiTokensTab.svelte';

vi.mock('$lib/api/resources/api-tokens', async (original) => ({
	...(await original<typeof import('$lib/api/resources/api-tokens')>()),
	listApiTokens: vi.fn(),
	createApiToken: vi.fn(),
	regenerateApiToken: vi.fn(),
	revokeApiToken: vi.fn(),
	revokeAllApiTokens: vi.fn()
}));
vi.mock('$lib/api/resources/pilot-limits', async (original) => ({
	...(await original<typeof import('$lib/api/resources/pilot-limits')>()),
	getPilotLimits: vi.fn()
}));
vi.mock('$lib/api/resources/workspaces', async (original) => ({
	...(await original<typeof import('$lib/api/resources/workspaces')>()),
	listWorkspaces: vi.fn()
}));
vi.mock('$lib/api/resources/auth', () => ({
	getAuthOptions: vi.fn(),
	getLegalDocumentStates: vi.fn(),
	getCurrentUser: vi.fn(),
	logout: vi.fn(),
	submitTwoFactorChallenge: vi.fn()
}));
vi.mock('$lib/api/resources/two-factor', async (original) => ({
	...(await original<typeof import('$lib/api/resources/two-factor')>()),
	confirmIdentity: vi.fn()
}));
vi.mock('$lib/realtime/echo', () => ({ disconnectEcho: vi.fn() }));
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

const PLAINTEXT = created.body.data.plain_text_token;
const PERSONAL_ID = created.body.data.token.workspace.id;
const TEAM_ID = listDemoted.body.data[1].workspace.id;
const LAB_ID = '01a269d4-92b0-768b-ad26-ab23e03d9999';

function workspace(
	id: string,
	name: string,
	type: Workspace['type'],
	role: Workspace['role']
): Workspace {
	return {
		you_comply: true,
		id,
		name,
		slug: name.toLowerCase().replace(/\s+/g, '-'),
		type,
		role,
		limit_profile: null,
		default_region: null,
		classroom: null,
		projects_count: 0,
		active_deployments_count: 0,
		created_at: '2026-11-01T00:00:00+00:00'
	};
}

const WORKSPACES = [
	workspace(PERSONAL_ID, 'Rani Putri', 'personal', 'owner'),
	workspace(TEAM_ID, 'Tim Capstone', 'team', 'member'),
	workspace(LAB_ID, 'Lab Jaringan', 'team', 'viewer')
];

let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
	localStorage.clear();
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T03:00:00Z') });
	vi.mocked(getPilotLimits).mockReset().mockResolvedValue(parsePilotLimitsResponse(limitsOn.body));
	vi.mocked(listApiTokens).mockReset().mockResolvedValue(parseApiTokenList(listEmpty.body));
	vi.mocked(listWorkspaces).mockReset().mockResolvedValue(WORKSPACES);
	vi.mocked(getCurrentUser)
		.mockReset()
		.mockResolvedValue({ id: 7 } as Awaited<ReturnType<typeof getCurrentUser>>);
	vi.mocked(createApiToken).mockReset();
	vi.mocked(regenerateApiToken).mockReset();
	vi.mocked(revokeApiToken).mockReset();
	vi.mocked(confirmIdentity).mockReset().mockResolvedValue(undefined);
	writeText = vi.fn().mockResolvedValue(undefined);
	Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

afterEach(() => {
	vi.useRealTimers();
});

const renderTab = () => render(QueryTestHost, { props: { component: ApiTokensTab } });
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });

async function openForm() {
	await renderTab();
	await button('Buat token').click();
	await expect.element(page.getByLabelText('Nama token')).toHaveFocus();
}

describe('ApiTokensTab', () => {
	it('says what tokens are for, and offers one action on an empty list', async () => {
		await renderTab();

		await expect
			.element(
				page.getByText(
					'Token API dipakai CLI Sakala, CI, atau agent AI untuk membuka proyekmu tanpa Console. Perlakukan token seperti kata sandi.'
				)
			)
			.toBeVisible();
		await expect
			.element(
				page.getByText(
					'Belum ada token. Buat satu kalau kamu ingin deploy atau membaca log dari terminal.'
				)
			)
			.toBeVisible();
		await expect.element(button('Buat token')).toBeVisible();
	});

	it('uses the design copy on every field of the form', async () => {
		await openForm();

		const form = page.getByTestId('create-api-token');
		await expect
			.element(
				form.getByText('Contoh: laptop-kampus atau github-actions. Hanya untuk kamu kenali.')
			)
			.toBeVisible();
		await expect
			.element(form.getByText('Token hanya bisa membuka proyek di workspace ini.'))
			.toBeVisible();
		for (const label of [
			'Lihat proyek dan status',
			'Baca log',
			'Deploy dan rollback',
			'Lihat variabel',
			'Ubah variabel'
		]) {
			await expect.element(page.getByRole('checkbox', { name: label })).toBeVisible();
		}
		await expect
			.element(form.getByText('Log bisa memuat data yang lolos dari penyaringan secret.'))
			.toBeVisible();
		await expect
			.element(form.getByText('Nilai secret tidak pernah bisa dibaca lewat token.'))
			.toBeVisible();
		await expect.element(page.getByRole('group', { name: 'Berlaku selama' })).toBeVisible();
		await expect.element(page.getByRole('radio', { name: '30 hari' })).toBeChecked();
		await expect.element(page.getByRole('radio', { name: '7 hari' })).not.toBeChecked();
		// "Baca saja" is chosen first: the least a token needs.
		await expect.element(button('Baca saja')).toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('checkbox', { name: 'Deploy dan rollback' }))
			.not.toBeChecked();
	});

	it('turns off the scopes the role in the chosen workspace cannot hold, and says why', async () => {
		await openForm();
		await button('Lengkap').click();
		await expect.element(page.getByRole('checkbox', { name: 'Ubah variabel' })).toBeChecked();

		await page.getByLabelText('Workspace').selectOptions('Lab Jaringan (Pengamat)');

		const deploy = page.getByRole('checkbox', { name: 'Deploy dan rollback' });
		await expect.element(deploy).toBeDisabled();
		await expect.element(deploy).not.toBeChecked();
		await expect.element(page.getByRole('checkbox', { name: 'Ubah variabel' })).toBeDisabled();
		await expect.element(page.getByRole('checkbox', { name: 'Lihat variabel' })).toBeChecked();
		await expect
			.element(deploy)
			.toHaveAccessibleDescription(
				'Peranmu di workspace ini pengamat, jadi izin ini tidak tersedia.'
			);
		await expect.element(button('Deploy dari CI')).toBeDisabled();
		await expect.element(button('Lengkap')).toBeDisabled();
	});

	it('shows the new token once with a copy button, and forgets it after "Sudah kusimpan"', async () => {
		vi.mocked(createApiToken).mockResolvedValue(parseIssuedApiToken(created.body));
		await openForm();
		await page.getByLabelText('Nama token').fill('  laptop-kampus ');
		vi.mocked(listApiTokens).mockResolvedValue(
			parseApiTokenList({
				data: [created.body.data.token],
				meta: { limit: 10, unexpired_count: 1 }
			})
		);
		await button('Buat token').click();

		expect(createApiToken).toHaveBeenCalledWith({
			name: 'laptop-kampus',
			workspace_id: PERSONAL_ID,
			scopes: ['projects:read', 'logs:read'],
			expires_in_days: 30
		});
		const panel = page.getByTestId('new-api-token');
		await expect.element(page.getByRole('heading', { name: 'Salin token sekarang' })).toHaveFocus();
		await expect
			.element(
				panel.getByText(
					'Token ini hanya ditampilkan sekali. Simpan di tempat aman, misalnya secret CI. Kalau hilang, buat token baru.'
				)
			)
			.toBeVisible();
		await expect.element(page.getByTestId('new-api-token-value')).toHaveTextContent(PLAINTEXT);
		await expect.element(page.getByTestId('create-api-token')).not.toBeInTheDocument();

		await panel.getByRole('button', { name: 'Salin' }).click();
		expect(writeText).toHaveBeenCalledWith(PLAINTEXT);
		await expect.element(panel.getByRole('button', { name: 'Tersalin' })).toBeVisible();

		await panel.getByRole('button', { name: 'Sudah kusimpan' }).click();
		await expect.element(panel).not.toBeInTheDocument();
		expect(document.body.textContent).not.toContain(PLAINTEXT);
		await expect.element(page.getByRole('heading', { name: 'laptop-kampus' })).toHaveFocus();
	});

	it('refuses an empty name and no scope before asking the API', async () => {
		await openForm();
		await page.getByRole('checkbox', { name: 'Lihat proyek dan status' }).click();
		await page.getByRole('checkbox', { name: 'Baca log' }).click();
		await button('Buat token').click();

		await expect.element(page.getByText('Isi nama token.')).toBeVisible();
		await expect.element(page.getByText('Pilih paling tidak satu izin.')).toBeVisible();
		await expect.element(page.getByLabelText('Nama token')).toHaveFocus();
		expect(createApiToken).not.toHaveBeenCalled();
	});

	it('says which scope the role refused when the API answers API_TOKEN_SCOPE_NOT_ALLOWED', async () => {
		const { message, code, ...details } = scopeRefusal.body;
		vi.mocked(createApiToken).mockRejectedValue(
			apiErrorFromResponse(422, { apiMessage: message, code, details })
		);
		await openForm();
		await page.getByLabelText('Nama token').fill('deploy-lab');
		await button('Buat token').click();

		await expect
			.element(
				page.getByText(
					'Peranmu di workspace ini pengamat, jadi izin ini tidak tersedia: Deploy dan rollback.'
				)
			)
			.toBeVisible();
		await expect.element(page.getByTestId('new-api-token')).not.toBeInTheDocument();
	});

	async function refusedAfterDemotion() {
		const { message, code, ...details } = scopeRefusal.body;
		vi.mocked(createApiToken).mockRejectedValue(
			apiErrorFromResponse(422, { apiMessage: message, code, details })
		);
		await openForm();
		await page.getByLabelText('Nama token').fill('ci');
		await button('Deploy dari CI').click();
	}

	it('unchecks a scope the role lost while the form was open, and does not send it again', async () => {
		await refusedAfterDemotion();
		vi.mocked(listWorkspaces).mockResolvedValue([
			{ ...WORKSPACES[0], role: 'viewer' },
			...WORKSPACES.slice(1)
		]);
		await button('Buat token').click();

		const deploy = page.getByRole('checkbox', { name: 'Deploy dan rollback' });
		await expect.element(deploy).toBeDisabled();
		await expect.element(deploy).not.toBeChecked();
		await button('Buat token').click();
		await vi.waitFor(() => expect(createApiToken).toHaveBeenCalledTimes(2));
		expect(vi.mocked(createApiToken).mock.calls.map(([input]) => input.scopes)).toEqual([
			['projects:read', 'logs:read', 'deploy'],
			['projects:read', 'logs:read']
		]);
	});

	it('keeps the form and its input when reading the workspaces again fails', async () => {
		await refusedAfterDemotion();
		const reads = vi.mocked(listWorkspaces).mock.calls.length;
		vi.mocked(listWorkspaces).mockRejectedValue(apiErrorFromResponse(500));
		await button('Buat token').click();

		await vi.waitFor(() =>
			expect(vi.mocked(listWorkspaces).mock.calls.length).toBeGreaterThan(reads)
		);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await expect.element(page.getByLabelText('Nama token')).toHaveValue('ci');
	});

	it('focuses the lifetime when only that is refused', async () => {
		vi.mocked(createApiToken).mockRejectedValue(
			apiErrorFromResponse(422, {
				apiMessage: 'Masa berlaku token tidak tersedia.',
				errors: { expires_in_days: ['Masa berlaku token tidak tersedia.'] }
			})
		);
		await openForm();
		await page.getByLabelText('Nama token').fill('ci');
		await button('Buat token').click();

		await expect.element(page.getByText('Masa berlaku token tidak tersedia.')).toBeVisible();
		await expect.element(page.getByRole('radio', { name: '30 hari' })).toHaveFocus();
	});

	it('puts a 422 validation answer on the fields it names', async () => {
		const { message, errors } = validationRefusal.body;
		vi.mocked(createApiToken).mockRejectedValue(
			apiErrorFromResponse(422, { apiMessage: message, errors })
		);
		await openForm();
		await page.getByLabelText('Nama token').fill('ci');
		await button('Buat token').click();

		await expect.element(page.getByText('Kolom nama wajib diisi.')).toBeVisible();
		// Laravel's "Kolom scopes" becomes the form's own word for the field.
		await expect.element(page.getByText('Pilih paling tidak satu izin.')).toBeVisible();
		await expect.element(page.getByLabelText('Nama token')).toHaveFocus();
		await expect.element(page.getByTestId('new-api-token')).not.toBeInTheDocument();
	});

	it('offers only revoking for a token whose workspace the owner left', async () => {
		const [token] = listDemoted.body.data;
		vi.mocked(listApiTokens).mockResolvedValue(
			parseApiTokenList({
				...listDemoted.body,
				data: [
					{
						...token,
						workspace: { ...token.workspace, role: null },
						inactive_scopes: token.scopes
					}
				]
			})
		);
		await renderTab();

		await expect.element(button('Cabut token laptop-kampus')).toBeVisible();
		await expect.element(button('Buat ulang token laptop-kampus')).not.toBeInTheDocument();
		await expect
			.element(page.getByTestId('api-token-inactive-note'))
			.toHaveTextContent('Token ini tidak berlaku lagi karena kamu bukan anggota workspace ini.');
	});

	it('says the limit when the API answers API_TOKEN_LIMIT_EXCEEDED', async () => {
		const { message, code, ...details } = limitRefusal.body;
		vi.mocked(createApiToken).mockRejectedValue(
			apiErrorFromResponse(422, { apiMessage: message, code, details })
		);
		await openForm();
		await page.getByLabelText('Nama token').fill('satu-lagi');
		await button('Buat token').click();

		await expect
			.element(page.getByTestId('api-token-form-error'))
			.toHaveTextContent('Kamu sudah punya 2 token aktif. Cabut yang tidak dipakai dulu.');
		await expect.element(page.getByTestId('api-token-form-error')).toHaveFocus();
	});

	it('turns off "Buat token" at the limit and says why', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listAtLimit.body));
		await renderTab();

		await expect.element(page.getByText('2 dari 2 token aktif')).toBeVisible();
		await expect.element(button('Buat token')).toBeDisabled();
		await expect
			.element(page.getByTestId('api-tokens-at-limit'))
			.toHaveTextContent('Kamu sudah punya 2 token aktif. Cabut yang tidak dipakai dulu.');
	});

	it('lists last use, expiry, and scopes that no longer apply', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listDemoted.body));
		await renderTab();

		const rows = page.getByTestId('api-token-row');
		await expect.element(rows).toHaveLength(3);
		const [fresh, ci, old] = [rows.nth(0), rows.nth(1), rows.nth(2)];
		await expect.element(fresh.getByText('Belum pernah dipakai')).toBeVisible();
		await expect.element(fresh.getByText('Pribadi')).toBeVisible();
		await expect
			.element(ci.getByTestId('api-token-last-used'))
			.toHaveTextContent(
				'2 jam yang lalu dari 203.0.113.7 sakala-cli/0.1.0 (linux; x86_64) GitHub-Actions'
			);
		await expect.element(ci.getByText('Berakhir 2 hari lagi')).toBeVisible();
		await expect
			.element(ci.getByTestId('api-token-inactive-note'))
			.toHaveTextContent('Sebagian izin tidak berlaku lagi karena peranmu berubah.');
		await expect.element(ci.getByText('Deploy dan rollback (tidak berlaku)')).toBeVisible();
		// The scopes read as one list, a comma and a space between each.
		await expect
			.element(ci)
			.toHaveTextContent(
				/Lihat proyek dan status, Baca log, Deploy dan rollback\s\(tidak berlaku\)/
			);
		await expect.element(old.getByText('Sudah berakhir')).toBeVisible();
		for (const column of ['Workspace', 'Izin', 'Terakhir dipakai', 'Berakhir']) {
			await expect.element(ci.getByText(column, { exact: true })).toBeVisible();
		}
	});

	it('asks before revoking, and Batal revokes nothing', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listDemoted.body));
		vi.mocked(revokeApiToken).mockResolvedValue(undefined);
		await renderTab();

		await button('Cabut token github-actions').click();
		const dialog = page.getByRole('dialog');
		await expect.element(dialog.getByText('Cabut token github-actions?')).toBeVisible();
		await expect
			.element(
				dialog.getByText(
					'Apa pun yang memakai token ini langsung berhenti bisa membuka Sakala. Ini tidak bisa dibatalkan.'
				)
			)
			.toBeVisible();
		// A destructive dialog starts on Batal.
		await expect.element(dialog.getByRole('button', { name: 'Batal' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog).not.toBeInTheDocument();
		expect(revokeApiToken).not.toHaveBeenCalled();
		await expect.element(button('Cabut token github-actions')).toHaveFocus();

		await button('Cabut token github-actions').click();
		await page.getByRole('dialog').getByRole('button', { name: 'Cabut token' }).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(revokeApiToken).toHaveBeenCalledWith(2);
	});

	it('asks before regenerating, then shows the new token once', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listDemoted.body));
		vi.mocked(regenerateApiToken).mockResolvedValue(parseIssuedApiToken(regenerated.body));
		await renderTab();

		await button('Buat ulang token github-actions').click();
		const dialog = page.getByRole('dialog');
		await expect.element(dialog.getByText('Buat ulang token github-actions?')).toBeVisible();
		await expect
			.element(
				dialog.getByText(
					'Token lama langsung berhenti berlaku, jadi pasang token baru di tempat token lama dipakai.'
				)
			)
			.toBeVisible();
		await dialog.getByRole('button', { name: 'Buat ulang token' }).click();

		expect(regenerateApiToken).toHaveBeenCalledWith(2);
		await expect.element(page.getByTestId('new-api-token')).toBeVisible();
		await expect.element(page.getByText('Token github-actions', { exact: true })).toBeVisible();
		// Regenerating another would replace this plaintext before it is saved.
		await expect.element(button('Buat ulang token laptop-kampus')).toBeDisabled();
		await expect.element(page.getByTestId('new-api-token-value')).toHaveTextContent(PLAINTEXT);
	});

	it('says a failed list in one sentence with a retry', async () => {
		vi.mocked(listApiTokens).mockRejectedValue(apiErrorFromResponse(500));
		await renderTab();

		await expect.element(page.getByRole('alert')).toBeVisible();
		await expect.element(button('Coba lagi')).toBeVisible();
	});
});

describe('with two-factor authentication on and a login too long ago', () => {
	const stepUp = () => page.getByRole('dialog', { name: 'Pastikan ini kamu' });
	const code = () => stepUp().getByLabelText('Kode 6 angka');

	async function fillForm() {
		await openForm();
		await page.getByLabelText('Nama token').fill('github-actions');
		await page.getByRole('radio', { name: '7 hari' }).click();
		await button('Buat token').click();
		await expect.element(code()).toHaveFocus();
	}

	it('asks for a code, then creates the same token without the form being filled again', async () => {
		vi.mocked(createApiToken)
			.mockRejectedValueOnce(errorFromTwoFactorFixture('reauth-code'))
			.mockResolvedValueOnce(parseIssuedApiToken(created.body));
		await fillForm();
		await code().fill('246 810');
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByTestId('new-api-token-value')).toHaveTextContent(PLAINTEXT);
		await expect.element(page.getByRole('heading', { name: 'Salin token sekarang' })).toHaveFocus();
		expect(confirmIdentity).toHaveBeenCalledWith({ code: '246810' });
		const [first, second] = vi.mocked(createApiToken).mock.calls;
		expect(second).toEqual(first);
		expect(second[0]).toMatchObject({ name: 'github-actions', expires_in_days: 7 });
	});

	it('keeps the form as it was when the confirmation is cancelled', async () => {
		vi.mocked(createApiToken).mockRejectedValue(errorFromTwoFactorFixture('reauth-code'));
		await fillForm();
		await userEvent.keyboard('{Escape}');

		await expect.element(stepUp()).not.toBeInTheDocument();
		await expect.element(page.getByLabelText('Nama token')).toHaveValue('github-actions');
		await expect.element(page.getByRole('radio', { name: '7 hari' })).toBeChecked();
		await expect.element(button('Buat token')).toHaveFocus();
		await expect.element(page.getByTestId('api-token-form-error')).not.toBeInTheDocument();
		expect(createApiToken).toHaveBeenCalledTimes(1);
	});

	it('shows what the API says when the repeated request is refused for another reason', async () => {
		const { message, code: refused, ...details } = limitRefusal.body;
		vi.mocked(createApiToken)
			.mockRejectedValueOnce(errorFromTwoFactorFixture('reauth-code'))
			.mockRejectedValueOnce(
				apiErrorFromResponse(422, { apiMessage: message, code: refused, details })
			);
		await fillForm();
		await code().fill('246810');
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByTestId('api-token-form-error')).toHaveFocus();
		await expect.element(page.getByLabelText('Nama token')).toHaveValue('github-actions');
		await expect.element(button('Buat token')).toBeEnabled();
	});

	it('goes through the same confirmation to regenerate, and back to the dialog on cancel', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listDemoted.body));
		vi.mocked(regenerateApiToken).mockRejectedValue(errorFromTwoFactorFixture('reauth-code'));
		await renderTab();
		await page
			.getByRole('button', { name: /^Buat ulang token/ })
			.first()
			.click();
		const ask = page.getByRole('dialog', { name: /^Buat ulang token/ });
		await ask.getByRole('button', { name: 'Buat ulang token' }).click();
		await expect.element(code()).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(stepUp()).not.toBeInTheDocument();
		await expect.element(ask).toBeVisible();
		await expect.element(ask.getByRole('alert')).not.toBeInTheDocument();
		expect(ask.element().contains(document.activeElement)).toBe(true);

		vi.mocked(regenerateApiToken)
			.mockReset()
			.mockRejectedValueOnce(errorFromTwoFactorFixture('reauth-code'))
			.mockResolvedValueOnce(parseIssuedApiToken(regenerated.body));
		await ask.getByRole('button', { name: 'Buat ulang token' }).click();
		await code().fill('246810');
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByTestId('new-api-token')).toBeVisible();
		await expect.element(ask).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Salin token sekarang' })).toHaveFocus();
	});
});
