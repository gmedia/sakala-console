import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { NetworkError } from '$lib/api/errors';
import { errorFromEmailLinkFixture } from '$lib/testing/email-link-fixtures';
import Host from './EmailLinkConfirmTestHost.svelte';

const NOTICE = 'Tombol ini juga melakukan hal lain.';
const confirm = vi.fn<() => Promise<void>>();
const onInvalid = vi.fn<() => Promise<void>>();
const button = (name = 'Kirim') => page.getByRole('button', { name });

beforeEach(async () => {
	confirm.mockReset().mockResolvedValue();
	onInvalid.mockReset().mockResolvedValue();
	await render(Host, { props: { confirm, onInvalid } });
});

describe('EmailLinkConfirm', () => {
	it('sends nothing on load, focus, or hover', async () => {
		await expect.element(button()).toBeEnabled();
		await button().hover();
		(button().element() as HTMLElement).focus();
		await new Promise((done) => setTimeout(done, 100));
		expect(confirm).not.toHaveBeenCalled();
	});

	it('sends once for two presses, with the button disabled meanwhile', async () => {
		let finish = () => {};
		confirm.mockReturnValue(new Promise((done) => (finish = done)));
		const element = button().element() as HTMLButtonElement;
		element.click();
		element.click();

		await expect.element(button('Mengirim...')).toBeDisabled();
		expect(confirm).toHaveBeenCalledTimes(1);
		finish();
	});

	it('works from the keyboard', async () => {
		(button().element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
	});

	it('is announced with its notice, also when trying again', async () => {
		await expect.element(button()).toHaveAccessibleDescription(NOTICE);
		confirm.mockRejectedValueOnce(new NetworkError());
		await button().click();

		await expect
			.element(page.getByRole('heading', { name: 'Sakala tidak bisa dihubungi' }))
			.toHaveFocus();
		await expect.element(page.getByText(NOTICE)).toBeVisible();
		await expect.element(button('Coba lagi')).toHaveAccessibleDescription(NOTICE);
		await button('Coba lagi').click();
		await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
		expect(onInvalid).not.toHaveBeenCalled();
	});

	it('hands a dead link over to the caller', async () => {
		confirm.mockRejectedValueOnce(errorFromEmailLinkFixture('verify-invalid'));
		await button().click();
		await vi.waitFor(() => expect(onInvalid).toHaveBeenCalledTimes(1));
	});
});
