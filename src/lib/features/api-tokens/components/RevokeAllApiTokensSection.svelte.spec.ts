import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiErrorFromResponse } from '$lib/api/errors';
import {
	listApiTokens,
	parseApiTokenList,
	revokeAllApiTokens
} from '$lib/api/resources/api-tokens';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import list from '../../../../../tests/fixtures/api-tokens/list.json';
import listEmpty from '../../../../../tests/fixtures/api-tokens/list-empty.json';
import RevokeAllApiTokensSection from './RevokeAllApiTokensSection.svelte';

vi.mock('$lib/api/resources/api-tokens', async (original) => ({
	...(await original<typeof import('$lib/api/resources/api-tokens')>()),
	listApiTokens: vi.fn(),
	revokeAllApiTokens: vi.fn()
}));
vi.mock('$lib/config/public', () => ({ publicConfig: { apiUrl: 'http://api.test' } }));

const COUNT = list.body.data.length;

beforeEach(() => {
	vi.mocked(listApiTokens).mockReset().mockResolvedValue(parseApiTokenList(list.body));
	vi.mocked(revokeAllApiTokens).mockReset().mockResolvedValue(undefined);
});

const renderSection = () =>
	render(QueryTestHost, { props: { component: RevokeAllApiTokensSection } });

const trigger = () => page.getByRole('button', { name: 'Cabut semua token', exact: true });

describe('RevokeAllApiTokensSection', () => {
	it('says a new password revokes every token, and asks before revoking them all', async () => {
		await renderSection();
		await expect
			.element(page.getByText('Mengganti kata sandi mencabut semua token.'))
			.toBeVisible();

		await trigger().click();
		const dialog = page.getByRole('dialog');
		await expect.element(dialog.getByText('Cabut semua token?')).toBeVisible();
		await expect
			.element(
				dialog.getByText(
					`Apa pun yang memakai ${COUNT} token ini langsung berhenti bisa membuka Sakala. Ini tidak bisa dibatalkan.`
				)
			)
			.toBeVisible();
		// Destructive: focus starts on Batal, and Escape revokes nothing.
		await expect.element(dialog.getByRole('button', { name: 'Batal' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog).not.toBeInTheDocument();
		expect(revokeAllApiTokens).not.toHaveBeenCalled();
		await expect.element(trigger()).toHaveFocus();

		await trigger().click();
		await page.getByRole('dialog').getByRole('button', { name: 'Cabut semua token' }).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(revokeAllApiTokens).toHaveBeenCalledTimes(1);
	});

	it('keeps the dialog open with the reason when revoking fails', async () => {
		vi.mocked(revokeAllApiTokens).mockRejectedValue(apiErrorFromResponse(500));
		await renderSection();

		await trigger().click();
		await page.getByRole('dialog').getByRole('button', { name: 'Cabut semua token' }).click();
		await expect.element(page.getByRole('dialog').getByRole('alert')).toBeVisible();
	});

	it('is absent while the account has no token', async () => {
		vi.mocked(listApiTokens).mockResolvedValue(parseApiTokenList(listEmpty.body));
		await renderSection();
		await vi.waitFor(() => expect(listApiTokens).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 0));

		await expect.element(page.getByTestId('api-tokens-danger-zone')).not.toBeInTheDocument();
	});
});
